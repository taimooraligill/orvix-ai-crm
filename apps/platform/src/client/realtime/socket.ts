import {
  REALTIME_PING,
  REALTIME_PING_INTERVAL_MS,
  REALTIME_PONG,
} from "@orvix-ai-crm/contracts/values";

/**
 * The workspace's realtime connection (ADR-0011 "Client (1.9b)", ADR-0019 §14): one WebSocket to
 * `/api/realtime` per workspace. Framework-free, with the socket, timers and randomness injected,
 * so node tests drive every path.
 *
 * - **Heartbeat:** `ping` every 30 s; a `pong` that hasn't come back by the next beat means a dead
 *   connection (the edge kept a silent socket open for 6.5 minutes in 0.10), so it is dropped.
 * - **Reconnects:** full-jitter backoff, a random wait in `[0, min(30 s, 1 s × 2^attempt))`, so
 *   many tabs never retry in step; the attempt count resets once a socket opens.
 * - **Every (re)connect** calls `connected()`: the hub keeps no event log, so the host refetches
 *   everything it shows (ADR-0011 §3).
 */

export type RealtimeStatus = "connecting" | "live" | "reconnecting";

/** The parts of a browser `WebSocket` this client uses. */
export interface SocketLike {
  send(data: string): void;
  close(code?: number, reason?: string): void;
  onopen: ((event: Event) => void) | null;
  onmessage: ((event: MessageEvent) => void) | null;
  onclose: ((event: CloseEvent) => void) | null;
  onerror: ((event: Event) => void) | null;
}

export interface RealtimeSocketDeps {
  open: () => SocketLike;
  setTimeout: (run: () => void, ms: number) => unknown;
  clearTimeout: (handle: unknown) => void;
  /** `Math.random` in the browser; tests pass their own. */
  random: () => number;
}

export interface RealtimeSocketHandlers {
  status: (status: RealtimeStatus) => void;
  /** After every open, the first one included: refetch everything shown. */
  connected: () => void;
  /** A text frame other than the heartbeat (an event, or something this client doesn't know). */
  frame: (data: string) => void;
}

export const BACKOFF_BASE_MS = 1_000;
export const BACKOFF_CAP_MS = 30_000;

/** The wait before reconnect attempt `attempt` (0-based): full jitter under a doubling ceiling. */
export function backoffDelay(attempt: number, random: number): number {
  const ceiling = Math.min(BACKOFF_CAP_MS, BACKOFF_BASE_MS * 2 ** Math.min(attempt, 15));
  return Math.floor(Math.min(Math.max(random, 0), 0.999_999) * ceiling);
}

export class RealtimeSocket {
  private socket: SocketLike | null = null;
  private timer: unknown = null;
  private attempt = 0;
  private awaitingPong = false;
  private running = false;
  private current: RealtimeStatus = "connecting";

  constructor(
    private readonly deps: RealtimeSocketDeps,
    private readonly handlers: RealtimeSocketHandlers,
  ) {}

  get status(): RealtimeStatus {
    return this.current;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.connect();
  }

  /** Closes the socket and cancels every timer (the workspace unmounted). */
  stop(): void {
    this.running = false;
    this.clearTimer();
    const socket = this.socket;
    this.socket = null;
    if (socket) {
      detach(socket);
      safeClose(socket, 1000, "Workspace closed");
    }
  }

  /** The browser came back online: try now instead of waiting out the backoff. */
  retryNow(): void {
    if (!this.running || this.socket !== null) return;
    this.clearTimer();
    this.connect();
  }

  private set(status: RealtimeStatus): void {
    if (status === this.current) return;
    this.current = status;
    this.handlers.status(status);
  }

  private clearTimer(): void {
    if (this.timer !== null) this.deps.clearTimeout(this.timer);
    this.timer = null;
  }

  private connect(): void {
    let socket: SocketLike;
    try {
      socket = this.deps.open();
    } catch {
      this.lost();
      return;
    }
    this.socket = socket;
    socket.onopen = () => {
      if (this.socket !== socket) return;
      this.attempt = 0;
      this.awaitingPong = false;
      this.set("live");
      this.handlers.connected();
      this.beat();
    };
    socket.onmessage = (event) => {
      if (this.socket !== socket || typeof event.data !== "string") return;
      if (event.data === REALTIME_PONG) {
        this.awaitingPong = false;
        return;
      }
      this.handlers.frame(event.data);
    };
    socket.onclose = () => {
      if (this.socket === socket) this.lost();
    };
    // An error is always followed by a close, which reconnects.
    socket.onerror = () => undefined;
  }

  /** The next heartbeat: a missing `pong` since the last one drops the connection. */
  private beat(): void {
    this.clearTimer();
    this.timer = this.deps.setTimeout(() => {
      this.timer = null;
      const socket = this.socket;
      if (socket === null) return;
      if (this.awaitingPong) {
        this.socket = null;
        detach(socket);
        safeClose(socket, 4000, "No heartbeat");
        this.lost();
        return;
      }
      this.awaitingPong = true;
      try {
        socket.send(REALTIME_PING);
      } catch {
        // A send on a closing socket: its close event reconnects.
      }
      this.beat();
    }, REALTIME_PING_INTERVAL_MS);
  }

  private lost(): void {
    this.socket = null;
    this.clearTimer();
    if (!this.running) return;
    this.set("reconnecting");
    const delay = backoffDelay(this.attempt, this.deps.random());
    this.attempt += 1;
    this.timer = this.deps.setTimeout(() => {
      this.timer = null;
      if (this.running) this.connect();
    }, delay);
  }
}

function detach(socket: SocketLike): void {
  socket.onopen = null;
  socket.onmessage = null;
  socket.onclose = null;
  socket.onerror = null;
}

function safeClose(socket: SocketLike, code: number, reason: string): void {
  try {
    socket.close(code, reason);
  } catch {
    // Already closed.
  }
}
