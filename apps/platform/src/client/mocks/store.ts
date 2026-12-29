import seeds from "virtual:orvix-seed";
import { type MaterializedSeed, materializeSeed, type VerticalConfig } from "@orvix-ai-crm/config";
import type {
  AvailabilityException,
  BookAppointmentInput,
  Booking,
  CatalogItem,
  DocumentDetail,
  EndpointId,
  ErrorCode,
  LeadDetail,
  RealtimeEvent,
  Resource,
  SlotOffer,
  Transcript,
} from "@orvix-ai-crm/contracts";
import realEstate from "@orvix-ai-crm/vertical-real-estate";
import type { InsightsScenario } from "./insights";

/**
 * The in-memory API behind the MSW mocks (ADR-0015): the vertical's seed fixtures resolved at
 * "now", plus every change made in this session. Dev, preview and tests only; the real API
 * arrives in Phase 2. Rows read from the seed are `inherited`; rows a guest creates or edits are
 * `own`, as in a sandbox (PLAN C2.3).
 */

const VERTICALS: Record<string, VerticalConfig> = { [realEstate.key]: realEstate };

/** The layout `plugins/vertical-seed.ts` reads; a vertical with custom seed paths needs both updated. */
const STANDARD_SEED = {
  docsDir: "seed/docs",
  catalogFile: "seed/catalog.json",
  leadsFile: "seed/leads.json",
  bookingsFile: "seed/bookings.json",
};

export interface MockStoreOptions {
  vertical?: string;
  /** The clock (tests pass fixed instants; the browser uses `Date.now`). */
  now?: () => number;
  /** A seed prepared earlier for the same instant (`prepareSeed`): the state pages share one. */
  seed?: MaterializedSeed;
}

export type LeadRow = Omit<LeadDetail, "bookings">;

/**
 * `?chat=<scenario>` (dev and preview builds, 1.8b): one-off situations for the review and the
 * gate checker. `slow` streams slowly (to press Stop); `error` fails an answer mid-stream with a
 * `data-notice`; `drop` cuts the stream; `offline` fails the first send at the network;
 * `rate-limited` refuses the second message; `turnstile` asks for the human check first;
 * `turn-limit` starts conversations two turns from the limit; `slot-taken` lets someone else take
 * the first time booked; `replay-budget` answers as the daily-budget Replay.
 */
export const CHAT_SCENARIOS = [
  "slow",
  "error",
  "drop",
  "offline",
  "rate-limited",
  "turnstile",
  "turn-limit",
  "slot-taken",
  "replay-budget",
] as const;
export type ChatScenario = (typeof CHAT_SCENARIOS)[number];

/**
 * `?live=<scenario>` (dev and preview builds, 1.9b; ADR-0019 D8): with MSW every change happens in
 * this tab, so these stand in for someone else. `demo` adds one incoming client, labelled Demo, a
 * few seconds after the realtime socket connects. `reconnect` drops the socket a few seconds after
 * it connects and refuses it for a while; meanwhile another client moves a stage, which the full
 * refetch after the reconnect brings in. `calendar` (1.11a, ADR-0021 U5) books a showing, then moves
 * another and cancels a third, a few seconds apart (`calendar-live.ts`). `availability` (1.11b,
 * ADR-0021 B6) changes hours and exceptions in five steps, ending with a showing before the grid's
 * first hour.
 */
export const LIVE_SCENARIOS = ["demo", "reconnect", "calendar", "availability"] as const;
export type LiveScenario = (typeof LIVE_SCENARIOS)[number];

/**
 * `?docs=<scenario>` (dev and preview builds, 1.10b; ADR-0020 A12, ADR-0015 "Revision 1.10"):
 * `indexing` keeps a created or saved document "Indexing…" (`pending`, no chunks) for
 * `INDEXING_MS`, then makes it `ready` and sends `document.changed`, so the change is seen live.
 * `elsewhere` stands in for another tab: `ELSEWHERE_MS` after a document is first opened, it saves
 * a change to that document's text and sends `document.changed` (once per session), so the
 * editor's "This document changed since you opened it" can be checked live.
 */
export const DOCS_SCENARIOS = ["indexing", "elsewhere"] as const;
export type DocsScenario = (typeof DOCS_SCENARIOS)[number];
export const INDEXING_MS = 3_000;
export const ELSEWHERE_MS = 4_000;

/** The `?live=demo` arrival: a synthetic person on reserved example domains (RFC 2606). */
export const DEMO_ARRIVAL = {
  name: "Avery Lindqvist",
  email: "avery.lindqvist@example.com",
} as const;

/** What the scripted agent remembers about a conversation (the real one reads its history). */
export interface ChatMemory {
  /** Listings shown, newest first: citation handle → catalog item ID. */
  listings: { handle: string; id: string }[];
  /** The last times offered. */
  slots: SlotOffer[];
  /** Approvals waiting for the visitor (approval ID → the tool call). */
  approvals: Map<string, { toolCallId: string; input: BookAppointmentInput }>;
  /** The last answer offered a call (`agent.escalationMessage`), so a plain "yes" asks for one. */
  callOffered: boolean;
  /** The next citation handle number (handles are unique per conversation, ADR-0014 U5). */
  handles: number;
}

/** Freezes a value all the way down: a route that changed a row in place would throw. */
function freeze<T>(value: T): T {
  if (typeof value === "object" && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const inner of Object.values(value)) freeze(inner);
  }
  return value;
}

/** The vertical's seed at an instant (most of what a new store costs). */
export function prepareSeed(config: VerticalConfig, now: number): MaterializedSeed {
  const source = seeds[config.key];
  if (source === undefined) throw new Error(`No seed files bundled for ${config.key}`);
  const result = materializeSeed(config, source, now);
  if (!result.ok) {
    throw new Error(`Seed fixtures for ${config.key} are invalid:\n${result.errors.join("\n")}`);
  }
  return freeze(result.seed);
}

export class MockStore {
  readonly config: VerticalConfig;
  readonly now: () => number;
  seed!: MaterializedSeed;
  catalog = new Map<string, CatalogItem>();
  leads = new Map<string, LeadRow>();
  bookings = new Map<string, Booking>();
  resources = new Map<string, Resource>();
  exceptions = new Map<string, AvailabilityException>();
  documents = new Map<string, DocumentDetail>();
  conversations = new Map<string, Transcript>();
  /** Client idempotency keys for `POST /api/bookings` (D1). */
  idempotency = new Map<string, { body: string; bookingId: string }>();
  /** The guest's sandbox, created on the first write (C2.3). */
  sandbox: { id: string; expiresAt: string } | null = null;
  /** Slot tokens someone else took (`?chat=slot-taken`): never free again. */
  taken = new Set<string>();
  /** The scripted agent's memory per conversation ID. */
  chatMemory = new Map<string, ChatMemory>();
  /** The active `?chat=` scenario, and the one-off steps it has used. */
  scenario: ChatScenario | null = null;
  /** The active `?live=` scenario (1.9b), and whether a connection has started it. */
  live: LiveScenario | null = null;
  /** The active `?docs=` scenario (1.10b), and whether `elsewhere` has started. */
  docs: DocsScenario | null = null;
  /** The active `?insights=` scenario (1.12). */
  insights: InsightsScenario | null = null;
  docsStarted = false;
  liveStarted = false;
  /** Realtime connections are refused until this wall-clock instant (`?live=reconnect`). */
  realtimeDownUntil = 0;
  private readonly scenarioUsed = new Set<string>();
  private readonly listeners = new Set<(event: RealtimeEvent) => void>();
  private readonly forced = new Map<EndpointId, ErrorCode>();

  constructor(options: MockStoreOptions = {}) {
    const key = options.vertical ?? realEstate.key;
    const config = VERTICALS[key];
    if (config === undefined) throw new Error(`No mock vertical "${key}"`);
    const layout = config.seed;
    if (
      layout.docsDir !== STANDARD_SEED.docsDir ||
      layout.catalogFile !== STANDARD_SEED.catalogFile ||
      layout.leadsFile !== STANDARD_SEED.leadsFile ||
      layout.bookingsFile !== STANDARD_SEED.bookingsFile
    ) {
      throw new Error(`${key}: custom seed paths need plugins/vertical-seed.ts updated`);
    }
    this.config = config;
    this.now = options.now ?? Date.now;
    this.load(options.seed ?? prepareSeed(config, this.now()));
  }

  /** Back to the seed tenant at the current time (`POST /api/sandbox/reset`). */
  reset(): void {
    this.load(prepareSeed(this.config, this.now()));
  }

  private load(seed: MaterializedSeed): void {
    this.seed = seed;
    this.catalog = new Map(seed.catalog.map((row) => [row.id, row]));
    this.leads = new Map(seed.leads.map(({ bookings: _, ...row }) => [row.id, row]));
    this.bookings = new Map(seed.bookings.map((row) => [row.id, row]));
    this.resources = new Map(seed.resources.map((row) => [row.id, row]));
    this.exceptions = new Map(seed.exceptions.map((row) => [row.id, row]));
    this.documents = new Map(seed.documents.map((row) => [row.id, row]));
    this.conversations = new Map(seed.conversations.map((row) => [row.id, row]));
    this.idempotency.clear();
    this.sandbox = null;
    this.taken.clear();
    this.chatMemory.clear();
  }

  iso(ms: number = this.now()): string {
    return new Date(ms).toISOString();
  }

  /** The first write creates the guest's sandbox (C2.3). */
  touch(): void {
    if (this.sandbox === null) {
      this.sandbox = {
        id: crypto.randomUUID(),
        expiresAt: this.iso(this.now() + 24 * 3_600_000),
      };
    }
  }

  leadDetail(id: string): LeadDetail | undefined {
    const row = this.leads.get(id);
    if (row === undefined) return undefined;
    const bookings = [...this.bookings.values()]
      .filter((booking) => booking.lead?.id === id)
      .sort((a, b) => a.start.localeCompare(b.start))
      .slice(-20);
    return { ...row, bookings };
  }

  // ── Realtime (ADR-0011): thin events to every connected mock socket ──

  subscribe(listener: (event: RealtimeEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  emit(type: RealtimeEvent["type"], id: string): void {
    for (const listener of this.listeners) listener({ type, id });
  }

  /**
   * `?live=demo`: an incoming client, as the public widget would create one (first stage, high
   * urgency, asking about a listing), then `lead.upserted`.
   */
  addDemoLead(): LeadRow {
    this.touch();
    const item = [...this.catalog.values()].find((row) => row.active);
    const now = this.iso();
    const lead: LeadRow = {
      id: crypto.randomUUID(),
      name: DEMO_ARRIVAL.name,
      email: DEMO_ARRIVAL.email,
      phone: null,
      stage: "new",
      urgency: "high",
      intent: item ? `Asked about ${item.title}`.slice(0, 200) : null,
      score: null,
      budgetMinCents: null,
      budgetMaxCents: null,
      budgetInterval: null,
      currency: this.config.currency,
      source: "widget",
      createdAt: now,
      updatedAt: now,
      qualification: Object.fromEntries(this.config.qualification.fields.map((f) => [f.key, null])),
      conversationId: null,
    };
    this.leads.set(lead.id, lead);
    this.emit("lead.upserted", lead.id);
    return lead;
  }

  /**
   * `?live=reconnect`: a change made elsewhere while this tab is disconnected (the newest client
   * in the first stage is qualified). Its event reaches no one; the reconnect's refetch shows it.
   */
  changeElsewhere(): LeadRow | undefined {
    const lead = [...this.leads.values()]
      .filter((row) => row.stage === "new")
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
    if (lead === undefined) return undefined;
    this.touch();
    const updated: LeadRow = { ...lead, stage: "qualified", updatedAt: this.iso() };
    this.leads.set(updated.id, updated);
    this.emit("lead.upserted", updated.id);
    return updated;
  }

  // ── Preview scenarios: force a declared error for one endpoint (1.8 widget states) ──

  force(endpoint: EndpointId, code: ErrorCode | null): void {
    if (code === null) this.forced.delete(endpoint);
    else this.forced.set(endpoint, code);
  }

  forcedError(endpoint: EndpointId): ErrorCode | undefined {
    return this.forced.get(endpoint);
  }

  clearScenarios(): void {
    this.forced.clear();
    this.scenario = null;
    this.scenarioUsed.clear();
    this.live = null;
    this.docs = null;
    this.insights = null;
    this.docsStarted = false;
    this.liveStarted = false;
    this.realtimeDownUntil = 0;
  }

  /** True once per session while `scenario` (or `step` of it) is active: a one-off failure. */
  scenarioOnce(name: ChatScenario, step: string = name): boolean {
    if (this.scenario !== name || this.scenarioUsed.has(step)) return false;
    this.scenarioUsed.add(step);
    return true;
  }

  memory(conversationId: string): ChatMemory {
    let memory = this.chatMemory.get(conversationId);
    if (memory === undefined) {
      memory = { listings: [], slots: [], approvals: new Map(), callOffered: false, handles: 0 };
      this.chatMemory.set(conversationId, memory);
    }
    return memory;
  }
}
