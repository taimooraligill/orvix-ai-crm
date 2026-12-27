import type { RealtimeEvent } from "@orvix-ai-crm/contracts";
import { isRealtimeEventType } from "@orvix-ai-crm/contracts/values";

/**
 * Realtime frames and what each one refetches (ADR-0011 §3, "Client (1.9b)"). Events are thin
 * (`{type, id}`), so the client refetches the TanStack Query data an event affects; a type this
 * client doesn't know (the hub may run newer code for a while after a deploy, or older for up to
 * 300 s) refetches everything, as the contract requires. Pure, so node tests pin the mapping.
 */

export type RealtimeFrame = RealtimeEvent | { type: "unknown" };

/**
 * One received text frame: a known event, an unknown one (any other `type`, or a known type
 * without a usable `id`), or `null` for something that isn't an event at all (not JSON, no type).
 */
export function parseFrame(data: string): RealtimeFrame | null {
  let value: unknown;
  try {
    value = JSON.parse(data);
  } catch {
    return null;
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const { type, id } = value as { type?: unknown; id?: unknown };
  if (typeof type !== "string") return null;
  if (!isRealtimeEventType(type) || typeof id !== "string" || id.length === 0) {
    return { type: "unknown" };
  }
  return { type, id };
}

/**
 * Query-key prefixes by data kind. The pipeline's keys exist (1.9a); the catalog, knowledge and
 * calendar pages (1.10–1.11) put their queries under these prefixes so events reach them. The
 * calendar's weeks live under `["calendar"]` (1.11a, ADR-0011 "Revision 1.11").
 */
export const REALTIME_KEYS = {
  leadLists: ["leads", "list"],
  leadDetails: ["leads", "detail"],
  leadSearch: ["leads", "search"],
  bookings: ["bookings"],
  availability: ["availability"],
  calendar: ["calendar"],
  catalog: ["catalog"],
  documents: ["documents"],
} as const;

export type Invalidation = { all: true } | { all: false; keys: readonly (readonly unknown[])[] };

/** What a frame makes stale: only what it affects, or everything for a reset or an unknown type. */
export function invalidationFor(frame: RealtimeFrame): Invalidation {
  const K = REALTIME_KEYS;
  switch (frame.type) {
    case "lead.upserted":
      return { all: false, keys: [K.leadLists, [...K.leadDetails, frame.id], K.leadSearch] };
    case "booking.created":
    case "booking.updated":
    case "booking.cancelled":
      // A booking changes its lead's next showing (cards), showings (the drawer) and the calendar.
      return {
        all: false,
        keys: [K.leadLists, K.leadDetails, K.bookings, K.availability, K.calendar],
      };
    case "availability.changed":
      // Hours and exceptions change what the calendar shades and which times are free (1.11b, D4).
      return { all: false, keys: [K.calendar, K.availability] };
    case "catalog.changed":
      return { all: false, keys: [K.catalog] };
    case "document.changed":
      return { all: false, keys: [K.documents] };
    default:
      // `sandbox.reset` and any type this client doesn't know.
      return { all: true };
  }
}
