import * as z from "zod";
import { RealtimeEventType } from "./enums";
import { Uuid } from "./primitives";

/**
 * Realtime contracts (ADR-0011). The hub sends thin events and the board refetches the affected
 * TanStack Query data (plus everything on reconnect). Events only ever gain types or fields
 * (Durable Objects can run older code for up to 300 s after a deploy), and the client treats an
 * unknown type as "refetch everything" (`isRealtimeEventType` in `values.ts`).
 *
 * Heartbeat frames are the plain strings `REALTIME_PING` / `REALTIME_PONG`, not JSON.
 */
export const RealtimeEvent = z.strictObject({
  type: RealtimeEventType,
  /** The changed row; for `sandbox.reset`, the sandbox tenant. */
  id: Uuid,
});
export type RealtimeEvent = z.infer<typeof RealtimeEvent>;
