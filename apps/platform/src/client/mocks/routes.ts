import { bookingReference, filterKind, parseSeedDoc } from "@orvix-ai-crm/config";
import type {
  Booking,
  CatalogCard,
  CatalogFilterValue,
  CatalogItem,
  ChunkPreview,
  DocumentDetail,
  DocumentSummary,
  EndpointId,
  LeadCard,
  ProblemIssue,
} from "@orvix-ai-crm/contracts";
import { LIMITS } from "@orvix-ai-crm/contracts/values";
import { addDays, zonedTimeToEpochMs } from "@orvix-ai-crm/core";
import { alternatives, freeSlots, isFree, slotForToken } from "./availability";
import { chatReply } from "./chat-stream";
import { mockEvalRuns, mockInsights } from "./insights";
import { type Out, problemResponse, reply, type Spec } from "./problem";
import type { LeadRow, MockStore } from "./store";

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

/** A catalog item as a card (search results, the chat's property cards). */
export function catalogCard(item: CatalogItem): CatalogCard {
  return {
    id: item.id,
    origin: item.origin,
    title: item.title,
    subtitle: item.subtitle,
    category: item.category,
    priceCents: item.priceCents,
    priceInterval: item.priceInterval,
    currency: item.currency,
    summary: item.summary,
    highlights: item.highlights.slice(0, 3),
    locationLabel: item.location?.label ?? null,
    coverImage: item.media.images[0] ?? null,
    imageCount: item.media.images.length,
    hasVideo: item.media.video !== null,
    attributes: item.attributes,
    active: item.active,
  };
}

function documentSummary(doc: DocumentDetail): DocumentSummary {
  const { content: _content, chunks: _chunks, ...summary } = doc;
  return summary;
}

/** The preview chunker for uploads (the real one arrives in 3.2). */
function previewChunks(title: string, content: string): ChunkPreview[] {
  const parsed = parseSeedDoc(content.startsWith("# ") ? content : `# ${title}\n\n${content}`);
  const sections =
    typeof parsed === "string" ? [{ headingPath: [title], content }] : parsed.sections;
  return sections.slice(0, 500).map((section, ordinal) => ({
    id: crypto.randomUUID(),
    ordinal,
    headingPath: section.headingPath.map((h) => h.slice(0, 80)).slice(0, 6),
    content: section.content.slice(0, 4000),
    tokenCount: Math.min(2000, Math.ceil(section.content.length / 4)),
  }));
}

const utf8Bytes = (text: string) => new TextEncoder().encode(text).length;

/** Opaque cursors are offsets (`o50`) in the mock. */
function paginate<T>(rows: readonly T[], cursor: string | null | undefined, limit: number) {
  const offset = cursor ? Number(/^o(\d+)$/.exec(cursor)?.[1] ?? 0) : 0;
  const items = rows.slice(offset, offset + limit);
  const next = offset + limit < rows.length ? `o${offset + limit}` : null;
  return { items, nextCursor: next };
}

function matchesFilter(value: unknown, filter: CatalogFilterValue): boolean {
  if ("equals" in filter) return value === filter.equals;
  if ("anyOf" in filter) {
    const values = Array.isArray(value) ? value : [value];
    return values.some((v) => filter.anyOf.includes(String(v)));
  }
  if (typeof value !== "number") return false;
  return (
    (filter.min === null || value >= filter.min) && (filter.max === null || value <= filter.max)
  );
}

function findBooking(store: MockStore, id: string): Booking | undefined {
  return store.bookings.get(id);
}

/** Upsert a lead from booking contact details (by email), as the booking service will (2.5). */
function leadForContact(
  store: MockStore,
  contact: { name: string; email: string; phone: string | null },
) {
  const email = contact.email.toLowerCase();
  const existing = [...store.leads.values()].find((l) => l.email?.toLowerCase() === email);
  const now = store.iso();
  if (existing !== undefined) {
    const stage =
      existing.stage === "new" || existing.stage === "qualified" ? "booked" : existing.stage;
    const updated: LeadRow = { ...existing, stage, updatedAt: now };
    store.leads.set(existing.id, updated);
    return updated;
  }
  const lead: LeadRow = {
    id: crypto.randomUUID(),
    name: contact.name,
    email: contact.email,
    phone: contact.phone,
    stage: "booked",
    urgency: null,
    intent: null,
    score: null,
    budgetMinCents: null,
    budgetMaxCents: null,
    budgetInterval: null,
    currency: store.config.currency,
    source: "widget",
    createdAt: now,
    updatedAt: now,
    qualification: Object.fromEntries(store.config.qualification.fields.map((f) => [f.key, null])),
    conversationId: null,
  };
  store.leads.set(lead.id, lead);
  return lead;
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
    if (
      transcript !== undefined &&
      transcript.turnCount >= LIMITS.turnsPerConversation &&
      body.kind !== "approval"
    ) {
      return problemResponse(request, "TURN_LIMIT_REACHED");
    }
    return chatReply(store, body, { delayMs });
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
    const slots = freeSlots(store, query);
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
    const slot = slotForToken(store, body.slotToken);
    if (slot === undefined) return problemResponse(request, "SLOT_TOKEN_INVALID");
    const leadTime = store.config.booking.leadTimeHours * HOUR;
    if (Date.parse(slot.start) < store.now() + leadTime)
      return problemResponse(request, "SLOT_TOKEN_EXPIRED");
    let property = null;
    if (body.catalogItemId !== null) {
      const item = store.catalog.get(body.catalogItemId);
      if (item === undefined)
        return problemResponse(request, "NOT_FOUND", { detail: "Unknown listing" });
      property = { id: item.id, title: item.title };
    }
    if (!isFree(store, slot)) {
      return problemResponse(request, "SLOT_TAKEN", {
        alternatives: alternatives(store, slot, LIMITS.slotAlternatives),
      });
    }
    store.touch();
    const lead = leadForContact(store, body.contact);
    const id = crypto.randomUUID();
    const now = store.iso();
    const booking: Booking = {
      id,
      refCode: bookingReference(store.config.brand.name, id),
      status: "confirmed",
      start: slot.start,
      end: slot.end,
      label: slot.label,
      timeZone: slot.timeZone,
      service: slot.service,
      resource: slot.resource,
      lead: { id: lead.id, name: lead.name ?? body.contact.name },
      catalogItem: property,
      channel: "widget",
      version: 1,
      createdAt: now,
      updatedAt: now,
    };
    store.bookings.set(id, booking);
    store.idempotency.set(body.idempotencyKey, { body: fingerprint, bookingId: id });
    store.emit("booking.created", id);
    store.emit("lead.upserted", lead.id);
    return reply(spec, booking);
  },
  "bookings.get": ({ store, request, params, spec }) => {
    const booking = findBooking(store, params.id);
    return booking === undefined ? problemResponse(request, "NOT_FOUND") : reply(spec, booking);
  },
  "bookings.reschedule": ({ store, request, params, body, spec }) => {
    const booking = findBooking(store, params.id);
    if (booking === undefined) return problemResponse(request, "NOT_FOUND");
    if (booking.version !== body.version) return problemResponse(request, "STALE_VERSION");
    const slot = slotForToken(store, body.slotToken);
    if (slot === undefined) return problemResponse(request, "SLOT_TOKEN_INVALID");
    if (Date.parse(slot.start) < store.now() + store.config.booking.leadTimeHours * HOUR) {
      return problemResponse(request, "SLOT_TOKEN_EXPIRED");
    }
    if (!isFree(store, slot, booking.id)) {
      return problemResponse(request, "SLOT_TAKEN", {
        alternatives: alternatives(store, slot, LIMITS.slotAlternatives),
      });
    }
    store.touch();
    const updated: Booking = {
      ...booking,
      status: "confirmed",
      start: slot.start,
      end: slot.end,
      label: slot.label,
      service: slot.service,
      resource: slot.resource,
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
      .filter(
        (lead) =>
          q === undefined ||
          [lead.name, lead.email, lead.intent].some((field) => field?.toLowerCase().includes(q)),
      )
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map((lead) => leadCard(store, lead));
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

    const terms = body.query?.toLowerCase().split(/\s+/).filter(Boolean) ?? [];
    const score = (item: CatalogItem) => {
      const haystack = [
        item.title,
        item.subtitle,
        item.summary,
        item.description,
        item.location?.label,
        ...item.highlights,
      ]
        .join(" ")
        .toLowerCase();
      return terms.filter((term) => haystack.includes(term)).length;
    };
    const featured = new Set(store.seed.featured);
    let rows = [...store.catalog.values()]
      .filter((item) => body.includeInactive || item.active)
      .filter((item) => body.category === null || item.category === body.category)
      .filter((item) => body.priceInterval === null || item.priceInterval === body.priceInterval)
      .filter((item) => body.price === null || matchesFilter(item.priceCents, body.price))
      .filter((item) =>
        Object.entries(body.filters).every(([key, f]) => matchesFilter(item.attributes[key], f)),
      )
      .filter((item) => terms.length === 0 || score(item) > 0);
    const newest = (a: CatalogItem, b: CatalogItem) => b.createdAt.localeCompare(a.createdAt);
    rows = rows.sort((a, b) => {
      if (body.sort === "price_asc") return a.priceCents - b.priceCents;
      if (body.sort === "price_desc") return b.priceCents - a.priceCents;
      if (body.sort === "newest") return newest(a, b);
      return (
        score(b) - score(a) ||
        Number(featured.has(b.id)) - Number(featured.has(a.id)) ||
        newest(a, b)
      );
    });
    const page = paginate(rows, body.cursor, body.limit);
    return reply(spec, { items: page.items.map(catalogCard), nextCursor: page.nextCursor });
  },
  "catalog.get": ({ store, request, params, spec }) => {
    const item = store.catalog.get(params.id);
    return item === undefined ? problemResponse(request, "NOT_FOUND") : reply(spec, item);
  },
  "catalog.create": ({ store, body, spec }) => {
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
    return doc === undefined ? problemResponse(request, "NOT_FOUND") : reply(spec, doc);
  },
  "documents.create": ({ store, request, body, spec }) => {
    const uploads = [...store.documents.values()].filter((d) => d.sourceType === "upload").length;
    if (uploads >= LIMITS.documentsPerSandbox)
      return problemResponse(request, "UPLOAD_LIMIT_REACHED");
    store.touch();
    const now = store.iso();
    const chunks = previewChunks(body.title, body.content);
    const doc: DocumentDetail = {
      id: crypto.randomUUID(),
      origin: "own",
      title: body.title,
      sourceType: "upload",
      catalogItemId: null,
      status: "ready",
      chunkCount: chunks.length,
      bytes: utf8Bytes(body.content),
      createdAt: now,
      updatedAt: now,
      content: body.content,
      chunks,
    };
    store.documents.set(doc.id, doc);
    store.emit("document.changed", doc.id);
    return reply(spec, doc);
  },
  "documents.update": ({ store, request, params, body, spec }) => {
    const doc = store.documents.get(params.id);
    if (doc === undefined) return problemResponse(request, "NOT_FOUND");
    store.touch();
    const title = body.title ?? doc.title;
    const content = body.content ?? doc.content;
    const chunks = previewChunks(title, content);
    const updated: DocumentDetail = {
      ...doc,
      origin: "own",
      title,
      content,
      chunks,
      chunkCount: chunks.length,
      bytes: utf8Bytes(content),
      updatedAt: store.iso(),
    };
    store.documents.set(updated.id, updated);
    store.emit("document.changed", updated.id);
    return reply(spec, updated);
  },
  "documents.delete": ({ store, request, params, spec }) => {
    const doc = store.documents.get(params.id);
    if (doc === undefined) return problemResponse(request, "NOT_FOUND");
    // Inherited seed documents are shared, zero-copy rows (C2.3): a sandbox can't delete them.
    if (doc.origin === "inherited") return problemResponse(request, "FORBIDDEN");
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
    const within = (start: string) => Date.parse(start) >= from && Date.parse(start) < to;
    return reply(spec, {
      timeZone: zone,
      resources,
      bookings: [...store.bookings.values()]
        .filter((b) => ids.has(b.resource.id) && within(b.start))
        .sort((a, b) => a.start.localeCompare(b.start)),
      exceptions: [...store.exceptions.values()].filter(
        (e) => ids.has(e.resourceId) && within(e.start),
      ),
    });
  },
  "resources.setHours": ({ store, request, params, body, spec }) => {
    const resource = store.resources.get(params.id);
    if (resource === undefined) return problemResponse(request, "NOT_FOUND");
    store.touch();
    const updated = { ...resource, weeklyHours: body.weeklyHours, origin: "own" as const };
    store.resources.set(updated.id, updated);
    return reply(spec, updated);
  },
  "exceptions.create": ({ store, request, body, spec }) => {
    if (!store.resources.has(body.resourceId)) return problemResponse(request, "NOT_FOUND");
    store.touch();
    const exception = { ...body, id: crypto.randomUUID() };
    store.exceptions.set(exception.id, exception);
    return reply(spec, exception);
  },
  "exceptions.delete": ({ store, request, params, spec }) => {
    if (!store.exceptions.delete(params.id)) return problemResponse(request, "NOT_FOUND");
    return reply(spec, undefined);
  },

  "insights.get": ({ store, query, spec }) => reply(spec, mockInsights(store, query.window)),
  "evals.runs": ({ store, spec }) => reply(spec, mockEvalRuns(store)),
};
