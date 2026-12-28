import {
  AvailabilityResponse,
  Booking,
  CalendarResponse,
  ChatMessageMetadata,
  CitationsPart,
  ENDPOINTS,
  type EndpointId,
  type ErrorCode,
  implicitErrors,
  Problem,
  RealtimeEvent,
  type Resource,
  type SlotOffer,
  Transcript,
} from "@orvix-ai-crm/contracts";
import { ERROR_STATUS, REALTIME_PING, REALTIME_PONG } from "@orvix-ai-crm/contracts/values";
import {
  addDays,
  localDateOf,
  localTimeOf,
  weekdayOf,
  zonedTimeToEpochMs,
} from "@orvix-ai-crm/core";
import realEstate from "@orvix-ai-crm/vertical-real-estate";
import { RequestHandler } from "msw";
import { setupServer } from "msw/node";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { encodeSlotToken, freeSlots, slotForToken } from "./availability";
import {
  AVAILABILITY_STEPS,
  bookEarlyElsewhere,
  bookElsewhere,
  CALENDAR_ARRIVAL,
  cancelElsewhere,
  deleteTimeOffElsewhere,
  EARLY_ARRIVAL,
  earlyHoursElsewhere,
  hoursElsewhere,
  moveElsewhere,
  timeOffElsewhere,
} from "./calendar-live";
import { createHandlers } from "./handlers";
import { MOCK_ROUTES } from "./routes";
import { MockStore, prepareSeed } from "./store";

const ORIGIN = "http://localhost";
const T0 = Date.parse("2026-12-08T15:00:00Z"); // Tuesday 10:00 EST
let clock = T0;
const store = new MockStore({ now: () => clock });
const handlers = createHandlers(store);
const server = setupServer(...handlers);

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
beforeEach(() => {
  clock = T0;
  store.reset();
  store.clearScenarios();
});
afterAll(() => server.close());

const ZONE = store.config.booking.timezone;
const today = () => localDateOf(clock, ZONE);
const ids = Object.keys(ENDPOINTS) as EndpointId[];

interface Req {
  path: string;
  query?: Record<string, string>;
  body?: unknown;
}

async function call(id: EndpointId, req: Req): Promise<Response> {
  const spec = ENDPOINTS[id];
  const url = new URL(req.path, ORIGIN);
  for (const [k, v] of Object.entries(req.query ?? {})) url.searchParams.set(k, v);
  return fetch(url, {
    method: spec.method,
    headers: req.body === undefined ? {} : { "Content-Type": "application/json" },
    body:
      req.body === undefined
        ? undefined
        : typeof req.body === "string"
          ? req.body
          : JSON.stringify(req.body),
  });
}

function firstFreeSlot(serviceKey: string, resourceKey?: string, skip = 0): SlotOffer {
  const slots =
    freeSlots(store, { serviceKey, resourceKey, from: today(), to: addDays(today(), 10) }) ?? [];
  const slot = slots[skip];
  if (slot === undefined) throw new Error("no free slot in the test window");
  return slot;
}

const first = <T>(map: Map<string, T>): T => {
  const value = map.values().next().value;
  if (value === undefined) throw new Error("empty");
  return value;
};

/** A valid request for every endpoint (the mapped type makes a missing one a type error). */
const VALID: { [K in EndpointId]: () => Req } = {
  "system.health": () => ({ path: "/api/health" }),
  "system.warm": () => ({ path: "/api/warm" }),
  "session.me": () => ({ path: "/api/me" }),
  "sandbox.reset": () => ({ path: "/api/sandbox/reset" }),
  "chat.send": () => ({
    path: "/api/chat",
    body: {
      kind: "message",
      conversationId: crypto.randomUUID(),
      text: "Hello",
      turnstileToken: null,
    },
  }),
  "conversations.get": () => ({ path: `/api/conversations/${first(store.conversations).id}` }),
  "realtime.connect": () => ({ path: "/api/realtime" }),
  "availability.list": () => ({
    path: "/api/availability",
    query: { serviceKey: "in-person-showing", from: today(), to: addDays(today(), 6) },
  }),
  "bookings.create": () => ({
    path: "/api/bookings",
    body: {
      slotToken: firstFreeSlot("virtual-showing").slotToken,
      contact: { name: "Robin Vale", email: "robin.vale@example.com", phone: null },
      catalogItemId: null,
      idempotencyKey: crypto.randomUUID(),
    },
  }),
  "bookings.get": () => ({ path: `/api/bookings/${first(store.bookings).id}` }),
  "bookings.reschedule": () => {
    const booking = [...store.bookings.values()].find(
      (b) => b.status === "confirmed" && b.start > store.iso(),
    );
    if (!booking) throw new Error("no upcoming booking");
    const slot = firstFreeSlot(booking.service.key, booking.resource.key);
    return {
      path: `/api/bookings/${booking.id}`,
      body: { slotToken: slot.slotToken, version: booking.version },
    };
  },
  "bookings.cancel": () => {
    const booking = first(store.bookings);
    return { path: `/api/bookings/${booking.id}/cancel`, body: { version: booking.version } };
  },
  "leads.list": () => ({ path: "/api/leads", query: { stage: "booked" } }),
  "leads.get": () => ({ path: `/api/leads/${first(store.leads).id}` }),
  "leads.update": () => ({
    path: `/api/leads/${first(store.leads).id}`,
    body: { stage: "qualified" },
  }),
  "catalog.search": () => ({
    path: "/api/catalog/search",
    body: {
      query: null,
      category: null,
      priceInterval: null,
      price: null,
      filters: {},
      sort: "relevance",
      includeInactive: false,
      cursor: null,
      limit: 24,
    },
  }),
  "catalog.get": () => ({ path: `/api/catalog/${first(store.catalog).id}` }),
  "catalog.create": () => {
    const {
      id: _i,
      origin: _o,
      currency: _c,
      createdAt: _a,
      updatedAt: _u,
      ...fields
    } = first(store.catalog);
    return { path: "/api/catalog", body: { ...fields, title: "A new listing" } };
  },
  "catalog.update": () => ({
    path: `/api/catalog/${first(store.catalog).id}`,
    body: { title: "Renamed listing" },
  }),
  "catalog.delete": () => ({ path: `/api/catalog/${first(store.catalog).id}` }),
  "documents.list": () => ({ path: "/api/documents" }),
  "documents.get": () => ({ path: `/api/documents/${first(store.documents).id}` }),
  "documents.create": () => ({
    path: "/api/documents",
    body: { title: "Parking guide", content: "## Visitors\n\nVisitor parking is on level 2." },
  }),
  "documents.update": () => ({
    path: `/api/documents/${first(store.documents).id}`,
    body: { title: "Renamed" },
  }),
  "documents.delete": () => {
    const doc = { ...first(store.documents), id: crypto.randomUUID(), origin: "own" as const };
    store.documents.set(doc.id, doc);
    return { path: `/api/documents/${doc.id}` };
  },
  "calendar.get": () => ({
    path: "/api/calendar",
    query: { from: today(), to: addDays(today(), 6) },
  }),
  "resources.setHours": () => ({
    path: `/api/resources/${first(store.resources).id}/hours`,
    body: { weeklyHours: store.config.booking.weeklyHours },
  }),
  "exceptions.create": () => ({
    path: "/api/availability/exceptions",
    body: {
      resourceId: first(store.resources).id,
      kind: "blackout",
      start: store.iso(clock + 86_400_000),
      end: store.iso(clock + 90_000_000),
      note: null,
    },
  }),
  "exceptions.delete": () => ({
    path: `/api/availability/exceptions/${first(store.exceptions).id}`,
  }),
  "insights.get": () => ({ path: "/api/insights", query: { window: "7d" } }),
  "evals.runs": () => ({ path: "/api/evals/runs" }),
};

function sseChunks(text: string): unknown[] {
  const lines = text.split("\n\n").filter(Boolean);
  expect(lines.at(-1)).toBe("data: [DONE]");
  return lines.slice(0, -1).map((line) => {
    expect(line.startsWith("data: ")).toBe(true);
    return JSON.parse(line.slice(6));
  });
}

async function expectProblem(res: Response, code: ErrorCode) {
  expect(res.status).toBe(ERROR_STATUS[code]);
  expect(res.headers.get("content-type")).toBe("application/problem+json");
  const body = Problem.parse(await res.json());
  expect(body.code).toBe(code);
  return body;
}

describe("registry parity (U1)", () => {
  it("has exactly one mock route per registry endpoint (31)", () => {
    // 31 since 1.3 (PROGRESS and PLAN said 32 until 1.4a corrected the count).
    expect(ids).toHaveLength(31);
    expect(Object.keys(MOCK_ROUTES).sort()).toEqual([...ids].sort());
  });

  it("registers one HTTP handler per endpoint with the registry's method and path, plus the socket", () => {
    const httpHandlers = handlers.filter((h) => h instanceof RequestHandler) as RequestHandler[];
    const registered = httpHandlers.map((h) => {
      const info = h.info as { method?: unknown; path?: unknown };
      return `${String(info.method)} ${String(info.path)}`;
    });
    expect(registered.sort()).toEqual(
      ids.map((id) => `${ENDPOINTS[id].method} *${ENDPOINTS[id].path}`).sort(),
    );
    expect(handlers.length - httpHandlers.length).toBe(1);
  });
});

describe("every endpoint answers a valid request with its contract", () => {
  it.each(ids)("%s", async (id) => {
    const spec = ENDPOINTS[id];
    const res = await call(id, VALID[id]());
    if (spec.kind === "websocket") {
      // A plain HTTP request can't upgrade (the Worker answers 426 too); sockets are tested below.
      await expectProblem(res, "UPGRADE_REQUIRED");
      return;
    }
    expect(res.status).toBe(spec.status);
    if (spec.kind === "sse") {
      expect(res.headers.get("content-type")).toBe("text/event-stream");
      expect(res.headers.get("x-vercel-ai-ui-message-stream")).toBe("v1");
      expect(sseChunks(await res.text()).length).toBeGreaterThan(3);
      return;
    }
    if (spec.response === null) {
      expect(await res.text()).toBe("");
      return;
    }
    expect(res.headers.get("content-type")).toBe("application/json");
    const parsed = spec.response.safeParse(await res.json());
    expect(parsed.error?.issues ?? []).toEqual([]);
  });
});

describe("validation and declared errors", () => {
  const withInput = ids.filter((id) => {
    const s = ENDPOINTS[id];
    return s.params !== null || s.query !== null || s.body !== null;
  });

  it.each(withInput)("%s rejects invalid input with VALIDATION_FAILED", async (id) => {
    const spec = ENDPOINTS[id];
    const valid = VALID[id]();
    const req: Req = { ...valid };
    let where = "body";
    if (spec.params !== null) {
      req.path = valid.path.replace(
        /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/,
        "not-a-uuid",
      );
      where = "params";
    } else if (spec.query !== null) {
      req.query = { ...valid.query, unexpected: "1" };
      where = "query";
    } else {
      req.body = "{not json";
    }
    const problem = await expectProblem(await call(id, req), "VALIDATION_FAILED");
    if (problem.code === "VALIDATION_FAILED") expect(problem.issues[0]?.path[0]).toBe(where);
  });

  const cases = ids.flatMap((id) => {
    const spec = ENDPOINTS[id];
    return [...new Set([...spec.errors, ...implicitErrors(spec)])].map(
      (code) => [id, code] as const,
    );
  });

  it.each(cases)("%s can return %s (preview scenario) as a valid problem", async (id, code) => {
    store.force(id, code);
    await expectProblem(await call(id, VALID[id]()), code);
  });
});

describe("booking flows (C2.2, D1)", () => {
  const contact = {
    name: "Robin Vale",
    email: "robin.vale@example.com",
    phone: "+1 (404) 555-0150",
  };

  it("books a free slot, links a lead and shows it on the calendar", async () => {
    const slot = firstFreeSlot("in-person-showing", "daniel-ortiz");
    const listing = [...store.catalog.values()].find((c) => c.active);
    const res = await call("bookings.create", {
      path: "/api/bookings",
      body: {
        slotToken: slot.slotToken,
        contact,
        catalogItemId: listing?.id,
        idempotencyKey: crypto.randomUUID(),
      },
    });
    expect(res.status).toBe(201);
    const booking = Booking.parse(await res.json());
    expect(booking.refCode).toMatch(/^CR-[2-9A-HJKMNP-TV-Z]{6}$/);
    expect(booking.catalogItem?.id).toBe(listing?.id);
    const lead = store.leadDetail(booking.lead?.id ?? "");
    expect(lead?.stage).toBe("booked");
    expect(lead?.source).toBe("widget");
    expect(store.sandbox).not.toBeNull();

    const calendar = await call("calendar.get", {
      path: "/api/calendar",
      query: { from: today(), to: addDays(today(), 10) },
    });
    const body = (await calendar.json()) as { bookings: { id: string }[] };
    expect(body.bookings.map((b) => b.id)).toContain(booking.id);
  });

  it("rejects a second booking of the same slot with SLOT_TAKEN and free alternatives", async () => {
    const slot = firstFreeSlot("in-person-showing", "maya-chen");
    const body = () => ({
      slotToken: slot.slotToken,
      contact,
      catalogItemId: null,
      idempotencyKey: crypto.randomUUID(),
    });
    expect((await call("bookings.create", { path: "/api/bookings", body: body() })).status).toBe(
      201,
    );
    const problem = await expectProblem(
      await call("bookings.create", { path: "/api/bookings", body: body() }),
      "SLOT_TAKEN",
    );
    if (problem.code !== "SLOT_TAKEN") return;
    expect(problem.alternatives.length).toBeGreaterThan(0);
    for (const alternative of problem.alternatives) {
      expect(alternative.resource.key).toBe("maya-chen");
      expect(alternative.start).not.toBe(slot.start);
    }
  });

  it("replays an idempotency key and refuses its reuse for a different body", async () => {
    const key = crypto.randomUUID();
    const slot = firstFreeSlot("virtual-showing");
    const request = {
      slotToken: slot.slotToken,
      contact,
      catalogItemId: null,
      idempotencyKey: key,
    };
    const a = Booking.parse(
      await (await call("bookings.create", { path: "/api/bookings", body: request })).json(),
    );
    const again = await call("bookings.create", { path: "/api/bookings", body: request });
    expect(again.status).toBe(201);
    expect(Booking.parse(await again.json()).id).toBe(a.id);
    const other = { ...request, contact: { ...contact, name: "Someone Else" } };
    await expectProblem(
      await call("bookings.create", { path: "/api/bookings", body: other }),
      "IDEMPOTENCY_KEY_REUSED",
    );
  });

  it("refuses forged and expired slot tokens", async () => {
    const forged = {
      slotToken: "mock.bm90LWEtdG9rZW4tYXQtYWxs",
      contact,
      catalogItemId: null,
      idempotencyKey: crypto.randomUUID(),
    };
    await expectProblem(
      await call("bookings.create", { path: "/api/bookings", body: forged }),
      "SLOT_TOKEN_INVALID",
    );
    const slot = firstFreeSlot("virtual-showing", "daniel-ortiz");
    clock = Date.parse(slot.start) - 60 * 60_000; // inside the 2-hour lead time
    const late = {
      slotToken: slot.slotToken,
      contact,
      catalogItemId: null,
      idempotencyKey: crypto.randomUUID(),
    };
    await expectProblem(
      await call("bookings.create", { path: "/api/bookings", body: late }),
      "SLOT_TOKEN_EXPIRED",
    );
    const offGrid = encodeSlotToken(
      "daniel-ortiz",
      "virtual-showing",
      Date.parse(slot.start) + 7 * 60_000,
    );
    await expectProblem(
      await call("bookings.create", {
        path: "/api/bookings",
        body: { ...late, slotToken: offGrid },
      }),
      "SLOT_TOKEN_INVALID",
    );
  });

  it("reschedules with optimistic concurrency and frees the slot on cancel", async () => {
    const booking = [...store.bookings.values()].find(
      (b) => b.status === "confirmed" && b.start > store.iso(),
    );
    if (!booking) throw new Error("no upcoming booking");
    const slot = firstFreeSlot(booking.service.key, booking.resource.key);
    const stale = await call("bookings.reschedule", {
      path: `/api/bookings/${booking.id}`,
      body: { slotToken: slot.slotToken, version: booking.version + 1 },
    });
    await expectProblem(stale, "STALE_VERSION");
    const moved = Booking.parse(
      await (
        await call("bookings.reschedule", {
          path: `/api/bookings/${booking.id}`,
          body: { slotToken: slot.slotToken, version: booking.version },
        })
      ).json(),
    );
    expect(moved.start).toBe(slot.start);
    expect(moved.version).toBe(booking.version + 1);
    expect(
      freeSlots(store, {
        serviceKey: slot.service.key,
        resourceKey: slot.resource.key,
        from: today(),
        to: addDays(today(), 10),
      })?.map((s) => s.start),
    ).not.toContain(slot.start);

    const cancelled = Booking.parse(
      await (
        await call("bookings.cancel", {
          path: `/api/bookings/${booking.id}/cancel`,
          body: { version: moved.version },
        })
      ).json(),
    );
    expect(cancelled.status).toBe("cancelled");
    expect(
      freeSlots(store, {
        serviceKey: slot.service.key,
        resourceKey: slot.resource.key,
        from: today(),
        to: addDays(today(), 10),
      })?.map((s) => s.start),
    ).toContain(slot.start);
  });

  it("resets the sandbox back to the seed", async () => {
    await call("bookings.create", VALID["bookings.create"]());
    await call("catalog.delete", VALID["catalog.delete"]());
    expect(store.catalog.size).toBe(23);
    await call("sandbox.reset", { path: "/api/sandbox/reset" });
    expect(store.catalog.size).toBe(24);
    expect(store.bookings.size).toBe(10);
    expect(store.sandbox).toBeNull();
  });
});

describe("catalog, pipeline and knowledge", () => {
  const search = (extra: Record<string, unknown>) =>
    call("catalog.search", {
      path: "/api/catalog/search",
      body: { ...(VALID["catalog.search"]().body as object), ...extra },
    });

  it("separates rentals from sales (U1) and filters by vertical fields", async () => {
    const rentals = (await (await search({ priceInterval: "month" })).json()) as {
      items: { priceInterval: string }[];
    };
    expect(rentals.items).toHaveLength(7); // 8 rentals, 1 leased (inactive)
    expect(rentals.items.every((i) => i.priceInterval === "month")).toBe(true);
    const big = (await (
      await search({ priceInterval: "one_time", filters: { bedrooms: { min: 4, max: null } } })
    ).json()) as {
      items: { attributes: { bedrooms: number } }[];
    };
    expect(big.items.length).toBeGreaterThan(0);
    expect(big.items.every((i) => i.attributes.bedrooms >= 4)).toBe(true);
    const problem = await expectProblem(
      await search({ filters: { pool: { equals: true } } }),
      "VALIDATION_FAILED",
    );
    if (problem.code === "VALIDATION_FAILED")
      expect(problem.issues[0]?.path).toEqual(["body", "filters", "pool"]);
  });

  it("moves a lead between stages and lists it there", async () => {
    const lead = [...store.leads.values()].find((l) => l.stage === "new");
    await call("leads.update", { path: `/api/leads/${lead?.id}`, body: { stage: "qualified" } });
    const list = (await (
      await call("leads.list", { path: "/api/leads", query: { stage: "qualified" } })
    ).json()) as {
      items: { id: string }[];
    };
    expect(list.items.map((l) => l.id)).toContain(lead?.id);
  });

  it("filters leads by urgency and source and orders them by each sort (ADR-0014 rev. 1.9)", async () => {
    type Card = {
      id: string;
      name: string | null;
      urgency: string | null;
      source: string;
      score: number | null;
      updatedAt: string;
      nextBooking: { start: string } | null;
    };
    const list = async (query: Record<string, string>) =>
      (
        (await (await call("leads.list", { path: "/api/leads", query })).json()) as {
          items: Card[];
        }
      ).items;
    const high = await list({ urgency: "high" });
    expect(high.length).toBeGreaterThan(0);
    expect(high.every((l) => l.urgency === "high")).toBe(true);
    expect(await list({ source: "agent" })).toEqual([]);
    expect((await list({ source: "seed" })).length).toBe(store.leads.size);

    const recent = await list({});
    expect(recent.map((l) => l.updatedAt)).toEqual(
      [...recent.map((l) => l.updatedAt)].sort().reverse(),
    );
    const scores = (await list({ sort: "score" })).map((l) => l.score);
    const scored = scores.filter((s): s is number => s !== null);
    expect(scored).toEqual([...scored].sort((a, b) => b - a));
    expect(scores.slice(scored.length).every((s) => s === null)).toBe(true);
    const names = (await list({ sort: "name" })).map((l) => l.name);
    const named = names.filter((n): n is string => n !== null);
    expect(named).toEqual([...named].sort((a, b) => a.localeCompare(b, "en-US")));
    const next = (await list({ sort: "next_showing" })).map((l) => l.nextBooking?.start ?? null);
    const booked = next.filter((s): s is string => s !== null);
    expect(booked.length).toBeGreaterThan(0);
    expect(booked).toEqual([...booked].sort());
    expect(next.slice(booked.length).every((s) => s === null)).toBe(true);
  });

  it("caps guest uploads at 3, and deleting an inherited document hides it (C2.3; flipped in 1.10b)", async () => {
    for (let i = 0; i < 3; i++) {
      const res = await call("documents.create", {
        path: "/api/documents",
        body: { title: `Doc ${i}`, content: "Text." },
      });
      expect(res.status).toBe(201);
    }
    await expectProblem(
      await call("documents.create", {
        path: "/api/documents",
        body: { title: "Doc 4", content: "Text." },
      }),
      "UPLOAD_LIMIT_REACHED",
    );
    // ADR-0015 "Revision 1.10": an inherited document is hidden for this sandbox, as
    // `catalog.delete` already does (it was `FORBIDDEN` until 1.10b).
    const inherited = first(store.documents);
    expect(inherited.origin).toBe("inherited");
    const res = await call("documents.delete", { path: `/api/documents/${inherited.id}` });
    expect(res.status).toBe(204);
    const list = (await (await call("documents.list", { path: "/api/documents" })).json()) as {
      items: { id: string }[];
    };
    expect(list.items.some((d) => d.id === inherited.id)).toBe(false);
    await expectProblem(
      await call("documents.delete", { path: `/api/documents/${inherited.id}` }),
      "NOT_FOUND",
    );
  });
});

describe("chat and transcripts (ADR-0006: Replay is labelled)", () => {
  it("streams a Replay-labelled reply with validated citations and records the transcript", async () => {
    const conversationId = crypto.randomUUID();
    const res = await call("chat.send", {
      path: "/api/chat",
      body: { kind: "message", conversationId, text: "Do you have lofts?", turnstileToken: null },
    });
    const chunks = sseChunks(await res.text()) as {
      type: string;
      messageMetadata?: unknown;
      data?: unknown;
      delta?: string;
    }[];
    expect(chunks[0]?.type).toBe("start");
    const metadata = ChatMessageMetadata.parse(chunks[0]?.messageMetadata);
    expect(metadata.mode).toBe("replay");
    const citations = CitationsPart.parse(chunks.find((c) => c.type === "data-citations")?.data);
    const text = chunks
      .filter((c) => c.type === "text-delta")
      .map((c) => c.delta)
      .join("");
    for (const item of citations.items) expect(text).toContain(`[[${item.handle}]]`);
    expect(chunks.at(-1)?.type).toBe("finish");

    const transcript = Transcript.parse(
      await (
        await call("conversations.get", { path: `/api/conversations/${conversationId}` })
      ).json(),
    );
    expect(transcript.messages.map((m) => m.role)).toEqual(["user", "assistant"]);
  });

  it("stops at the turn limit", async () => {
    const conversationId = crypto.randomUUID();
    const send = () =>
      call("chat.send", {
        path: "/api/chat",
        body: { kind: "message", conversationId, text: "Hi", turnstileToken: null },
      });
    for (let i = 0; i < 12; i++) expect((await send()).status).toBe(200);
    await expectProblem(await send(), "TURN_LIMIT_REACHED");
  });

  it("serves seeded transcripts as Replay", async () => {
    for (const transcript of store.conversations.values()) expect(transcript.mode).toBe("replay");
  });
});

describe("realtime socket (ADR-0011)", () => {
  it("answers ping and pushes thin events after a booking", async () => {
    const socket = new WebSocket("ws://localhost/api/realtime");
    await new Promise((resolve, reject) => {
      socket.onopen = resolve;
      socket.onerror = reject;
    });
    const messages: string[] = [];
    socket.onmessage = (event) => messages.push(String(event.data));
    socket.send(REALTIME_PING);
    await call("bookings.create", VALID["bookings.create"]());
    await new Promise((resolve) => setTimeout(resolve, 20));
    socket.close();
    expect(messages).toContain(REALTIME_PONG);
    const events = messages
      .filter((m) => m !== REALTIME_PONG)
      .map((m) => RealtimeEvent.parse(JSON.parse(m)));
    expect(events.map((e) => e.type)).toEqual(["booking.created", "lead.upserted"]);
  });
});

describe("relative dates at awkward moments (U6)", () => {
  const atAnchor = (iso: string) => new MockStore({ now: () => Date.parse(iso) });

  it("offers Sunday slots only inside an extra opening", () => {
    const sunday = atAnchor("2026-12-13T15:00:00Z");
    const from = localDateOf(sunday.now(), ZONE);
    const slots =
      freeSlots(sunday, { serviceKey: "in-person-showing", from, to: addDays(from, 13) }, 5000) ??
      [];
    const extras = [...sunday.exceptions.values()].filter((e) => e.kind === "extra");
    for (const slot of slots) {
      expect(Date.parse(slot.start)).toBeGreaterThanOrEqual(sunday.now() + 2 * 3_600_000);
      if (slot.label.startsWith("Sun")) {
        expect(extras.some((e) => slot.start >= e.start && slot.end <= e.end)).toBe(true);
      }
    }
    expect(slots.some((s) => s.label.startsWith("Sun"))).toBe(true);
  });

  it("labels slots EST before spring-forward and EDT after it", () => {
    const friday = atAnchor("2027-03-12T15:00:00Z");
    const slots =
      freeSlots(
        friday,
        { serviceKey: "virtual-showing", from: "2027-03-12", to: "2027-03-15" },
        5000,
      ) ?? [];
    const friLabel = slots.find((s) => s.label.startsWith("Fri"))?.label ?? "";
    const monSlot = slots.find((s) => s.label.startsWith("Mon"));
    expect(friLabel).toMatch(/EST$/);
    expect(monSlot?.label).toMatch(/EDT$/);
    expect(monSlot?.start).toBe("2027-03-15T13:00:00.000Z"); // 09:00 EDT
  });

  it("keeps the seed valid across the fall-back weekend", () => {
    const store2 = atAnchor("2026-10-31T14:00:00Z");
    for (const booking of store2.bookings.values()) Booking.parse(booking);
    const monday =
      freeSlots(store2, {
        serviceKey: "in-person-showing",
        from: "2026-11-02",
        to: "2026-11-02",
      }) ?? [];
    expect(monday[0]?.start).toBe("2026-11-02T14:00:00.000Z"); // 09:00 EST
  });
});

describe("calendar and slot-engine fixes (1.11a, ADR-0015 'Revision 1.11')", () => {
  const resource = (key: string) => {
    const found = [...store.resources.values()].find((r) => r.key === key);
    if (!found) throw new Error(key);
    return found;
  };
  const upcoming = (resourceKey: string) => {
    const found = [...store.bookings.values()]
      .filter(
        (b) => b.status === "confirmed" && b.resource.key === resourceKey && b.start > store.iso(),
      )
      .sort((a, b) => a.start.localeCompare(b.start))[0];
    if (!found) throw new Error(`no upcoming booking for ${resourceKey}`);
    return found;
  };

  it("returns what overlaps the range, not only what starts in it (c)", async () => {
    const maya = resource("maya-chen");
    const start = zonedTimeToEpochMs(addDays(today(), 2), "18:00", ZONE);
    store.exceptions.set("e0000000-0000-4000-8000-000000000001", {
      id: "e0000000-0000-4000-8000-000000000001",
      resourceId: maya.id,
      kind: "blackout",
      start: new Date(start).toISOString(),
      end: new Date(start + 3 * 86_400_000).toISOString(),
      note: "Away",
    });
    const res = await call("calendar.get", {
      path: "/api/calendar",
      query: { from: addDays(today(), 4), to: addDays(today(), 4) },
    });
    const body = CalendarResponse.parse(await res.json());
    expect(body.exceptions.map((e) => e.id)).toContain("e0000000-0000-4000-8000-000000000001");
  });

  it("resolves holidays inside the range, recurring dates included (D3)", async () => {
    const res = await call("calendar.get", {
      path: "/api/calendar",
      query: { from: "2026-12-20", to: "2027-01-02" },
    });
    const body = CalendarResponse.parse(await res.json());
    expect(body.holidays).toEqual([
      { date: "2026-12-25", name: "Christmas Day" },
      { date: "2027-01-01", name: "New Year's Day" },
    ]);
    const none = CalendarResponse.parse(
      await (
        await call("calendar.get", {
          path: "/api/calendar",
          query: { from: "2027-02-01", to: "2027-02-07" },
        })
      ).json(),
    );
    expect(none.holidays).toEqual([]);
  });

  it("starts slots on the step grid when an opening starts off it (g)", async () => {
    const daniel = resource("daniel-ortiz");
    const day = addDays(today(), 7);
    const weekday = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"][
      new Date(`${day}T12:00:00Z`).getUTCDay()
    ] as keyof typeof daniel.weeklyHours;
    store.resources.set(daniel.id, {
      ...daniel,
      weeklyHours: { ...daniel.weeklyHours, [weekday]: [["09:10", "11:00"]] },
    });
    const slots =
      freeSlots(store, {
        serviceKey: "virtual-showing",
        resourceKey: "daniel-ortiz",
        from: day,
        to: day,
      }) ?? [];
    expect(slots[0]?.label).toMatch(/9:15/);
    for (const slot of slots) {
      const minute = new Date(slot.start).getUTCMinutes();
      expect(minute % 15).toBe(0);
      expect(slotForToken(store, slot.slotToken)).toBeDefined();
    }
  });

  it("merges an extra opening with the weekly hours, so no slot is offered twice (g)", () => {
    const maya = resource("maya-chen");
    const day = addDays(today(), 7);
    const weekday = weekdayOf(day);
    if (maya.weeklyHours[weekday].length === 0) return;
    store.exceptions.set("e0000000-0000-4000-8000-000000000002", {
      id: "e0000000-0000-4000-8000-000000000002",
      resourceId: maya.id,
      kind: "extra",
      start: new Date(zonedTimeToEpochMs(day, "08:00", ZONE)).toISOString(),
      end: new Date(zonedTimeToEpochMs(day, "10:00", ZONE)).toISOString(),
      note: null,
    });
    const slots =
      freeSlots(store, {
        serviceKey: "buyer-consultation",
        resourceKey: "maya-chen",
        from: day,
        to: day,
      }) ?? [];
    const starts = slots.map((s) => s.start);
    expect(new Set(starts).size).toBe(starts.length);
    expect(slots[0]?.label).toMatch(/8:00/);
  });

  it("re-checks blackouts when a token books or moves a showing (g)", async () => {
    const slot = firstFreeSlot("in-person-showing", "maya-chen");
    store.exceptions.set("e0000000-0000-4000-8000-000000000003", {
      id: "e0000000-0000-4000-8000-000000000003",
      resourceId: slot.resource.id,
      kind: "blackout",
      start: slot.start,
      end: slot.end,
      note: null,
    });
    await expectProblem(
      await call("bookings.create", {
        path: "/api/bookings",
        body: {
          slotToken: slot.slotToken,
          contact: { name: "Robin Vale", email: "robin.vale@example.com", phone: null },
          catalogItemId: null,
          idempotencyKey: crypto.randomUUID(),
        },
      }),
      "SLOT_TAKEN",
    );
    const booking = upcoming("maya-chen");
    if (booking.service.key !== slot.service.key) return;
    await expectProblem(
      await call("bookings.reschedule", {
        path: `/api/bookings/${booking.id}`,
        body: { slotToken: slot.slotToken, version: booking.version },
      }),
      "SLOT_TAKEN",
    );
  });

  it("keeps a reschedule to the same agent and service, and refuses a cancelled booking (h)", async () => {
    const booking = upcoming("maya-chen");
    const other = firstFreeSlot(booking.service.key, "daniel-ortiz");
    await expectProblem(
      await call("bookings.reschedule", {
        path: `/api/bookings/${booking.id}`,
        body: { slotToken: other.slotToken, version: booking.version },
      }),
      "SLOT_TOKEN_INVALID",
    );
    const cancelled = [...store.bookings.values()].find((b) => b.status === "cancelled");
    if (!cancelled) throw new Error("the seed has a cancelled booking");
    const slot = firstFreeSlot(cancelled.service.key, cancelled.resource.key);
    await expectProblem(
      await call("bookings.reschedule", {
        path: `/api/bookings/${cancelled.id}`,
        body: { slotToken: slot.slotToken, version: cancelled.version },
      }),
      "STALE_VERSION",
    );
    expect(store.bookings.get(cancelled.id)?.status).toBe("cancelled");
  });

  it("offers the times next to a showing's own slot with excludeBookingId (U3)", async () => {
    const booking = upcoming("maya-chen");
    const day = localDateOf(Date.parse(booking.start), ZONE);
    const query = { serviceKey: booking.service.key, resourceKey: "maya-chen", from: day, to: day };
    const without = AvailabilityResponse.parse(
      await (await call("availability.list", { path: "/api/availability", query })).json(),
    );
    const withIt = AvailabilityResponse.parse(
      await (
        await call("availability.list", {
          path: "/api/availability",
          query: { ...query, excludeBookingId: booking.id },
        })
      ).json(),
    );
    const starts = withIt.slots.map((s) => s.start);
    expect(starts).toContain(booking.start);
    expect(without.slots.map((s) => s.start)).not.toContain(booking.start);
    expect(withIt.slots.length).toBeGreaterThan(without.slots.length);
    await expectProblem(
      await call("availability.list", {
        path: "/api/availability",
        query: { ...query, excludeBookingId: "f0000000-0000-4000-8000-000000000009" },
      }),
      "NOT_FOUND",
    );
  });

  it("?live=calendar books, moves and cancels showings with their events (U5)", () => {
    const events: string[] = [];
    const stop = store.subscribe((e) => events.push(e.type));
    const booked = bookElsewhere(store);
    const moved = moveElsewhere(store);
    const cancelled = cancelElsewhere(store, moved?.id);
    stop();
    expect(booked?.lead?.name).toBe(CALENDAR_ARRIVAL.name);
    expect(moved?.version).toBeGreaterThan(1);
    expect(cancelled?.status).toBe("cancelled");
    expect(cancelled?.id).not.toBe(moved?.id);
    expect(events).toEqual([
      "booking.created",
      "lead.upserted",
      "booking.updated",
      "booking.cancelled",
    ]);
  });

  it("?live=availability changes hours and exceptions, then books before the first hour (1.11b)", () => {
    const events: { type: string; id: string }[] = [];
    const stop = store.subscribe((e) => events.push(e));
    const agents = [...store.resources.values()];
    const maya = agents[0] as Resource;
    const priya = agents.at(-1) as Resource;
    expect(AVAILABILITY_STEPS).toEqual([
      timeOffElsewhere,
      hoursElsewhere,
      deleteTimeOffElsewhere,
      earlyHoursElsewhere,
      bookEarlyElsewhere,
    ]);
    const [off, hours, gone, early, booked] = AVAILABILITY_STEPS.map((step) => step(store)) as [
      ReturnType<typeof timeOffElsewhere>,
      ReturnType<typeof hoursElsewhere>,
      ReturnType<typeof deleteTimeOffElsewhere>,
      ReturnType<typeof earlyHoursElsewhere>,
      ReturnType<typeof bookEarlyElsewhere>,
    ];
    stop();
    expect(off).toMatchObject({ resourceId: priya.id, kind: "blackout" });
    expect(hours?.weeklyHours.tue[0]?.[0]).toBe("07:00");
    expect(hours?.origin).toBe("own");
    expect(store.exceptions.has(gone?.id ?? "")).toBe(false);
    expect(early).toMatchObject({ resourceId: maya.id, kind: "extra" });
    // The showing lies inside the extra hours, long before anyone's opening time.
    expect(booked?.lead?.name).toBe(EARLY_ARRIVAL.name);
    expect(booked?.start).toBe(early?.start);
    expect(localTimeOf(Date.parse(booked?.start ?? ""), ZONE)).toBe("05:00");
    expect(events).toEqual([
      { type: "availability.changed", id: priya.id },
      { type: "availability.changed", id: priya.id },
      { type: "availability.changed", id: priya.id },
      { type: "availability.changed", id: maya.id },
      { type: "booking.created", id: booked?.id },
      { type: "lead.upserted", id: booked?.lead?.id },
    ]);
  });
});

describe("hours and exceptions tell everyone, and create the sandbox (1.11b, D2, D4)", () => {
  const priya = () =>
    [...store.resources.values()].find((r) => r.key === "priya-raman") as Resource;

  it("saving hours, adding and deleting an exception each send `availability.changed`", async () => {
    const events: { type: string; id: string }[] = [];
    const stop = store.subscribe((e) => events.push(e));
    const agent = priya();
    const saved = await call("resources.setHours", {
      path: `/api/resources/${agent.id}/hours`,
      body: { weeklyHours: { ...agent.weeklyHours, sat: [] } },
    });
    expect(((await saved.json()) as Resource).origin).toBe("own");
    const added = await call("exceptions.create", {
      path: "/api/availability/exceptions",
      body: {
        resourceId: agent.id,
        kind: "blackout",
        start: new Date(T0 + 86_400_000).toISOString(),
        end: new Date(T0 + 90_000_000).toISOString(),
        note: null,
      },
    });
    const { id } = (await added.json()) as { id: string };
    const deleted = await call("exceptions.delete", {
      path: `/api/availability/exceptions/${id}`,
    });
    stop();
    expect(deleted.status).toBe(204);
    expect(events).toEqual(Array(3).fill({ type: "availability.changed", id: agent.id }));
  });

  it("deleting a seeded exception as the first write creates the sandbox, like every write (D2)", async () => {
    const [seeded] = [...store.exceptions.keys()];
    expect(store.sandbox).toBeNull();
    const missing = await call("exceptions.delete", {
      path: "/api/availability/exceptions/c3e4a5b6-7d8e-4f9a-8b1c-2d3e4f5a6b7c",
    });
    expect(missing.status).toBe(404);
    expect(store.sandbox).toBeNull();
    await call("exceptions.delete", { path: `/api/availability/exceptions/${seeded}` });
    expect(store.sandbox).not.toBeNull();
  });
});

describe("a prepared seed can be shared (1.11c, ADR-0021 C9)", () => {
  it("is frozen all the way down, so a route that changed a row in place would throw", () => {
    const open: string[] = [];
    const walk = (value: unknown, path: string) => {
      if (typeof value !== "object" || value === null) return;
      if (!Object.isFrozen(value)) open.push(path);
      for (const [key, inner] of Object.entries(value)) walk(inner, `${path}.${key}`);
    };
    walk(prepareSeed(realEstate, T0), "seed");
    walk(store.seed, "store.seed");
    expect(open).toEqual([]);
  });

  it("two stores on one seed don't see each other's changes, and a reset prepares a new one", () => {
    const seed = prepareSeed(realEstate, T0);
    let now = T0;
    const [mine, other] = [
      new MockStore({ now: () => now, seed }),
      new MockStore({ now: () => T0, seed }),
    ];
    const before = structuredClone([...other.bookings.values()]);
    expect(cancelElsewhere(mine)).toBeDefined();
    expect([...mine.bookings.values()]).not.toEqual(before);
    expect([...other.bookings.values()]).toEqual(before);
    now = T0 + 7 * 86_400_000;
    mine.reset();
    expect(mine.seed).not.toBe(seed);
    expect(other.seed).toBe(seed);
  });
});
