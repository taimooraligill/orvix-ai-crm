import type { Booking } from "@orvix-ai-crm/contracts";
import { addDays, localDateOf } from "@orvix-ai-crm/core";
import { freeSlots } from "./availability";
import { createBooking } from "./booking";
import type { MockStore } from "./store";

/**
 * `?live=calendar` (dev and preview builds, 1.11a; ADR-0021 U5, ADR-0015 "Revision 1.11"): with MSW
 * every change happens in this tab, so these stand in for someone else, once per session, a few
 * seconds apart after the realtime socket connects. `bookElsewhere` books the soonest free showing
 * (a synthetic person on a reserved example domain), `moveElsewhere` moves the soonest upcoming
 * showing later, and `cancelElsewhere` cancels the next one, each with its event, so the calendar's
 * arrival, glide and fade can be checked live.
 */

const HOUR = 3_600_000;

/** The `?live=calendar` booking: a synthetic person on reserved example domains (RFC 2606). */
export const CALENDAR_ARRIVAL = {
  name: "Jordan Okafor",
  email: "jordan.okafor@example.net",
} as const;

/** Upcoming confirmed showings someone could still move, soonest first (not the arrival's). */
function upcoming(store: MockStore): Booking[] {
  const earliest = store.now() + store.config.booking.leadTimeHours * HOUR;
  return [...store.bookings.values()]
    .filter(
      (b) =>
        b.status === "confirmed" &&
        Date.parse(b.start) > earliest &&
        b.lead?.name !== CALENDAR_ARRIVAL.name,
    )
    .sort((a, b) => a.start.localeCompare(b.start));
}

export function bookElsewhere(store: MockStore): Booking | undefined {
  const zone = store.config.booking.timezone;
  const today = localDateOf(store.now(), zone);
  const slot = freeSlots(store, {
    serviceKey: "in-person-showing",
    from: today,
    to: addDays(today, store.config.booking.horizonDays),
  })?.[0];
  if (slot === undefined) return undefined;
  const item = [...store.catalog.values()].find((row) => row.active);
  const result = createBooking(store, {
    slotToken: slot.slotToken,
    contact: { ...CALENDAR_ARRIVAL, phone: null },
    catalogItemId: item?.id ?? null,
    channel: "widget",
  });
  return result.ok ? result.booking : undefined;
}

export function moveElsewhere(store: MockStore): Booking | undefined {
  const zone = store.config.booking.timezone;
  for (const booking of upcoming(store)) {
    const from = localDateOf(Date.parse(booking.start), zone);
    const later = freeSlots(store, {
      serviceKey: booking.service.key,
      resourceKey: booking.resource.key,
      from,
      to: addDays(from, 3),
      ignoreBookingId: booking.id,
    })?.find((slot) => Date.parse(slot.start) >= Date.parse(booking.start) + HOUR);
    if (later === undefined) continue;
    store.touch();
    const moved: Booking = {
      ...booking,
      start: later.start,
      end: later.end,
      label: later.label,
      version: booking.version + 1,
      updatedAt: store.iso(),
    };
    store.bookings.set(moved.id, moved);
    store.emit("booking.updated", moved.id);
    return moved;
  }
  return undefined;
}

export function cancelElsewhere(store: MockStore, skip?: string): Booking | undefined {
  const booking = upcoming(store).find((b) => b.id !== skip);
  if (booking === undefined) return undefined;
  store.touch();
  const cancelled: Booking = {
    ...booking,
    status: "cancelled",
    version: booking.version + 1,
    updatedAt: store.iso(),
  };
  store.bookings.set(cancelled.id, cancelled);
  store.emit("booking.cancelled", cancelled.id);
  return cancelled;
}
