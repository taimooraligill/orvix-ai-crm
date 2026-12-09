/**
 * The tab's own writes (ADR-0019 §14): a short-lived registry, so a realtime event caused by this
 * tab never raises a second toast. With MSW (and often with the real hub) the event arrives before
 * the write's response, so a write that can't name its IDs up front (an assistant booking) opens a
 * pending entry first; the realtime client waits for pending writes to settle (`settled()`) before
 * it decides on a toast.
 *
 * - `board`: a move the pipeline made itself (already shown optimistically, with its own toast);
 *   its event changes nothing on screen.
 * - `tab`: anything else this tab wrote (the Ctrl+J assistant's bookings, which toast since 1.8b);
 *   its card still glides like a remote change, but no second toast appears.
 */

export type WriteKind = "board" | "tab";

type Id = string | null | undefined;

export const LOCAL_WRITE_TTL_MS = 15_000;

export class LocalWrites {
  private readonly ids = new Map<string, { kind: WriteKind; until: number }>();
  private pending = 0;
  private readonly waiters = new Set<() => void>();

  constructor(
    private readonly now: () => number = Date.now,
    private readonly ttlMs: number = LOCAL_WRITE_TTL_MS,
  ) {}

  /** IDs this tab just wrote (a lead it moved, a booking and its lead). */
  add(kind: WriteKind, ids: readonly Id[]): void {
    const now = this.now();
    for (const [id, entry] of this.ids) if (entry.until <= now) this.ids.delete(id);
    for (const id of ids) if (id) this.ids.set(id, { kind, until: now + this.ttlMs });
  }

  /** A write whose IDs come later: call the returned function with them (once; `[]` on failure). */
  begin(kind: WriteKind = "tab"): (ids?: readonly Id[]) => void {
    this.pending += 1;
    let open = true;
    return (ids = []) => {
      if (!open) return;
      open = false;
      this.add(kind, ids);
      this.pending -= 1;
      if (this.pending === 0) {
        for (const resolve of [...this.waiters]) resolve();
        this.waiters.clear();
      }
    };
  }

  /** How this tab wrote `id` within the last few seconds, if it did. */
  kindOf(id: string): WriteKind | undefined {
    const entry = this.ids.get(id);
    if (entry === undefined) return undefined;
    if (entry.until <= this.now()) {
      this.ids.delete(id);
      return undefined;
    }
    return entry.kind;
  }

  get busy(): boolean {
    return this.pending > 0;
  }

  /** Resolves once no write is pending, or after `maxMs` (a stuck request mustn't block toasts). */
  settled(
    maxMs: number,
    timers: { setTimeout: (run: () => void, ms: number) => unknown } = globalThis,
  ): Promise<void> {
    if (this.pending === 0) return Promise.resolve();
    return new Promise((resolve) => {
      const done = () => {
        this.waiters.delete(done);
        resolve();
      };
      this.waiters.add(done);
      timers.setTimeout(done, maxMs);
    });
  }
}

/** The browser's registry, shared by the pipeline's moves, the assistant and the realtime client. */
export const localWrites = new LocalWrites();
