import seeds from "virtual:orvix-seed";
import { type MaterializedSeed, materializeSeed, type VerticalConfig } from "@orvix-ai-crm/config";
import type {
  AvailabilityException,
  Booking,
  CatalogItem,
  DocumentDetail,
  EndpointId,
  ErrorCode,
  LeadDetail,
  RealtimeEvent,
  Resource,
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
  }
}
