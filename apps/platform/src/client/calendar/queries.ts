import type {
  AvailabilityException,
  Booking,
  CalendarResponse,
  Resource,
} from "@orvix-ai-crm/contracts";
import { keepPreviousData, type QueryClient, queryOptions } from "@tanstack/react-query";
import { shouldRetry } from "../api/client";
import { REALTIME_KEYS } from "../realtime/events";
import type { CalendarEnv } from "./api";

/**
 * TanStack Query keys for the calendar (ADR-0021 §23): weeks under `["calendar"]` (booking events
 * and `availability.changed` refresh them), a booking under `["bookings", "detail"]`
 * (booking events refresh it), a reschedule day's times under `["availability"]`.
 */
export const calendarKeys = {
  all: REALTIME_KEYS.calendar,
  week: (from: string, to: string) => [...REALTIME_KEYS.calendar, from, to] as const,
  booking: (id: string) => [...REALTIME_KEYS.bookings, "detail", id] as const,
  day: (serviceKey: string, resourceKey: string, date: string, exclude: string) =>
    [...REALTIME_KEYS.availability, serviceKey, resourceKey, date, exclude] as const,
};

/** One week, every agent (the agent is filtered on the page, D9). The previous week stays shown
 * while the next one loads, so the grid keeps its height (note 5). */
export function weekQuery(env: CalendarEnv, from: string, to: string) {
  return queryOptions({
    queryKey: calendarKeys.week(from, to),
    queryFn: ({ signal }) => env.api.week(from, to, signal),
    staleTime: 30_000,
    retry: shouldRetry,
    placeholderData: keepPreviousData,
  });
}

/** A booking, seeded from any cached week that holds it, so the sheet opens at once. */
export function bookingQuery(env: CalendarEnv, client: QueryClient, id: string) {
  return queryOptions({
    queryKey: calendarKeys.booking(id),
    queryFn: ({ signal }) => env.api.booking(id, signal),
    staleTime: 30_000,
    retry: shouldRetry,
    initialData: () => cachedBooking(client, id),
    initialDataUpdatedAt: () => client.getQueryState(calendarKeys.all)?.dataUpdatedAt,
  });
}

export function cachedBooking(client: QueryClient, id: string): Booking | undefined {
  for (const [, week] of client.getQueriesData<CalendarResponse>({ queryKey: calendarKeys.all })) {
    const found = week?.bookings.find((b) => b.id === id);
    if (found) return found;
  }
  return undefined;
}

/** One day of free times for a reschedule (D6, U3): the booking's own service and agent. */
export function dayQuery(env: CalendarEnv, booking: Booking, date: string) {
  return queryOptions({
    queryKey: calendarKeys.day(booking.service.key, booking.resource.key, date, booking.id),
    queryFn: ({ signal }) =>
      env.api.availability(
        {
          serviceKey: booking.service.key,
          resourceKey: booking.resource.key,
          from: date,
          to: date,
          excludeBookingId: booking.id,
        },
        signal,
      ),
    staleTime: 15_000,
    retry: shouldRetry,
  });
}

/** After a cancel or a move: the weeks, the booking, the lead's showings and lists. */
export async function refreshAfterWrite(client: QueryClient, booking: Booking): Promise<void> {
  await Promise.all([
    client.invalidateQueries({ queryKey: calendarKeys.all }),
    client.invalidateQueries({ queryKey: calendarKeys.booking(booking.id) }),
    client.invalidateQueries({ queryKey: REALTIME_KEYS.availability }),
    client.invalidateQueries({ queryKey: REALTIME_KEYS.leadLists }),
    client.invalidateQueries({ queryKey: REALTIME_KEYS.leadDetails }),
  ]);
}

// ── Hours and exceptions (1.11b) ──

/**
 * A stretch of days for the time-off warning (B5), under the weeks' own prefix, so a booking made,
 * moved or cancelled anywhere refreshes it. Unlike a week it never shows another stretch's data.
 */
export function stretchQuery(env: CalendarEnv, from: string, to: string) {
  return queryOptions({
    queryKey: calendarKeys.week(from, to),
    queryFn: ({ signal }) => env.api.week(from, to, signal),
    staleTime: 30_000,
    retry: shouldRetry,
  });
}

/** After hours were saved, or an exception was added or deleted: the weeks and the free times. */
export async function refreshAfterAvailability(client: QueryClient): Promise<void> {
  await Promise.all([
    client.invalidateQueries({ queryKey: calendarKeys.all }),
    client.invalidateQueries({ queryKey: REALTIME_KEYS.availability }),
  ]);
}

const patchWeeks = (client: QueryClient, patch: (week: CalendarResponse) => CalendarResponse) =>
  client.setQueriesData<CalendarResponse>({ queryKey: calendarKeys.all }, (week) =>
    week === undefined ? week : patch(week),
  );

/** An agent as the save returned it, in every cached week at once (every week lists every agent). */
export function writeAgent(client: QueryClient, agent: Resource): void {
  patchWeeks(client, (week) => ({
    ...week,
    resources: week.resources.map((r) => (r.id === agent.id ? agent : r)),
  }));
}

/** A new exception, in the cached week the page shows, so its sheet and band don't wait. */
export function writeException(
  client: QueryClient,
  exception: AvailabilityException,
  week: { from: string; to: string },
): void {
  client.setQueryData<CalendarResponse>(calendarKeys.week(week.from, week.to), (data) =>
    data === undefined || data.exceptions.some((e) => e.id === exception.id)
      ? data
      : {
          ...data,
          exceptions: [...data.exceptions, exception].sort((a, b) =>
            a.start.localeCompare(b.start),
          ),
        },
  );
}
