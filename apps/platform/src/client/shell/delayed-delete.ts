import { useSyncExternalStore } from "react";

/**
 * The delayed delete with Undo (ADR-0020 D7; owner note 6), shared by the catalog (1.10a) and the
 * knowledge base (1.10b). Pure apart from the toasts it is handed, so node tests drive it.
 *
 * - `start`: the row is hidden at once (every query filters hidden IDs out through `select`, so it
 *   stays out after any refetch), and a toast offers Undo for 10 s (Base UI pauses it while hovered
 *   or focused). The request is sent once the toast has gone (timed out or dismissed), when another
 *   delete starts (one pending delete at a time, so Undo always means the latest), or on
 *   `pagehide` with `keepalive`.
 * - Undo cancels the send and shows the row again.
 * - Sent: the lists refetch first, then the ID is released, so the row never flashes back.
 * - Failed: the row comes back and an error toast offers Retry, which starts the same delete again.
 *   `NOT_FOUND` isn't a failure: the row is already gone, so the delete counts as done.
 * - `sendNow` (1.10b, ADR-0020 A9): a create that needs the slot a pending delete frees sends the
 *   waiting ones it selects at once (closing their toasts) and waits for every selected one in
 *   flight, learning how many failed.
 */

export const UNDO_DELETE_MS = 10_000;

export interface DeleteToasts {
  add: (options: {
    title: string;
    description?: string;
    type?: string;
    timeout?: number;
    actionProps?: { children: string; onClick: () => void };
    /** After the toast has animated out (Base UI `onRemove`). */
    onRemove?: () => void;
  }) => string;
  close: (id?: string) => void;
}

export interface DeleteRequest {
  id: string;
  /** "Deleted Maple Street Farmhouse". */
  deleted: string;
  /** "Couldn't delete Maple Street Farmhouse". */
  failed: string;
  send: (options: { keepalive: boolean }) => Promise<unknown>;
  /** Refetch whatever lists show the row (awaited before the ID is released). */
  settle: () => Promise<unknown>;
  onUndo?: () => void;
  /** Every time the row is hidden: the first delete, and each Retry (1.11b, ADR-0021 B9). */
  onStart?: () => void;
  /** The failure toast's description ("It's back in the list. Try again in a moment."). */
  failedDescription?: string;
  /**
   * A failure this write words differently (1.11a, ADR-0021 D5: a cancel answered `STALE_VERSION`
   * offers "Open showing", not Retry, which would only fail again). `undefined` keeps the default.
   */
  failure?: (error: unknown) => FailureToast | undefined;
}

export interface FailureToast {
  title: string;
  description: string;
  action?: { label: string; run: () => void };
}

interface Entry {
  request: DeleteRequest;
  toasts: DeleteToasts;
  toastId: string;
  state: "waiting" | "sending";
  /** While sending: resolves `true` when done (or `NOT_FOUND`), `false` when it failed. */
  run?: Promise<boolean>;
}

export class DelayedDeletes {
  private readonly entries = new Map<string, Entry>();
  private readonly hidden = new Set<string>();
  private readonly listeners = new Set<() => void>();
  private version = 0;

  /** Changes whenever the hidden set does (a `useSyncExternalStore` snapshot). */
  get snapshot(): number {
    return this.version;
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  isHidden(id: string): boolean {
    return this.hidden.has(id);
  }

  /** Rows without the ones being deleted. */
  without<T extends { id: string }>(rows: readonly T[]): T[] {
    return this.hidden.size === 0 ? [...rows] : rows.filter((row) => !this.hidden.has(row.id));
  }

  private changed(): void {
    this.version += 1;
    for (const listener of [...this.listeners]) listener();
  }

  private hide(id: string): void {
    this.hidden.add(id);
    this.changed();
  }

  private show(id: string): void {
    if (this.hidden.delete(id)) this.changed();
  }

  start(request: DeleteRequest, toasts: DeleteToasts): void {
    // One pending delete at a time: an earlier one is sent now.
    for (const [id, entry] of this.entries) {
      if (entry.state === "waiting" && id !== request.id) {
        void this.flush(id);
        entry.toasts.close(entry.toastId);
      }
    }
    this.hide(request.id);
    request.onStart?.();
    const entry: Entry = { request, toasts, toastId: "", state: "waiting" };
    this.entries.set(request.id, entry);
    entry.toastId = toasts.add({
      title: request.deleted,
      type: "success",
      timeout: UNDO_DELETE_MS,
      actionProps: { children: "Undo", onClick: () => this.undo(request.id) },
      // Sent once the toast has gone: a failure's toast then enters an empty stack (no layout
      // shift), and Undo, which closes the toast first, has already dropped the entry.
      onRemove: () => void this.flush(request.id),
    });
  }

  undo(id: string): void {
    const entry = this.entries.get(id);
    if (entry?.state !== "waiting") return;
    this.entries.delete(id);
    this.show(id);
    entry.toasts.close(entry.toastId);
    entry.request.onUndo?.();
  }

  async flush(id: string, { keepalive = false }: { keepalive?: boolean } = {}): Promise<void> {
    const entry = this.entries.get(id);
    if (entry?.state !== "waiting") return;
    entry.state = "sending";
    entry.run = this.send(id, entry, keepalive);
    await entry.run;
  }

  private async send(id: string, entry: Entry, keepalive: boolean): Promise<boolean> {
    const { request, toasts } = entry;
    try {
      await request.send({ keepalive }).catch((error: unknown) => {
        // Already gone (deleted elsewhere, or a sandbox reset): the delete is done, not failed.
        if ((error as { code?: unknown } | null)?.code !== "NOT_FOUND") throw error;
      });
      await request.settle().catch(() => undefined);
      this.entries.delete(id);
      this.show(id);
      return true;
    } catch (error) {
      this.entries.delete(id);
      this.show(id);
      await request.settle().catch(() => undefined);
      const custom = request.failure?.(error);
      toasts.add(
        custom
          ? {
              title: custom.title,
              description: custom.description,
              type: "error",
              timeout: UNDO_DELETE_MS,
              ...(custom.action
                ? { actionProps: { children: custom.action.label, onClick: custom.action.run } }
                : {}),
            }
          : {
              title: request.failed,
              description:
                request.failedDescription ?? "It's back in the list. Try again in a moment.",
              type: "error",
              timeout: UNDO_DELETE_MS,
              actionProps: { children: "Retry", onClick: () => this.start(request, toasts) },
            },
      );
      return false;
    }
  }

  /**
   * Sends the waiting deletes `select` picks now (closing their toasts) and waits for every picked
   * delete in flight (ADR-0020 A9). Resolves with how many of them failed (`NOT_FOUND` is done).
   */
  async sendNow(select: (id: string) => boolean): Promise<{ failed: number }> {
    const runs: Promise<boolean>[] = [];
    for (const [id, entry] of [...this.entries]) {
      if (!select(id)) continue;
      if (entry.state === "waiting") {
        void this.flush(id);
        entry.toasts.close(entry.toastId);
      }
      if (entry.run) runs.push(entry.run);
    }
    const results = await Promise.all(runs);
    return { failed: results.filter((done) => !done).length };
  }

  /** `pagehide`: send every waiting delete now, surviving the page. */
  flushAll(): void {
    for (const [id, entry] of this.entries) {
      if (entry.state === "waiting") void this.flush(id, { keepalive: true });
    }
  }

  /** Whether a delete is waiting or in flight (tests, the gate checker). */
  get pending(): number {
    return this.entries.size;
  }
}

/** The workspace's one registry. */
export const delayedDeletes = new DelayedDeletes();

if (typeof window !== "undefined") {
  window.addEventListener("pagehide", () => delayedDeletes.flushAll());
}

/** Re-renders when rows are hidden or shown; returns the registry. */
export function useDelayedDeletes(): DelayedDeletes {
  useSyncExternalStore(
    delayedDeletes.subscribe,
    () => delayedDeletes.snapshot,
    () => 0,
  );
  return delayedDeletes;
}
