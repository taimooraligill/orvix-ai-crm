import { compileAttributes, filterKind } from "@orvix-ai-crm/config";
import type {
  Booking,
  CatalogItem,
  DocumentDetail,
  DocumentSummary,
  EndpointId,
  LeadCard,
  ProblemIssue,
} from "@orvix-ai-crm/contracts";
import { LIMITS } from "@orvix-ai-crm/contracts/values";
import { addDays, zonedTimeToEpochMs } from "@orvix-ai-crm/core";
import { compareLeads, nameCollator } from "../pipeline/order";
import { freeSlots, isFree, slotForToken } from "./availability";
import { createBooking, nearestAlternatives } from "./booking";
import { catalogCard, rankCatalog } from "./catalog";
import { chatReply } from "./chat-stream";
import { previewChunks } from "./chunker";
import { mockEvalRuns, mockInsights } from "./insights";
import { type Out, problemResponse, reply, type Spec } from "./problem";
import { ELSEWHERE_MS, INDEXING_MS, type LeadRow, type MockStore } from "./store";

/**
 * One mock route per entry in the endpoint registry (ADR-0014 U1, ADR-0015). The mapped type
 * makes a missing route a type error, and `mocks.test.ts` checks the handlers against the
 * registry at runtime. Bodies have already been validated against the contracts.
 */

export interface RouteContext<K extends EndpointId> {
  store: MockStore;
  request: Request;
  params: Out<Spec<K>["params"]>;
  query: Out<Spec<K>["query"]>;
  body: Out<Spec<K>["body"]>;
  spec: Spec<K>;
  delayMs: number;
}

export type MockRoute<K extends EndpointId> = (
  context: RouteContext<K>,
) => Response | Promise<Response>;

const HOUR = 3_600_000;

export { catalogCard } from "./catalog";

// ── Shapes ──────────────────────────────────────────────────────────────────────────────────────

function leadCard(store: MockStore, lead: LeadRow): LeadCard {
  const next = [...store.bookings.values()]
    .filter(
      (b) =>
        b.lead?.id === lead.id && b.status === "confirmed" && Date.parse(b.start) > store.now(),
    )
    .sort((a, b) => a.start.localeCompare(b.start))[0];
  const { qualification: _q, conversationId: _c, ...fields } = lead;
  return {
    ...fields,
    nextBooking: next === undefined ? null : { id: next.id, start: next.start, label: next.label },
  };
}

function documentSummary(doc: DocumentDetail): DocumentSummary {
  const { content: _content, chunks: _chunks, ...summary } = doc;
  return summary;
}

/**
 * A saved document's chunks and status. Without a scenario the mock answers `ready` at once (no
 * simulated processing); under `?docs=indexing` (ADR-0020 A12) it answers `pending` with no
 * chunks, and the store flips it to `ready` a few seconds later (`indexLater`).
 */
function indexed(store: MockStore, title: string, content: string) {
  if (store.docs === "indexing") return { status: "pending" as const, chunks: [], chunkCount: 0 };
  const chunks = previewChunks(title, content);
  return { status: "ready" as const, chunks, chunkCount: chunks.length };
}

/**
 * `?docs=indexing`: the document becomes `ready` with its chunks after `INDEXING_MS`, from its
 * text at that moment, only while still `pending`; `updatedAt` stays (indexing isn't an edit), and
 * `document.changed` tells every tab.
 */
function indexLater(store: MockStore, id: string): void {
  if (store.docs !== "indexing") return;
  setTimeout(() => {
    const doc = store.documents.get(id);
    if (doc === undefined || doc.status !== "pending") return;
    const chunks = previewChunks(doc.title, doc.content);
    store.documents.set(id, { ...doc, status: "ready", chunks, chunkCount: chunks.length });
    store.emit("document.changed", id);
  }, INDEXING_MS);
}

const utf8Bytes = (text: string) => new TextEncoder().encode(text).length;

/** Opaque cursors are offsets (`o50`) in the mock. */
function paginate<T>(rows: readonly T[], cursor: string | null | undefined, limit: number) {
  const offset = cursor ? Number(/^o(\d+)$/.exec(cursor)?.[1] ?? 0) : 0;
  const items = rows.slice(offset, offset + limit);
  const next = offset + limit < rows.length ? `o${offset + limit}` : null;
  return { items, nextCursor: next };
}

function findBooking(store: MockStore, id: string): Booking | undefined {
  return store.bookings.get(id);
}

/**
 * A listing's attributes against the vertical's field list (`compileAttributes`), as the server
 * will check them (the `CatalogItem` contract comment; ADR-0015 "Revision 1.10"). Issues sit at
 * `body.attributes.<key>`.
 */
function attributeIssues(store: MockStore, attributes: unknown): ProblemIssue[] {
  const result = compileAttributes(store.config.catalog.attributes).safeParse(attributes);
  if (result.success) return [];
  return result.error.issues.slice(0, 50).map((issue) => ({
    path: ["body", "attributes", ...issue.path.map((p) => (typeof p === "symbol" ? String(p) : p))],
    message: issue.message,
  }));
}

/**
 * `?docs=elsewhere` (ADR-0015 "Revision 1.10"): another tab saves a change to the first document
 * this tab opens, `ELSEWHERE_MS` later, and `document.changed` tells this one.
 */
function changeElsewhere(store: MockStore, id: string): void {
  if (store.docs !== "elsewhere" || store.docsStarted) return;
  store.docsStarted = true;
  setTimeout(() => {
    const doc = store.documents.get(id);
    if (doc === undefined) return;
    store.touch();
    const content = `${doc.content.trimEnd()}\n\nUpdated in another tab.\n`;
    const chunks = previewChunks(doc.title, content);
    store.documents.set(id, {
      ...doc,
      origin: "own",
      content,
      chunks,
      chunkCount: chunks.length,
      bytes: utf8Bytes(content),
      updatedAt: store.iso(),
    });
    store.emit("document.changed", id);
  }, ELSEWHERE_MS);
}

// ── Routes ──────────────────────────────────────────────────────────────────────────────────────

export const MOCK_ROUTES: { [K in EndpointId]: MockRoute<K> } = {
  "system.health": ({ spec }) => reply(spec, { ok: true }),
  "system.warm": ({ spec }) => reply(spec, { ok: true }),
  "session.me": ({ store, spec }) =>
    reply(spec, {
      session: {
        user: { id: "mock-guest-0001", isAnonymous: true, name: null },
        role: "guest",
        tenant: {
          id: store.sandbox?.id ?? store.seed.tenantId,
          verticalKey: store.config.key,
          displayName: store.config.brand.name,
          isSandbox: store.sandbox !== null,
          expiresAt: store.sandbox?.expiresAt ?? null,
        },
      },
    }),
  "sandbox.reset": ({ store, spec }) => {
    const sandboxId = store.sandbox?.id ?? store.seed.tenantId;
    store.reset();
    store.emit("sandbox.reset", sandboxId);
    return reply(spec, { ok: true });
  },

  "chat.send": ({ store, request, body, delayMs }) => {
    const transcript = store.conversations.get(body.conversationId);
    if (body.kind !== "approval") {
      // `?chat=` scenarios (dev and preview builds): one-off failures for the review.
      if (store.scenarioOnce("offline")) return Response.error();
      if (transcript !== undefined && transcript.turnCount >= LIMITS.turnsPerConversation) {
        return problemResponse(request, "TURN_LIMIT_REACHED");
      }
      const visitorTurns = transcript?.messages.filter((m) => m.role === "user").length ?? 0;
      if (
        store.scenario === "turnstile" &&
        body.kind === "message" &&
        body.turnstileToken === null &&
        visitorTurns === 0
      ) {
        return problemResponse(request, "TURNSTILE_REQUIRED");
      }
      if (visitorTurns >= 1 && store.scenarioOnce("rate-limited")) {
        return problemResponse(request, "RATE_LIMITED", { retryAfterSec: 8 });
      }
    }
    const response = chatReply(store, body, { delayMs });
    return response ?? problemResponse(request, "NOT_FOUND", { detail: "Unknown approval" });
  },
  "conversations.get": ({ store, request, params, spec }) => {
    const transcript = store.conversations.get(params.id);
    return transcript === undefined
      ? problemResponse(request, "NOT_FOUND")
      : reply(spec, transcript);
  },
  // A plain HTTP request can't upgrade; real sockets go through the `ws` handler.
  "realtime.connect": ({ request }) => problemResponse(request, "UPGRADE_REQUIRED"),

  "availability.list": ({ store, request, query, spec }) => {
    // `excludeBookingId` (1.11, U3): a booking of this tenant, or `NOT_FOUND` (ADR-0014).
    if (query.excludeBookingId !== undefined && !store.bookings.has(query.excludeBookingId)) {
      return problemResponse(request, "NOT_FOUND", { detail: "Unknown booking" });
    }
    const slots = freeSlots(store, { ...query, ignoreBookingId: query.excludeBookingId });
    if (slots === undefined)
      return problemResponse(request, "NOT_FOUND", { detail: "Unknown service or resource" });
    return reply(spec, { timeZone: store.config.booking.timezone, slots });
  },
  "bookings.create": ({ store, request, body, spec }) => {
    const fingerprint = JSON.stringify({ ...body, idempotencyKey: undefined });
    const previous = store.idempotency.get(body.idempotencyKey);
    if (previous !== undefined) {
      const booking = store.bookings.get(previous.bookingId);
      if (previous.body !== fingerprint || booking === undefined) {
        return problemResponse(request, "IDEMPOTENCY_KEY_REUSED");
      }
      return reply(spec, booking);
    }
    const result = createBooking(store, {
      slotToken: body.slotToken,
      contact: body.contact,
      catalogItemId: body.catalogItemId,
      channel: "widget",
    });
    if (!result.ok) {
      return result.code === "SLOT_TAKEN"
        ? problemResponse(request, "SLOT_TAKEN", { alternatives: result.alternatives })
        : problemResponse(request, result.code, {
            ...(result.code === "NOT_FOUND" ? { detail: "Unknown listing" } : {}),
          });
    }
    store.idempotency.set(body.idempotencyKey, {
      body: fingerprint,
      bookingId: result.booking.id,
    });
    return reply(spec, result.booking);
  },
  "bookings.get": ({ store, request, params, spec }) => {
    const booking = findBooking(store, params.id);
    return booking === undefined ? problemResponse(request, "NOT_FOUND") : reply(spec, booking);
  },
  "bookings.reschedule": ({ store, request, params, body, spec }) => {
    const booking = findBooking(store, params.id);
    if (booking === undefined) return problemResponse(request, "NOT_FOUND");
    // A cancelled booking can't move (C2.2's `UPDATE` matches only `status = 'confirmed'`, 1.11).
    if (booking.status !== "confirmed" || booking.version !== body.version) {
      return problemResponse(request, "STALE_VERSION");
    }
    const slot = slotForToken(store, body.slotToken);
    // A reschedule changes only the time: the token must be for the same agent and service (1.11).
    if (
      slot === undefined ||
      slot.resource.id !== booking.resource.id ||
      slot.service.key !== booking.service.key
    ) {
      return problemResponse(request, "SLOT_TOKEN_INVALID");
    }
    if (Date.parse(slot.start) < store.now() + store.config.booking.leadTimeHours * HOUR) {
      return problemResponse(request, "SLOT_TOKEN_EXPIRED");
    }
    if (!isFree(store, slot, booking.id)) {
      return problemResponse(request, "SLOT_TAKEN", {
        alternatives: nearestAlternatives(store, slot),
      });
    }
    store.touch();
    const updated: Booking = {
      ...booking,
      start: slot.start,
      end: slot.end,
      label: slot.label,
      version: booking.version + 1,
      updatedAt: store.iso(),
    };
    store.bookings.set(updated.id, updated);
    store.emit("booking.updated", updated.id);
    return reply(spec, updated);
  },
  "bookings.cancel": ({ store, request, params, body, spec }) => {
    const booking = findBooking(store, params.id);
    if (booking === undefined) return problemResponse(request, "NOT_FOUND");
    if (booking.version !== body.version) return problemResponse(request, "STALE_VERSION");
    store.touch();
    const updated: Booking = {
      ...booking,
      status: "cancelled",
      version: booking.version + 1,
      updatedAt: store.iso(),
    };
    store.bookings.set(updated.id, updated);
    store.emit("booking.cancelled", updated.id);
    return reply(spec, updated);
  },

  "leads.list": ({ store, query, spec }) => {
    const q = query.q?.toLowerCase();
    const rows = [...store.leads.values()]
      .filter((lead) => query.stage === undefined || lead.stage === query.stage)
      .filter((lead) => query.urgency === undefined || lead.urgency === query.urgency)
      .filter((lead) => query.source === undefined || lead.source === query.source)
      .filter(
        (lead) =>
          q === undefined ||
          [lead.name, lead.email, lead.intent].some((field) => field?.toLowerCase().includes(q)),
      )
      .map((lead) => leadCard(store, lead))
      .sort(compareLeads(query.sort ?? "recent", nameCollator(store.config.locale)));
    return reply(spec, paginate(rows, query.cursor, LIMITS.pageSize));
  },
  "leads.get": ({ store, request, params, spec }) => {
    const lead = store.leadDetail(params.id);
    return lead === undefined ? problemResponse(request, "NOT_FOUND") : reply(spec, lead);
  },
  "leads.update": ({ store, request, params, body, spec }) => {
    const lead = store.leads.get(params.id);
    if (lead === undefined) return problemResponse(request, "NOT_FOUND");
    store.touch();
    const updated: LeadRow = { ...lead, stage: body.stage, updatedAt: store.iso() };
    store.leads.set(updated.id, updated);
    store.emit("lead.upserted", updated.id);
    return reply(spec, leadCard(store, updated));
  },

  "catalog.search": ({ store, request, body, spec }) => {
    const fields = new Map(store.config.catalog.attributes.map((field) => [field.key, field]));
    const allowed = new Set(store.config.catalog.filterFields);
    const issues: ProblemIssue[] = [];
    for (const [key, filter] of Object.entries(body.filters)) {
      const field = fields.get(key);
      const kind = field === undefined ? undefined : filterKind(field);
      const expected = "equals" in filter ? "toggle" : "anyOf" in filter ? "options" : "range";
      if (!allowed.has(key) || kind === undefined) {
        issues.push({
          path: ["body", "filters", key],
          message: "is not a filter for this catalog",
        });
      } else if (kind !== expected) {
        issues.push({ path: ["body", "filters", key], message: `must be a ${kind} filter` });
      }
    }
    if (issues.length > 0) return problemResponse(request, "VALIDATION_FAILED", { issues });

    const rows = rankCatalog(store, body);
    const page = paginate(rows, body.cursor, body.limit);
    return reply(spec, { items: page.items.map(catalogCard), nextCursor: page.nextCursor });
  },
  "catalog.get": ({ store, request, params, spec }) => {
    const item = store.catalog.get(params.id);
    return item === undefined ? problemResponse(request, "NOT_FOUND") : reply(spec, item);
  },
  "catalog.create": ({ store, request, body, spec }) => {
    const issues = attributeIssues(store, body.attributes);
    if (issues.length > 0) return problemResponse(request, "VALIDATION_FAILED", { issues });
    store.touch();
    const now = store.iso();
    const item: CatalogItem = {
      ...body,
      id: crypto.randomUUID(),
      origin: "own",
      currency: store.config.currency,
      createdAt: now,
      updatedAt: now,
    };
    store.catalog.set(item.id, item);
    store.emit("catalog.changed", item.id);
    return reply(spec, item);
  },
  "catalog.update": ({ store, request, params, body, spec }) => {
    const item = store.catalog.get(params.id);
    if (item === undefined) return problemResponse(request, "NOT_FOUND");
    if (body.attributes !== undefined) {
      const issues = attributeIssues(store, body.attributes);
      if (issues.length > 0) return problemResponse(request, "VALIDATION_FAILED", { issues });
    }
    store.touch();
    // Editing an inherited row makes it the sandbox's own copy (C2.3).
    const updated: CatalogItem = { ...item, ...body, origin: "own", updatedAt: store.iso() };
    store.catalog.set(updated.id, updated);
    store.emit("catalog.changed", updated.id);
    return reply(spec, updated);
  },
  "catalog.delete": ({ store, request, params, spec }) => {
    if (!store.catalog.has(params.id)) return problemResponse(request, "NOT_FOUND");
    store.touch();
    store.catalog.delete(params.id);
    store.emit("catalog.changed", params.id);
    return reply(spec, undefined);
  },

  "documents.list": ({ store, query, spec }) => {
    const rows = [...store.documents.values()]
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map(documentSummary);
    return reply(spec, paginate(rows, query.cursor, LIMITS.pageSize));
  },
  "documents.get": ({ store, request, params, spec }) => {
    const doc = store.documents.get(params.id);
    if (doc === undefined) return problemResponse(request, "NOT_FOUND");
    changeElsewhere(store, doc.id);
    return reply(spec, doc);
  },
  "documents.create": ({ store, request, body, spec }) => {
    const uploads = [...store.documents.values()].filter((d) => d.sourceType === "upload").length;
    if (uploads >= LIMITS.documentsPerSandbox)
      return problemResponse(request, "UPLOAD_LIMIT_REACHED");
    store.touch();
    const now = store.iso();
    const doc: DocumentDetail = {
      id: crypto.randomUUID(),
      origin: "own",
      title: body.title,
      sourceType: "upload",
      catalogItemId: null,
      ...indexed(store, body.title, body.content),
      bytes: utf8Bytes(body.content),
      createdAt: now,
      updatedAt: now,
      content: body.content,
    };
    store.documents.set(doc.id, doc);
    store.emit("document.changed", doc.id);
    indexLater(store, doc.id);
    return reply(spec, doc);
  },
  "documents.update": ({ store, request, params, body, spec }) => {
    const doc = store.documents.get(params.id);
    if (doc === undefined) return problemResponse(request, "NOT_FOUND");
    store.touch();
    const title = body.title ?? doc.title;
    const content = body.content ?? doc.content;
    const updated: DocumentDetail = {
      ...doc,
      origin: "own",
      title,
      content,
      ...indexed(store, title, content),
      bytes: utf8Bytes(content),
      updatedAt: store.iso(),
    };
    store.documents.set(updated.id, updated);
    store.emit("document.changed", updated.id);
    indexLater(store, updated.id);
    return reply(spec, updated);
  },
  "documents.delete": ({ store, request, params, spec }) => {
    const doc = store.documents.get(params.id);
    if (doc === undefined) return problemResponse(request, "NOT_FOUND");
    // An inherited document is hidden for this sandbox only (C2.3: "deleting adds only the hide
    // override"; ADR-0015 "Revision 1.10"); a sandbox reset brings it back.
    store.touch();
    store.documents.delete(params.id);
    store.emit("document.changed", params.id);
    return reply(spec, undefined);
  },

  "calendar.get": ({ store, query, spec }) => {
    const zone = store.config.booking.timezone;
    const from = zonedTimeToEpochMs(query.from, "00:00", zone);
    const to = zonedTimeToEpochMs(addDays(query.to, 1), "00:00", zone);
    const resources = [...store.resources.values()].filter(
      (r) => query.resourceKey === undefined || r.key === query.resourceKey,
    );
    const ids = new Set(resources.map((r) => r.id));
    // What overlaps the range, not only what starts in it (1.11, (c)): a time-off block that began
    // the week before still shows.
    const overlaps = (start: string, end: string) =>
      Date.parse(start) < to && Date.parse(end) > from;
    const holidays: { date: string; name: string }[] = [];
    for (let date = query.from; date <= query.to; date = addDays(date, 1)) {
      const holiday = store.config.booking.holidays.find(
        (h) => h.date === date || h.date === date.slice(5),
      );
      if (holiday !== undefined) holidays.push({ date, name: holiday.name });
    }
    return reply(spec, {
      timeZone: zone,
      resources,
      bookings: [...store.bookings.values()]
        .filter((b) => ids.has(b.resource.id) && overlaps(b.start, b.end))
        .sort((a, b) => a.start.localeCompare(b.start)),
      exceptions: [...store.exceptions.values()]
        .filter((e) => ids.has(e.resourceId) && overlaps(e.start, e.end))
        .sort((a, b) => a.start.localeCompare(b.start)),
      holidays,
    });
  },
  "resources.setHours": ({ store, request, params, body, spec }) => {
    const resource = store.resources.get(params.id);
    if (resource === undefined) return problemResponse(request, "NOT_FOUND");
    store.touch();
    const updated = { ...resource, weeklyHours: body.weeklyHours, origin: "own" as const };
    store.resources.set(updated.id, updated);
    store.emit("availability.changed", updated.id);
    return reply(spec, updated);
  },
  "exceptions.create": ({ store, request, body, spec }) => {
    if (!store.resources.has(body.resourceId)) return problemResponse(request, "NOT_FOUND");
    store.touch();
    const exception = { ...body, id: crypto.randomUUID() };
    store.exceptions.set(exception.id, exception);
    store.emit("availability.changed", exception.resourceId);
    return reply(spec, exception);
  },
  "exceptions.delete": ({ store, request, params, spec }) => {
    const exception = store.exceptions.get(params.id);
    if (exception === undefined) return problemResponse(request, "NOT_FOUND");
    // Like every other write (ADR-0021 D2): the first one creates the sandbox, which clones them.
    store.touch();
    store.exceptions.delete(exception.id);
    store.emit("availability.changed", exception.resourceId);
    return reply(spec, undefined);
  },

  "insights.get": ({ store, query, spec }) => reply(spec, mockInsights(store, query.window)),
  "evals.runs": ({ store, spec }) => reply(spec, mockEvalRuns(store)),
};
