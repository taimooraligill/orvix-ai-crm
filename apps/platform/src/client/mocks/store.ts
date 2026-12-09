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

/** What the scripted agent remembers about a conversation (the real one reads its history). */
export interface ChatMemory {
  /** Listings shown, newest first: citation handle → catalog item ID. */
  listings: { handle: string; id: string }[];
  /** The last times offered. */
  slots: SlotOffer[];
  /** Approvals waiting for the visitor (approval ID → the tool call). */
  approvals: Map<string, { toolCallId: string; input: BookAppointmentInput }>;
  /** The next citation handle number (handles are unique per conversation, ADR-0014 U5). */
  handles: number;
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
    this.reset();
  }

  /** Back to the seed tenant at the current time (`POST /api/sandbox/reset`). */
  reset(): void {
    const source = seeds[this.config.key];
    if (source === undefined) throw new Error(`No seed files bundled for ${this.config.key}`);
    const result = materializeSeed(this.config, source, this.now());
    if (!result.ok) {
      throw new Error(
        `Seed fixtures for ${this.config.key} are invalid:\n${result.errors.join("\n")}`,
      );
    }
    const seed = result.seed;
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
      memory = { listings: [], slots: [], approvals: new Map(), handles: 0 };
      this.chatMemory.set(conversationId, memory);
    }
    return memory;
  }
}
