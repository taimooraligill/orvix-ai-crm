import type { Booking, Resource, SlotOffer } from "@orvix-ai-crm/contracts";
import {
  addDays,
  formatTimeRangeLabel,
  localDateOf,
  localTimeOf,
  minutesOfDay,
  wallMinutesOf,
  weekdayOf,
  zonedTimeToEpochMs,
} from "@orvix-ai-crm/core";
import type { MockStore } from "./store";

/**
 * A stand-in slot engine for the mocks: weekly hours, holidays, exceptions, lead time, horizon
 * and buffered bookings, like PLAN C2.2. The real engine (pure, in `core`) arrives in 2.4 and the
 * HMAC slot tokens in 2.5; these tokens are unsigned and start with `mock.`.
 *
 * Rules 2.4 inherits as tests (1.11, ADR-0015 "Revision 1.11"): a holiday closes the weekly hours
 * but not an extra opening; an extra opening that overlaps the weekly hours is merged with them, so
 * no slot is offered twice; slots start on the step grid of the local clock (an opening at 09:10
 * offers 09:15 first); blackouts are checked again when a token books or moves a showing.
 */

const MINUTE = 60_000;
const HOUR = 3_600_000;
const DAY = 86_400_000;

interface TokenData {
  r: string;
  s: string;
  t: number;
}

const toBase64Url = (text: string) =>
  btoa(text).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
const fromBase64Url = (text: string) => atob(text.replaceAll("-", "+").replaceAll("_", "/"));

export function encodeSlotToken(resourceKey: string, serviceKey: string, startMs: number): string {
  return `mock.${toBase64Url(JSON.stringify({ r: resourceKey, s: serviceKey, t: startMs }))}`;
}

export function decodeSlotToken(token: string): TokenData | undefined {
  if (!token.startsWith("mock.")) return undefined;
  try {
    const data = JSON.parse(fromBase64Url(token.slice(5))) as Partial<TokenData>;
    if (typeof data.r !== "string" || typeof data.s !== "string" || !Number.isInteger(data.t)) {
      return undefined;
    }
    return data as TokenData;
  } catch {
    return undefined;
  }
}

/** Occupied range of a booking: `[start, end + buffer)` (ADR-0003). */
export function occupied(store: MockStore, booking: Booking): [number, number] {
  const buffer = store.config.services.find((s) => s.key === booking.service.key)?.bufferMin ?? 0;
  return [Date.parse(booking.start), Date.parse(booking.end) + buffer * MINUTE];
}

function isHoliday(store: MockStore, date: string): boolean {
  return store.config.booking.holidays.some((h) => h.date === date || h.date === date.slice(5));
}

/** Open windows `[startMs, endMs)` for a resource on a local date, extra openings included. */
function openWindows(store: MockStore, resource: Resource, date: string): [number, number][] {
  const zone = store.config.booking.timezone;
  const windows: [number, number][] = isHoliday(store, date)
    ? []
    : resource.weeklyHours[weekdayOf(date)].map(([from, to]) => [
        zonedTimeToEpochMs(date, from, zone),
        zonedTimeToEpochMs(date, to, zone),
      ]);
  for (const exception of store.exceptions.values()) {
    if (exception.resourceId !== resource.id || exception.kind !== "extra") continue;
    if (localDateOf(Date.parse(exception.start), zone) !== date) continue;
    windows.push([Date.parse(exception.start), Date.parse(exception.end)]);
  }
  return mergeWindows(windows);
}

/** Overlapping or touching windows joined into one, earliest first. */
export function mergeWindows(windows: readonly (readonly [number, number])[]): [number, number][] {
  const merged: [number, number][] = [];
  for (const [open, close] of [...windows].sort((a, b) => a[0] - b[0])) {
    const last = merged.at(-1);
    if (last !== undefined && open <= last[1]) last[1] = Math.max(last[1], close);
    else merged.push([open, close]);
  }
  return merged;
}

/** The first start at or after `ms` that lies on the step grid of `zone`'s wall clock. */
export function onStepGrid(ms: number, stepMin: number, zone: string): number {
  const offGrid = Math.round(wallMinutesOf(ms, zone)) % stepMin;
  return offGrid === 0 ? ms : ms + (stepMin - offGrid) * MINUTE;
}

/** Blackout ranges `[start, end)` of a resource. */
function blackoutsOf(store: MockStore, resourceId: string): (readonly [number, number])[] {
  return [...store.exceptions.values()]
    .filter((e) => e.resourceId === resourceId && e.kind === "blackout")
    .map((e) => [Date.parse(e.start), Date.parse(e.end)] as const);
}

export interface SlotQuery {
  serviceKey: string;
  from: string;
  to: string;
  resourceKey?: string;
  /** A booking to ignore when checking conflicts (a reschedule of itself; `excludeBookingId`). */
  ignoreBookingId?: string;
}

/** Free slots, earliest first; `undefined` for an unknown service or resource. */
export function freeSlots(
  store: MockStore,
  query: SlotQuery,
  limit = 100,
): SlotOffer[] | undefined {
  const { booking, services, locale } = store.config;
  const service = services.find((s) => s.key === query.serviceKey);
  if (service === undefined) return undefined;
  const resources = [...store.resources.values()].filter(
    (r) =>
      r.services.includes(service.key) &&
      (query.resourceKey === undefined || r.key === query.resourceKey),
  );
  if (query.resourceKey !== undefined && resources.length === 0) return undefined;

  const now = store.now();
  const earliest = now + booking.leadTimeHours * HOUR;
  const latest = now + booking.horizonDays * DAY;
  const step = booking.slotStepMin * MINUTE;
  const duration = service.durationMin * MINUTE;
  const buffer = service.bufferMin * MINUTE;
  const slots: SlotOffer[] = [];

  for (let date = query.from; date <= query.to; date = addDays(date, 1)) {
    for (const resource of resources) {
      const busy = [...store.bookings.values()]
        .filter(
          (b) =>
            b.status === "confirmed" &&
            b.resource.id === resource.id &&
            b.id !== query.ignoreBookingId,
        )
        .map((b) => occupied(store, b));
      const blackouts = blackoutsOf(store, resource.id);
      for (const [open, close] of openWindows(store, resource, date)) {
        const first = onStepGrid(open, booking.slotStepMin, booking.timezone);
        for (let start = first; start + duration <= close; start += step) {
          if (start < earliest || start > latest) continue;
          const end = start + duration;
          if (busy.some(([a, b]) => start < b && a < end + buffer)) continue;
          if (blackouts.some(([a, b]) => start < b && a < end)) continue;
          const slotToken = encodeSlotToken(resource.key, service.key, start);
          if (store.taken.has(slotToken)) continue;
          slots.push({
            slotToken,
            start: store.iso(start),
            end: store.iso(end),
            label: formatTimeRangeLabel(start, end, booking.timezone, locale),
            timeZone: booking.timezone,
            service: { key: service.key, name: service.name, durationMin: service.durationMin },
            resource: {
              id: resource.id,
              key: resource.key,
              name: resource.name,
              kind: resource.kind,
              roleTitle: resource.roleTitle,
              avatarUrl: resource.avatarUrl,
            },
          });
        }
      }
    }
  }
  return slots.sort((a, b) => a.start.localeCompare(b.start)).slice(0, limit);
}

/** The slot a token names, if it is (or was) a real slot start for that resource and service. */
export function slotForToken(store: MockStore, token: string): SlotOffer | undefined {
  const data = decodeSlotToken(token);
  if (data === undefined) return undefined;
  const resource = [...store.resources.values()].find((r) => r.key === data.r);
  const service = store.config.services.find((s) => s.key === data.s);
  if (resource === undefined || service === undefined || !resource.services.includes(service.key)) {
    return undefined;
  }
  const zone = store.config.booking.timezone;
  const date = localDateOf(data.t, zone);
  const minute = minutesOfDay(localTimeOf(data.t, zone));
  const aligned = data.t % MINUTE === 0 && minute % store.config.booking.slotStepMin === 0;
  const inside = openWindows(store, resource, date).some(
    ([open, close]) => data.t >= open && data.t + service.durationMin * MINUTE <= close,
  );
  if (!aligned || !inside) return undefined;
  const end = data.t + service.durationMin * MINUTE;
  return {
    slotToken: token,
    start: store.iso(data.t),
    end: store.iso(end),
    label: formatTimeRangeLabel(data.t, end, zone, store.config.locale),
    timeZone: zone,
    service: { key: service.key, name: service.name, durationMin: service.durationMin },
    resource: {
      id: resource.id,
      key: resource.key,
      name: resource.name,
      kind: resource.kind,
      roleTitle: resource.roleTitle,
      avatarUrl: resource.avatarUrl,
    },
  };
}

/**
 * Is the slot free for its resource now (buffers included), ignoring one booking if given? A
 * blackout added after the token was issued makes it taken too (1.11, (g)).
 */
export function isFree(store: MockStore, slot: SlotOffer, ignoreBookingId?: string): boolean {
  if (store.taken.has(slot.slotToken)) return false;
  const buffer =
    (store.config.services.find((s) => s.key === slot.service.key)?.bufferMin ?? 0) * MINUTE;
  const start = Date.parse(slot.start);
  const end = Date.parse(slot.end);
  if (blackoutsOf(store, slot.resource.id).some(([a, b]) => start < b && a < end)) return false;
  return ![...store.bookings.values()].some((b) => {
    if (
      b.status !== "confirmed" ||
      b.resource.id !== slot.resource.id ||
      b.id === ignoreBookingId
    ) {
      return false;
    }
    const [a, c] = occupied(store, b);
    return start < c && a < end + buffer;
  });
}

/** Up to `count` free slots for the same service and resource, from the slot's day on. */
export function alternatives(store: MockStore, slot: SlotOffer, count: number): SlotOffer[] {
  const zone = store.config.booking.timezone;
  const from = localDateOf(Date.parse(slot.start), zone);
  return (
    freeSlots(store, {
      serviceKey: slot.service.key,
      resourceKey: slot.resource.key,
      from,
      to: addDays(from, 6),
    }) ?? []
  ).slice(0, count);
}
