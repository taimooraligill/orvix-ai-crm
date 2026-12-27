import type { Booking, LeadDetail } from "@orvix-ai-crm/contracts";
import type { QueryClient } from "@tanstack/react-query";
import type { PipelineEnv } from "../pipeline/api";
import { cardOfDetail } from "../pipeline/cache";
import { leadDetailQuery, MOVE_KEY, writeCard } from "../pipeline/queries";
import { invalidationFor, parseFrame, REALTIME_KEYS, type RealtimeFrame } from "./events";
import type { LocalWrites, WriteKind } from "./local-writes";

/**
 * What the workspace does with realtime events (ADR-0019 §14, ADR-0011 "Client (1.9b)"),
 * framework-free so node tests run it against the real MSW handlers.
 *
 * Events arrive in short batches (a booking sends `booking.created` and `lead.upserted` together).
 * For each lead changed by anyone but the board itself, the lead is fetched once and written into
 * every cached list at once (the pure 1.9a cache rewrite), so its card moves in a single render and
 * can glide; then only the affected queries refetch. While one of the board's own moves is pending,
 * lead queries are left alone: the move refetches them when it settles, and refetching earlier
 * would undo its optimistic change. Toasts wait until this tab's pending writes have settled, so a
 * change this tab made (its moves, its assistant's bookings) never toasts twice.
 */

export type RemoteToast =
  | { kind: "booking"; lead: LeadDetail; booking: Booking }
  | { kind: "new-client"; lead: LeadDetail };

export interface BatchFacts {
  /** `booking.created` IDs in the batch. */
  bookings: readonly string[];
  /** `lead.upserted` leads in the batch (not the board's own moves), with what the server said. */
  leads: readonly { id: string; detail: LeadDetail | null }[];
  kindOf: (id: string) => WriteKind | undefined;
  /** Leads already announced as new. */
  toasted: ReadonlySet<string>;
}

/** A lead counts as new while its first write is this recent (its later edits come quickly). */
export const NEW_LEAD_WINDOW_MS = 30_000;

export function isNewLead(detail: Pick<LeadDetail, "createdAt" | "updatedAt">): boolean {
  const age = Date.parse(detail.updatedAt) - Date.parse(detail.createdAt);
  return age >= 0 && age < NEW_LEAD_WINDOW_MS;
}

/**
 * The toasts a batch earns: one per booking made elsewhere (naming its client, who may also be
 * new), then one per new client made elsewhere. Stage changes and this tab's own writes earn none.
 */
export function planToasts(facts: BatchFacts): RemoteToast[] {
  const toasts: RemoteToast[] = [];
  const covered = new Set<string>();
  for (const bookingId of facts.bookings) {
    if (facts.kindOf(bookingId) !== undefined) continue;
    for (const { id, detail } of facts.leads) {
      const booking = detail?.bookings.find((b) => b.id === bookingId);
      if (detail === null || booking === undefined || covered.has(id)) continue;
      if (facts.kindOf(id) === undefined) toasts.push({ kind: "booking", lead: detail, booking });
      covered.add(id);
    }
  }
  for (const { id, detail } of facts.leads) {
    if (detail === null || covered.has(id) || facts.toasted.has(id)) continue;
    if (facts.kindOf(id) === undefined && isNewLead(detail)) {
      toasts.push({ kind: "new-client", lead: detail });
      covered.add(id);
    }
  }
  return toasts;
}

export interface ProcessorDeps {
  client: QueryClient;
  env: PipelineEnv;
  /** The brand's locale (list order by name). */
  locale: () => string;
  writes: LocalWrites;
  /** Leads changed by someone other than the board: they glide and their tint fades. */
  markLive: (ids: readonly string[]) => void;
  toast: (toast: RemoteToast) => void;
  setTimeout: (run: () => void, ms: number) => unknown;
  clearTimeout: (handle: unknown) => void;
}

/** Events closer together than this are handled together. */
export const BATCH_MS = 120;
/** The longest a toast waits for this tab's pending writes. */
export const SETTLE_MAX_MS = 8_000;

const isLeadKey = (key: readonly unknown[]) => key[0] === "leads";

/** Refetch everything shown (a (re)connect, a sandbox reset, an unknown event type). */
export function refreshAll(client: QueryClient): void {
  const moving = client.isMutating({ mutationKey: MOVE_KEY }) > 0;
  void client.invalidateQueries({ predicate: (query) => !(moving && isLeadKey(query.queryKey)) });
}

export class RealtimeProcessor {
  private queue: RealtimeFrame[] = [];
  private timer: unknown = null;
  private stopped = false;
  private chain: Promise<void> = Promise.resolve();
  private readonly toasted = new Set<string>();

  constructor(private readonly deps: ProcessorDeps) {}

  /** After every (re)connect: the hub keeps no event log, so refetch everything. */
  connected(): void {
    refreshAll(this.deps.client);
  }

  /** One text frame from the socket. */
  receive(data: string): void {
    if (this.stopped) return;
    const frame = parseFrame(data);
    if (frame === null) return;
    if (invalidationFor(frame).all) {
      refreshAll(this.deps.client);
      return;
    }
    this.queue.push(frame);
    if (this.timer === null) {
      this.timer = this.deps.setTimeout(() => void this.flushNow(), BATCH_MS);
    }
  }

  /** Handles the queued events now; resolves when they (and earlier batches) are done. */
  flushNow(): Promise<void> {
    if (this.timer !== null) this.deps.clearTimeout(this.timer);
    this.timer = null;
    const batch = this.queue;
    this.queue = [];
    if (batch.length > 0) {
      this.chain = this.chain.then(() => this.flush(batch)).catch(() => undefined);
    }
    return this.chain;
  }

  stop(): void {
    this.stopped = true;
    if (this.timer !== null) this.deps.clearTimeout(this.timer);
    this.timer = null;
    this.queue = [];
  }

  private async fetchLead(id: string): Promise<LeadDetail | null> {
    try {
      return await this.deps.client.fetchQuery({
        ...leadDetailQuery(this.deps.env, id),
        staleTime: 0,
        retry: false,
      });
    } catch {
      return null;
    }
  }

  private async flush(batch: readonly RealtimeFrame[]): Promise<void> {
    const { client, env, writes } = this.deps;
    const ofType = (type: string) => [
      ...new Set(
        batch.flatMap((frame) => (frame.type === type && "id" in frame ? [frame.id] : [])),
      ),
    ];
    const bookingIds = ofType("booking.created");
    // The board's own moves are already on screen, and their mutation refetches when it settles.
    const changed = ofType("lead.upserted").filter((id) => writes.kindOf(id) !== "board");
    // Showings booked, moved or cancelled by anyone but this tab (1.11a): the calendar's tint.
    const showings = [
      ...bookingIds,
      ...ofType("booking.updated"),
      ...ofType("booking.cancelled"),
    ].filter((id) => writes.kindOf(id) === undefined);
    if (changed.length > 0 || showings.length > 0) this.deps.markLive([...changed, ...showings]);

    const leads = await Promise.all(
      changed.map(async (id) => ({ id, detail: await this.fetchLead(id) })),
    );
    if (this.stopped) return;
    const moving = client.isMutating({ mutationKey: MOVE_KEY }) > 0;
    for (const { detail } of leads) {
      if (detail !== null) writeCard(client, cardOfDetail(detail, env.now()), this.deps.locale());
    }

    // Only what the batch affects; a detail fetched just now is already fresh.
    const keys = new Map<string, readonly unknown[]>();
    for (const frame of batch) {
      if (frame.type === "lead.upserted" && writes.kindOf(frame.id) === "board") continue;
      const plan = invalidationFor(frame);
      if (plan.all) continue;
      for (const key of plan.keys) keys.set(JSON.stringify(key), key);
    }
    for (const { id, detail } of leads) {
      if (detail !== null) keys.delete(JSON.stringify([...REALTIME_KEYS.leadDetails, id]));
    }
    for (const key of keys.values()) {
      if (moving && isLeadKey(key)) continue;
      void client.invalidateQueries({ queryKey: key });
    }

    await writes.settled(SETTLE_MAX_MS, this.deps);
    if (this.stopped) return;
    const toasts = planToasts({
      bookings: bookingIds,
      leads,
      kindOf: (id) => writes.kindOf(id),
      toasted: this.toasted,
    });
    for (const toast of toasts) {
      this.toasted.add(toast.lead.id);
      this.deps.toast(toast);
    }
  }
}
