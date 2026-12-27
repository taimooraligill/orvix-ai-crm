import type {
  AvailabilityQuery,
  AvailabilityResponse,
  Booking,
  BookingCancelRequest,
  BookingRescheduleRequest,
  CalendarResponse,
} from "@orvix-ai-crm/contracts";
import { createContext, useContext } from "react";
import { apiGet } from "../api/client";
import { apiSend } from "../api/send";

/**
 * The calendar's data access (ADR-0021): the HTTP API (MSW until 2.11) in the app, a fixed store on
 * the state pages, with the clock and the viewer's zone (D8: the booking sheet's second line).
 * Contracts are types only (ADR-0014 U2).
 */
export interface CalendarApi {
  week(from: string, to: string, signal?: AbortSignal): Promise<CalendarResponse>;
  booking(id: string, signal?: AbortSignal): Promise<Booking>;
  availability(query: AvailabilityQuery, signal?: AbortSignal): Promise<AvailabilityResponse>;
  reschedule(id: string, body: BookingRescheduleRequest): Promise<Booking>;
  cancel(
    id: string,
    body: BookingCancelRequest,
    options?: { keepalive?: boolean },
  ): Promise<Booking>;
}

export interface CalendarEnv {
  api: CalendarApi;
  now: () => number;
  /** The viewer's own zone (the browser's), for the booking sheet's second line (D8). */
  viewerZone: () => string;
}

const bookingPath = (id: string) => `/api/bookings/${encodeURIComponent(id)}` as const;

function availabilityPath(query: AvailabilityQuery): `/api/${string}` {
  const params = new URLSearchParams({
    serviceKey: query.serviceKey,
    from: query.from,
    to: query.to,
  });
  if (query.resourceKey) params.set("resourceKey", query.resourceKey);
  if (query.excludeBookingId) params.set("excludeBookingId", query.excludeBookingId);
  return `/api/availability?${params.toString()}`;
}

export const httpCalendarApi: CalendarApi = {
  week: (from, to, signal) =>
    apiGet(`/api/calendar?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`, signal),
  booking: (id, signal) => apiGet(bookingPath(id), signal),
  availability: (query, signal) => apiGet(availabilityPath(query), signal),
  reschedule: (id, body) => apiSend("PATCH", bookingPath(id), body),
  cancel: (id, body, options) =>
    apiSend("POST", `${bookingPath(id)}/cancel`, body, undefined, options),
};

export const browserZone = (): string => Intl.DateTimeFormat().resolvedOptions().timeZone;

const CalendarEnvContext = createContext<CalendarEnv>({
  api: httpCalendarApi,
  now: Date.now,
  viewerZone: browserZone,
});

export const CalendarEnvProvider = CalendarEnvContext.Provider;
export const useCalendarEnv = (): CalendarEnv => useContext(CalendarEnvContext);
