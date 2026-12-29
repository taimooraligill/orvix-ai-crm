import { fixtureId } from "@orvix-ai-crm/config";
import {
  CheckAvailabilityOutput,
  type LeadCard,
  type LeadDetail,
  LeadListResponse,
} from "@orvix-ai-crm/contracts";
import { LEAD_STAGES, LIMITS, REALTIME_PING, REALTIME_PONG } from "@orvix-ai-crm/contracts/values";
import realEstate from "@orvix-ai-crm/vertical-real-estate";
import { InfiniteQueryObserver, MutationObserver, QueryClient } from "@tanstack/react-query";
import * as fc from "fast-check";
import { setupServer } from "msw/node";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ApiError } from "../api/client";
import { Conversation, type ConversationEvent } from "../chat/conversation";
import { createHandlers } from "../mocks/handlers";
import { DEMO_ARRIVAL, MockStore } from "../mocks/store";
import type { PipelineApi, PipelineEnv } from "../pipeline/api";
import { itemsOf, type Pages } from "../pipeline/cache";
import { qualificationSpecOf } from "../pipeline/qualification-spec";
import { leadListQuery, MOVE_KEY, type MoveRequest, moveLeadOptions } from "../pipeline/queries";
import type { OrvixBrand } from "../shell/brand-types";
import { CLIENT_SEARCH_LIMIT, clientCommand, clientSearchTerm } from "../shell/client-search";
import { liveStatusLabel, pipelineBadge, remoteToastText } from "./copy";
import { invalidationFor, parseFrame, REALTIME_KEYS } from "./events";
import { LocalWrites } from "./local-writes";
import {
  BATCH_MS,
  isNewLead,
  planToasts,
  RealtimeProcessor,
  type RemoteToast,
  refreshAll,
} from "./processor";
import {
  BACKOFF_CAP_MS,
  backoffDelay,
  RealtimeSocket,
  type RealtimeStatus,
  type SocketLike,
} from "./socket";

/**
 * The workspace's realtime client (1.9b; ADR-0011 "Client (1.9b)", ADR-0019 §14): the socket's
 * heartbeat and full-jitter reconnects on fake timers; the frame parser and what each event
 * refetches; the tab's writes registry; which batches earn a toast; and, against the real MSW
 * socket, a booking made elsewhere, the assistant's own booking (one toast, never two), the
 * board's own move, `?live=demo`, `?live=reconnect`, and unknown events.
 */

const BRAND: OrvixBrand = {
  key: realEstate.key,
  name: realEstate.brand.name,
  site: "demo",
  sampleContact: null,
  locale: realEstate.locale,
  dir: "ltr",
  logo: { name: realEstate.brand.name, mark: "<svg></svg>", wordmark: { lead: "A" } },
  terminology: realEstate.terminology,
  stages: realEstate.pipeline.stages,
  chat: null,
  qualification: qualificationSpecOf(realEstate),
};
const LOCALE = realEstate.locale;
const lead = (key: string) => fixtureId(realEstate.key, "lead", key);

// ── The socket, on fake timers ──────────────────────────────────────────────────────────────

class FakeSocket implements SocketLike {
  sent: string[] = [];
  closed: [number | undefined, string | undefined] | null = null;
  onopen: SocketLike["onopen"] = null;
  onmessage: SocketLike["onmessage"] = null;
  onclose: SocketLike["onclose"] = null;
  onerror: SocketLike["onerror"] = null;
  send(data: string) {
    this.sent.push(data);
  }
  close(code?: number, reason?: string) {
    this.closed = [code, reason];
  }
  open() {
    this.onopen?.(new Event("open"));
  }
  message(data: unknown) {
    this.onmessage?.({ data } as MessageEvent);
  }
  drop() {
    this.onclose?.({ code: 1006 } as CloseEvent);
  }
}

function rig(random: () => number = () => 0.5) {
  let now = 0;
  let nextId = 1;
  const timers = new Map<number, { at: number; run: () => void; ms: number }>();
  const sockets: FakeSocket[] = [];
  const statuses: RealtimeStatus[] = [];
  const frames: string[] = [];
  const delays: number[] = [];
  let connects = 0;
  const socket = new RealtimeSocket(
    {
      open: () => {
        const s = new FakeSocket();
        sockets.push(s);
        return s;
      },
      setTimeout: (run, ms) => {
        const id = nextId++;
        timers.set(id, { at: now + ms, run, ms });
        if (ms !== 30_000) delays.push(ms);
        return id;
      },
      clearTimeout: (id) => void timers.delete(id as number),
      random,
    },
    {
      status: (s) => statuses.push(s),
      connected: () => {
        connects += 1;
      },
      frame: (data) => frames.push(data),
    },
  );
  /** Runs every timer due within `ms`, in time order. */
  const advance = (ms: number) => {
    const until = now + ms;
    for (;;) {
      const due = [...timers.entries()]
        .filter(([, t]) => t.at <= until)
        .sort((a, b) => a[1].at - b[1].at)[0];
      if (due === undefined) break;
      timers.delete(due[0]);
      now = due[1].at;
      due[1].run();
    }
    now = until;
  };
  const latest = () => sockets.at(-1) as FakeSocket;
  return {
    socket,
    sockets,
    statuses,
    frames,
    delays,
    advance,
    latest,
    timers,
    connects: () => connects,
  };
}

describe("the socket (ADR-0011 client)", () => {
  it("goes live on open and refetches after every (re)connect", () => {
    const r = rig(() => 0);
    r.socket.start();
    expect(r.socket.status).toBe("connecting");
    r.latest().open();
    expect(r.statuses).toEqual(["live"]);
    expect(r.connects()).toBe(1);
    r.latest().drop();
    expect(r.statuses).toEqual(["live", "reconnecting"]);
    r.advance(0);
    expect(r.sockets).toHaveLength(2);
    r.latest().open();
    expect(r.statuses).toEqual(["live", "reconnecting", "live"]);
    expect(r.connects()).toBe(2);
  });

  it("pings every 30 s and drops a connection whose pong never came", () => {
    const r = rig(() => 0);
    r.socket.start();
    r.latest().open();
    r.advance(29_999);
    expect(r.latest().sent).toEqual([]);
    r.advance(1);
    expect(r.latest().sent).toEqual([REALTIME_PING]);
    r.latest().message(REALTIME_PONG);
    r.advance(30_000);
    expect(r.latest().sent).toEqual([REALTIME_PING, REALTIME_PING]);
    expect(r.latest().closed).toBeNull();
    // No pong this time: the next beat closes it as dead and reconnects.
    const dead = r.latest();
    r.advance(30_000);
    expect(dead.closed?.[0]).toBe(4000);
    expect(r.socket.status).toBe("reconnecting");
    r.advance(0);
    expect(r.sockets).toHaveLength(2);
  });

  it("backs off with full jitter under a ceiling doubling from 1 s to 30 s, reset by a connect", () => {
    const r = rig(() => 0.999);
    r.socket.start();
    for (let i = 0; i < 8; i++) {
      r.latest().drop();
      r.advance(BACKOFF_CAP_MS);
    }
    expect(r.delays).toEqual([999, 1998, 3996, 7992, 15984, 29970, 29970, 29970]);
    r.latest().open();
    r.latest().drop();
    expect(r.delays.at(-1)).toBe(999);
  });

  it("keeps every wait in [0, min(30 s, 1 s × 2^n)) (fast-check)", () => {
    fc.assert(
      fc.property(fc.nat(60), fc.double({ min: 0, max: 1, noNaN: true }), (attempt, random) => {
        const delay = backoffDelay(attempt, random);
        const ceiling = Math.min(BACKOFF_CAP_MS, 1000 * 2 ** attempt);
        return Number.isInteger(delay) && delay >= 0 && delay < ceiling;
      }),
    );
  });

  it("passes event frames on; the heartbeat and non-text frames stay inside", () => {
    const r = rig();
    r.socket.start();
    r.latest().open();
    r.latest().message(REALTIME_PONG);
    r.latest().message(new ArrayBuffer(4));
    r.latest().message('{"type":"lead.upserted","id":"x"}');
    expect(r.frames).toEqual(['{"type":"lead.upserted","id":"x"}']);
  });

  it("stop() closes and cancels every timer; retryNow() skips the wait", () => {
    const r = rig(() => 0.9);
    r.socket.start();
    r.latest().drop();
    expect(r.timers.size).toBe(1);
    r.socket.retryNow();
    expect(r.sockets).toHaveLength(2);
    r.latest().open();
    r.socket.stop();
    expect(r.latest().closed?.[0]).toBe(1000);
    expect(r.timers.size).toBe(0);
    r.latest().drop();
    r.advance(60_000);
    expect(r.sockets).toHaveLength(2);
  });
});

// ── Frames and what they refetch ────────────────────────────────────────────────────────────

describe("events (thin, ADR-0011 §3)", () => {
  const id = "6f2a9385-e80f-542d-aef9-93a40c4230bd";

  it("parses known events, flags unknown ones, and ignores what isn't an event", () => {
    expect(parseFrame(JSON.stringify({ type: "lead.upserted", id }))).toEqual({
      type: "lead.upserted",
      id,
    });
    expect(parseFrame(JSON.stringify({ type: "lead.merged", id }))).toEqual({ type: "unknown" });
    expect(parseFrame(JSON.stringify({ type: "booking.created" }))).toEqual({ type: "unknown" });
    for (const junk of ["pong", "[1]", "null", '{"id":"x"}', "{", '"lead.upserted"']) {
      expect(parseFrame(junk), junk).toBeNull();
    }
  });

  it("refetches only what an event affects; a reset or an unknown type refetches everything", () => {
    const K = REALTIME_KEYS;
    expect(invalidationFor({ type: "lead.upserted", id })).toEqual({
      all: false,
      keys: [K.leadLists, ["leads", "detail", id], K.leadSearch],
    });
    for (const type of ["booking.created", "booking.updated", "booking.cancelled"] as const) {
      expect(invalidationFor({ type, id })).toEqual({
        all: false,
        // The calendar's weeks too, since 1.11a (ADR-0011 "Revision 1.11", ADR-0021 D4).
        keys: [K.leadLists, K.leadDetails, K.bookings, K.availability, K.calendar],
      });
    }
    expect(invalidationFor({ type: "catalog.changed", id })).toEqual({
      all: false,
      keys: [K.catalog],
    });
    expect(invalidationFor({ type: "document.changed", id })).toEqual({
      all: false,
      keys: [K.documents],
    });
    expect(invalidationFor({ type: "sandbox.reset", id })).toEqual({ all: true });
    expect(invalidationFor({ type: "unknown" })).toEqual({ all: true });
  });
});

describe("the tab's writes (no second toast)", () => {
  it("remembers IDs by kind for a while", () => {
    let now = 0;
    const writes = new LocalWrites(() => now, 1000);
    writes.add("board", ["a", null, undefined]);
    expect(writes.kindOf("a")).toBe("board");
    now = 999;
    expect(writes.kindOf("a")).toBe("board");
    now = 1000;
    expect(writes.kindOf("a")).toBeUndefined();
  });

  it("a pending write holds `settled()` until it closes with its IDs (once), or the wait ends", async () => {
    const writes = new LocalWrites();
    const done = writes.begin();
    expect(writes.busy).toBe(true);
    let settled = false;
    const waiting = writes.settled(5000).then(() => {
      settled = true;
    });
    await Promise.resolve();
    expect(settled).toBe(false);
    done(["b1", "l1"]);
    done(["ignored"]);
    await waiting;
    expect(writes.kindOf("b1")).toBe("tab");
    expect(writes.kindOf("ignored")).toBeUndefined();
    expect(writes.busy).toBe(false);
    writes.begin();
    const start = Date.now();
    await writes.settled(30);
    expect(Date.now() - start).toBeGreaterThanOrEqual(25);
  });
});

// ── Which changes toast ─────────────────────────────────────────────────────────────────────

const store = new MockStore({ now: () => Date.parse("2026-12-10T15:00:00Z") });
const detailOf = (id: string) => store.leadDetail(id) as LeadDetail;

describe("toasts (ADR-0019 §14)", () => {
  beforeEach(() => store.reset());
  const fresh = (id: string): LeadDetail => {
    const at = new Date(store.now()).toISOString();
    return { ...detailOf(id), createdAt: at, updatedAt: at };
  };
  const nobody = () => undefined;

  it("a booking made elsewhere: one toast naming its client (even a new one)", () => {
    const booked = detailOf(lead("nadia-brooks"));
    const booking = booked.bookings[0];
    if (!booking) throw new Error("no seed booking");
    const facts = { leads: [{ id: booked.id, detail: booked }], toasted: new Set<string>() };
    expect(planToasts({ ...facts, bookings: [booking.id], kindOf: nobody })).toEqual([
      { kind: "booking", lead: booked, booking },
    ]);
    const newcomer = { ...fresh(booked.id), bookings: booked.bookings };
    expect(
      planToasts({
        leads: [{ id: booked.id, detail: newcomer }],
        bookings: [booking.id],
        kindOf: nobody,
        toasted: new Set(),
      }).map((t) => t.kind),
    ).toEqual(["booking"]);
  });

  it("this tab's bookings and moves, stage changes elsewhere, and repeats earn none", () => {
    const booked = detailOf(lead("nadia-brooks"));
    const bookingId = booked.bookings[0]?.id ?? "";
    const leads = [{ id: booked.id, detail: booked }];
    const mine = (id: string) => (id === bookingId || id === booked.id ? "tab" : undefined);
    expect(planToasts({ bookings: [bookingId], leads, kindOf: mine, toasted: new Set() })).toEqual(
      [],
    );
    // A stage changed elsewhere: an older client, written just now.
    const moved = {
      ...detailOf(lead("anna-kowalski")),
      stage: "qualified" as const,
      updatedAt: new Date(store.now()).toISOString(),
    };
    expect(
      planToasts({
        bookings: [],
        leads: [{ id: moved.id, detail: moved }],
        kindOf: nobody,
        toasted: new Set(),
      }),
    ).toEqual([]);
    const arrival = fresh(lead("thomas-reed"));
    const one = { bookings: [], leads: [{ id: arrival.id, detail: arrival }], kindOf: nobody };
    expect(planToasts({ ...one, toasted: new Set() }).map((t) => t.kind)).toEqual(["new-client"]);
    expect(planToasts({ ...one, toasted: new Set([arrival.id]) })).toEqual([]);
    expect(planToasts({ ...one, kindOf: () => "board", toasted: new Set() })).toEqual([]);
  });

  it("counts a client as new only in its first moments", () => {
    const at = (s: number) => new Date(Date.UTC(2026, 11, 10, 15, 0, s)).toISOString();
    expect(isNewLead({ createdAt: at(0), updatedAt: at(0) })).toBe(true);
    expect(isNewLead({ createdAt: at(0), updatedAt: at(29) })).toBe(true);
    expect(isNewLead({ createdAt: at(0), updatedAt: at(31) })).toBe(false);
  });

  it("words: the toasts, the capsule and the Pipeline badge in the vertical's terms", () => {
    const booked = detailOf(lead("nadia-brooks"));
    const booking = booked.bookings[0];
    if (!booking) throw new Error("no seed booking");
    expect(remoteToastText(BRAND, { kind: "booking", lead: booked, booking })).toEqual({
      title: "Showing booked for Nadia Brooks",
      description: booking.label,
    });
    const anon = { ...fresh(lead("thomas-reed")), name: null, intent: null, source: "widget" };
    expect(remoteToastText(BRAND, { kind: "new-client", lead: anon as LeadDetail })).toEqual({
      title: `New client: ${anon.email}`,
      description: "Via the booking widget",
    });
    expect(liveStatusLabel("live")).toBe("Live");
    expect(liveStatusLabel("reconnecting")).toBe("Reconnecting…");
    expect(pipelineBadge(BRAND, undefined)).toBeUndefined();
    expect(pipelineBadge(BRAND, { items: [1, 2, 3], nextCursor: null })).toEqual({
      count: "3",
      label: "3 in New inquiry",
    });
    expect(
      pipelineBadge(BRAND, { items: Array.from({ length: 50 }, () => 0), nextCursor: "c" }),
    ).toEqual({ count: "50+", label: "50 or more in New inquiry" });
  });

  it("client search asks the server from 2 characters, and shows a client with its stage", () => {
    expect(clientSearchTerm("")).toBeUndefined();
    expect(clientSearchTerm("  m  ")).toBeUndefined();
    expect(clientSearchTerm(" ma ")).toBe("ma");
    expect(clientSearchTerm("é")).toBeUndefined();
    expect(clientSearchTerm("a".repeat(100))).toHaveLength(80);
    const card = { ...detailOf(lead("nadia-brooks")) } as unknown as LeadCard;
    expect(clientCommand(BRAND, card)).toMatchObject({
      id: `client:${card.id}`,
      label: "Nadia Brooks",
      group: "Clients",
      hint: "Showing booked",
    });
  });
});

// ── Against the real MSW socket ─────────────────────────────────────────────────────────────

const ORIGIN = "http://localhost";
const T0 = Date.parse("2026-12-10T15:00:00Z");
const mock = new MockStore({ now: () => T0 });
const server = setupServer(
  ...createHandlers(mock, { live: { demoMs: 20, dropMs: 40, downMs: 250, changeMs: 40 } }),
);
beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
afterAll(() => server.close());
beforeEach(() => {
  mock.reset();
  mock.clearScenarios();
});

async function json<T>(response: Response): Promise<T> {
  const body = (await response.json()) as { code?: string; title?: string };
  if (!response.ok) throw new ApiError(response.status, body.code ?? "", body.title ?? "");
  return body as T;
}
const api: PipelineApi = {
  listLeads: async (query) => {
    const url = new URL("/api/leads", ORIGIN);
    for (const [k, v] of Object.entries(query))
      if (v !== undefined) url.searchParams.set(k, String(v));
    return json(await fetch(url));
  },
  getLead: async (id) => json(await fetch(new URL(`/api/leads/${id}`, ORIGIN))),
  getTranscript: async (id) => json(await fetch(new URL(`/api/conversations/${id}`, ORIGIN))),
  moveLead: async (id, stage) =>
    json(
      await fetch(new URL(`/api/leads/${id}`, ORIGIN), {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ stage }),
      }),
    ),
};
const env: PipelineEnv = { api, now: () => T0 };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function boardClient() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  for (const stage of LEAD_STAGES) await client.fetchInfiniteQuery(leadListQuery(env, { stage }));
  return client;
}
const listIds = (client: QueryClient, stage: string) =>
  itemsOf(client.getQueryData<Pages>(["leads", "list", { stage }])).map((c) => c.id);

/** The workspace's realtime client without React: the real socket, processor and registry. */
async function live(client: QueryClient, writes = new LocalWrites()) {
  const marked: string[][] = [];
  const toasts: RemoteToast[] = [];
  const statuses: RealtimeStatus[] = [];
  let connects = 0;
  const processor = new RealtimeProcessor({
    client,
    env,
    locale: () => LOCALE,
    writes,
    markLive: (ids) => marked.push([...ids]),
    toast: (t) => toasts.push(t),
    setTimeout: (run, ms) => setTimeout(run, ms),
    clearTimeout: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
  });
  const socket = new RealtimeSocket(
    {
      open: () => new WebSocket("ws://localhost/api/realtime") as unknown as SocketLike,
      setTimeout: (run, ms) => setTimeout(run, ms),
      clearTimeout: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
      random: () => 0.1,
    },
    {
      status: (s) => statuses.push(s),
      connected: () => {
        connects += 1;
        processor.connected();
      },
      frame: (data) => processor.receive(data),
    },
  );
  socket.start();
  await waitFor(() => socket.status === "live");
  /** Lets in-flight frames arrive, then handles them. */
  const handled = async () => {
    await sleep(BATCH_MS + 30);
    await processor.flushNow();
  };
  const stop = () => {
    socket.stop();
    processor.stop();
  };
  return {
    socket,
    processor,
    marked,
    toasts,
    statuses,
    writes,
    handled,
    stop,
    connects: () => connects,
  };
}

async function waitFor(check: () => boolean, ms = 4000) {
  const start = Date.now();
  while (!check()) {
    if (Date.now() - start > ms) throw new Error("timed out");
    await sleep(10);
  }
}

/** A newest-first client in the first stage with an email (someone the assistant can book). */
async function firstStageClient(): Promise<LeadCard> {
  const page = LeadListResponse.parse(await api.listLeads({ stage: "new", sort: "name" }));
  const card = page.items.find((c) => c.email !== null);
  if (!card) throw new Error("no client with an email");
  return card;
}

/** Books the client's first free showing the way the public widget would (elsewhere). */
async function bookElsewhere(card: LeadCard) {
  const query = new URL("/api/availability", ORIGIN);
  query.searchParams.set("serviceKey", realEstate.services[0]?.key ?? "");
  query.searchParams.set("from", "2026-12-11");
  query.searchParams.set("to", "2026-12-16");
  const slots = (await json<{ slots: { slotToken: string }[] }>(await fetch(query))).slots;
  const slot = slots[0];
  if (!slot) throw new Error("no free slot");
  return json<{ id: string }>(
    await fetch(new URL("/api/bookings", ORIGIN), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        slotToken: slot.slotToken,
        catalogItemId: null,
        contact: { name: card.name, email: card.email, phone: null },
        idempotencyKey: crypto.randomUUID(),
      }),
    }),
  );
}

describe("the realtime client against the mock hub", () => {
  it("a booking made elsewhere: the card moves in one write, glides, and one toast names it", async () => {
    const client = await boardClient();
    const rt = await live(client);
    const card = await firstStageClient();
    const booking = await bookElsewhere(card);
    await rt.handled();
    // The lead's card and, since 1.11a, the showing itself (the calendar's tint, ADR-0021 §14).
    expect(rt.marked).toEqual([[card.id, booking.id]]);
    expect(listIds(client, "new")).not.toContain(card.id);
    expect(listIds(client, "booked")[0]).toBe(card.id);
    expect(rt.toasts.map((t) => [t.kind, t.lead.id])).toEqual([["booking", card.id]]);
    expect(rt.toasts[0]?.kind === "booking" && rt.toasts[0].booking.id).toBe(booking.id);
    rt.stop();
  });

  it("the Ctrl+J assistant's booking glides the card but never toasts a second time", async () => {
    const client = await boardClient();
    const writes = new LocalWrites();
    const rt = await live(client, writes);
    const card = await firstStageClient();
    // The booking's response comes back after its events were handled: the toast must wait.
    const conversation = new Conversation({
      fetch: async (input, init) => {
        const response = await fetch(new URL(String(input), ORIGIN), init);
        if (String(input) === "/api/bookings") await sleep(BATCH_MS + 300);
        return response;
      },
      uuid: () => crypto.randomUUID(),
      setInterval: () => 0,
      clearInterval: () => undefined,
      isOnline: () => true,
      humanCheck: async () => "test-token",
      replayLabel: "Recorded replies",
      contact: { name: "", email: "", phone: "" },
      turnLimit: LIMITS.turnsPerConversation,
      writes,
    });
    const chatToasts: ConversationEvent[] = [];
    conversation.on((e) => chatToasts.push(e));
    const settled = () => !["submitted", "streaming"].includes(conversation.getSnapshot().status);
    expect(conversation.send("Book a showing")).toBe(true);
    await waitFor(settled);
    const part = conversation
      .getSnapshot()
      .messages.at(-1)
      ?.parts.find((p) => p.type === "tool-check_availability");
    const output = CheckAvailabilityOutput.parse(part?.output);
    if (output.status !== "ok" || part === undefined || !("toolCallId" in part)) {
      throw new Error("no slots offered");
    }
    const slot = output.slots[0];
    if (!slot) throw new Error("no slot");
    conversation.pickSlot(part.toolCallId, slot);
    conversation.approve(part.toolCallId, {
      name: card.name ?? "Client",
      email: card.email ?? "",
      phone: "",
    });
    await waitFor(() => conversation.getSnapshot().flows[part.toolCallId]?.phase === "booked");
    await sleep(BATCH_MS + 60);
    await rt.processor.flushNow();
    expect(chatToasts.map((e) => e.type)).toEqual(["booked"]);
    expect(rt.toasts).toEqual([]);
    expect(rt.marked.flat()).toContain(card.id);
    expect(listIds(client, "booked")[0]).toBe(card.id);
    rt.stop();
  });

  it("the board's own move: nothing glides or toasts again", async () => {
    const client = await boardClient();
    const writes = new LocalWrites();
    const rt = await live(client, writes);
    const card = await firstStageClient();
    const observer = new MutationObserver<LeadCard, Error, MoveRequest, unknown>(
      client,
      moveLeadOptions({
        client,
        env,
        brand: BRAND,
        toast: { add: () => "1" },
        again: () => undefined,
        local: writes,
      }) as never,
    );
    await observer.mutate({ card, to: "qualified", via: "menu" });
    await rt.handled();
    expect(rt.marked).toEqual([]);
    expect(rt.toasts).toEqual([]);
    rt.stop();
  });

  it("`?live=demo`: one Demo arrival rises into the first stage and grows the badge's list", async () => {
    const client = await boardClient();
    const before = listIds(client, "new").length;
    mock.live = "demo";
    const rt = await live(client);
    await waitFor(() => [...mock.leads.values()].some((l) => l.email === DEMO_ARRIVAL.email));
    await rt.handled();
    const arrival = [...mock.leads.values()].find((l) => l.email === DEMO_ARRIVAL.email);
    expect(rt.toasts.map((t) => [t.kind, t.lead.name])).toEqual([
      ["new-client", DEMO_ARRIVAL.name],
    ]);
    expect(rt.marked).toEqual([[arrival?.id]]);
    expect(listIds(client, "new")[0]).toBe(arrival?.id);
    expect(listIds(client, "new")).toHaveLength(before + 1);
    rt.stop();
  });

  it("`?live=reconnect`: Reconnecting… while refused, then a full refetch brings in what changed", async () => {
    const client = await boardClient();
    // The board's lists are on screen (observed), so invalidation refetches them, as in the app.
    const watching = LEAD_STAGES.map((stage) =>
      new InfiniteQueryObserver(client, leadListQuery(env, { stage })).subscribe(() => undefined),
    );
    const newest = listIds(client, "new")[0];
    mock.live = "reconnect";
    const rt = await live(client);
    await waitFor(() => rt.statuses.includes("reconnecting"));
    await waitFor(() => rt.statuses.at(-1) === "live" && rt.connects() >= 2, 6000);
    await waitFor(() => listIds(client, "qualified").includes(newest ?? ""));
    expect(listIds(client, "new")).not.toContain(newest);
    expect(rt.toasts).toEqual([]);
    for (const stop of watching) stop();
    rt.stop();
  });

  it("an unknown event type refetches everything; what isn't an event changes nothing", async () => {
    const client = await boardClient();
    const rt = await live(client);
    // Connecting refetched everything already (by design); start from fresh data.
    await client.refetchQueries();
    rt.processor.receive("not json");
    rt.processor.receive('{"id":"no type"}');
    expect(
      client
        .getQueryCache()
        .getAll()
        .some((q) => q.state.isInvalidated),
    ).toBe(false);
    rt.processor.receive(JSON.stringify({ type: "lead.merged", id: lead("nadia-brooks") }));
    const queries = client.getQueryCache().getAll();
    expect(queries.length).toBeGreaterThan(0);
    expect(queries.every((q) => q.state.isInvalidated)).toBe(true);
    rt.stop();
  });

  it("while the board's move is pending, events leave the lead lists alone (no flicker)", async () => {
    const client = await boardClient();
    const rt = await live(client);
    await client.refetchQueries();
    // A pending move: its mutation never settles in this test.
    const stuck = new MutationObserver(client, {
      mutationKey: MOVE_KEY,
      mutationFn: () => new Promise(() => undefined),
    });
    void stuck.mutate(undefined as never);
    const card = await firstStageClient();
    await bookElsewhere(card);
    await rt.handled();
    expect(
      client
        .getQueryCache()
        .findAll({ queryKey: ["leads", "list"] })
        .some((q) => q.state.isInvalidated),
    ).toBe(false);
    // …yet the changed card is already written where it belongs.
    expect(listIds(client, "booked")[0]).toBe(card.id);
    refreshAll(client);
    expect(
      client
        .getQueryCache()
        .findAll({ queryKey: ["leads", "list"] })
        .some((q) => q.state.isInvalidated),
    ).toBe(false);
    rt.stop();
  });

  it("client search returns the server's top matches", async () => {
    const page = await api.listLeads({ q: "ma" });
    expect(page.items.length).toBeGreaterThan(CLIENT_SEARCH_LIMIT);
    expect(page.items.slice(0, CLIENT_SEARCH_LIMIT)).toHaveLength(5);
  });
});
