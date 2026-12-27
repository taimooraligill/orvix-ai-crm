import type { AvailabilityException, Booking, Resource } from "@orvix-ai-crm/contracts";
import {
  addDays,
  localDateOf,
  timeOfMinutes,
  WEEKDAY_KEYS,
  weekdayOf,
  zonedTimeToEpochMs,
} from "@orvix-ai-crm/core";
import { encodeSlotToken, freeSlots } from "./availability";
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

/**
 * `?live=availability` (dev and preview builds, 1.11b; ADR-0021 B6, ADR-0015 "Revision 1.11"):
 * someone else changes hours and exceptions, one step every few seconds after the realtime socket
 * connects, once per session. For real estate the agents are Priya Raman (the last one) and Maya
 * Chen (the first).
 *
 * 1. an hour of time off for Priya: an open hours editor must not say these hours changed;
 * 2. Priya's Tuesday opens at 7:00 AM: now it must, and the held layout waits for the next input;
 * 3. the seed's time off is deleted: an open sheet on it says it no longer exists;
 * 4. early extra hours for Maya, before the grid's first hour: the held range cuts the band;
 * 5. a showing booked inside them: the range widens at once, because a showing is never hidden.
 */

/** Step 5's booking: a synthetic person on a reserved example domain (RFC 2606). */
export const EARLY_ARRIVAL = { name: "Riley Novak", email: "riley.novak@example.net" } as const;

const agents = (store: MockStore): Resource[] => [...store.resources.values()];

function addException(
  store: MockStore,
  fields: Omit<AvailabilityException, "id" | "start" | "end"> & { startMs: number; endMs: number },
): AvailabilityException {
  const { startMs, endMs, ...rest } = fields;
  store.touch();
  const exception: AvailabilityException = {
    ...rest,
    id: crypto.randomUUID(),
    start: store.iso(startMs),
    end: store.iso(endMs),
  };
  store.exceptions.set(exception.id, exception);
  store.emit("availability.changed", exception.resourceId);
  return exception;
}

/** Step 1: the last working hour of the agent's next working day becomes time off. */
export function timeOffElsewhere(store: MockStore): AvailabilityException | undefined {
  const agent = agents(store).at(-1);
  if (agent === undefined) return undefined;
  const zone = store.config.booking.timezone;
  for (let i = 1, date = localDateOf(store.now(), zone); i <= 7; i++) {
    date = addDays(date, 1);
    const last = agent.weeklyHours[weekdayOf(date)].at(-1);
    if (last === undefined) continue;
    const endMs = zonedTimeToEpochMs(date, last[1], zone);
    return addException(store, {
      resourceId: agent.id,
      kind: "blackout",
      startMs: endMs - HOUR,
      endMs,
      note: "Added in another tab",
    });
  }
  return undefined;
}

/** Step 2: the same agent's Tuesday (or first working day) opens at 7:00 AM. */
export function hoursElsewhere(store: MockStore): Resource | undefined {
  const agent = agents(store).at(-1);
  const day = ["tue" as const, ...WEEKDAY_KEYS].find(
    (key) => (agent?.weeklyHours[key].length ?? 0) > 0,
  );
  if (agent === undefined || day === undefined) return undefined;
  store.touch();
  const [first, ...rest] = agent.weeklyHours[day];
  const updated: Resource = {
    ...agent,
    origin: "own",
    weeklyHours: { ...agent.weeklyHours, [day]: [["07:00", first?.[1] ?? "17:00"], ...rest] },
  };
  store.resources.set(updated.id, updated);
  store.emit("availability.changed", updated.id);
  return updated;
}

/** Step 3: the seed's first time off is deleted, if this tab hasn't already. */
export function deleteTimeOffElsewhere(store: MockStore): AvailabilityException | undefined {
  const seeded = store.seed.exceptions.find((e) => e.kind === "blackout");
  const exception = seeded && store.exceptions.get(seeded.id);
  if (exception === undefined) return undefined;
  store.touch();
  store.exceptions.delete(exception.id);
  store.emit("availability.changed", exception.resourceId);
  return exception;
}

/** Tomorrow, before any grid that starts an hour ahead of the opening hours. */
const EARLY_FROM = 5 * 60;

/** Step 4: early extra hours for the first agent. */
export function earlyHoursElsewhere(store: MockStore): AvailabilityException | undefined {
  const agent = agents(store)[0];
  if (agent === undefined) return undefined;
  const zone = store.config.booking.timezone;
  const startMs = zonedTimeToEpochMs(
    addDays(localDateOf(store.now(), zone), 1),
    timeOfMinutes(EARLY_FROM),
    zone,
  );
  return addException(store, {
    resourceId: agent.id,
    kind: "extra",
    startMs,
    endMs: startMs + 1.5 * HOUR,
    note: "Sunrise tour",
  });
}

/** Step 5: a showing booked at the start of step 4's hours. */
export function bookEarlyElsewhere(store: MockStore): Booking | undefined {
  const agent = agents(store)[0];
  const service = agent?.services[0];
  if (agent === undefined || service === undefined) return undefined;
  const zone = store.config.booking.timezone;
  const result = createBooking(store, {
    slotToken: encodeSlotToken(
      agent.key,
      service,
      zonedTimeToEpochMs(
        addDays(localDateOf(store.now(), zone), 1),
        timeOfMinutes(EARLY_FROM),
        zone,
      ),
    ),
    contact: { ...EARLY_ARRIVAL, phone: null },
    catalogItemId: [...store.catalog.values()].find((row) => row.active)?.id ?? null,
    channel: "widget",
  });
  return result.ok ? result.booking : undefined;
}

export const AVAILABILITY_STEPS: readonly ((store: MockStore) => unknown)[] = [
  timeOffElsewhere,
  hoursElsewhere,
  deleteTimeOffElsewhere,
  earlyHoursElsewhere,
  bookEarlyElsewhere,
];
