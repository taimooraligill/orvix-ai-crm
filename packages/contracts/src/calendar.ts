import * as z from "zod";
import { Booking, ResourceSummary } from "./booking";
import { ExceptionKind, RowOrigin } from "./enums";
import { Slug, singleLine, Uuid } from "./primitives";
import { daysBetween, Instant, LocalDate, TimeZone, WeeklyHours } from "./time";
import { LIMITS } from "./values";

/** Calendar admin contracts (PLAN C2.1 `resources`, `availability_rules`, `availability_exceptions`). */

/** A resource with its services and opening hours (the week view and rules editor). */
export const Resource = z.strictObject({
  ...ResourceSummary.shape,
  origin: RowOrigin,
  services: z.array(Slug).min(1).max(12),
  weeklyHours: WeeklyHours,
});
export type Resource = z.infer<typeof Resource>;

export const AvailabilityException = z
  .strictObject({
    id: Uuid,
    resourceId: Uuid,
    kind: ExceptionKind,
    start: Instant,
    end: Instant,
    note: singleLine(80).nullable(),
  })
  .refine((exception) => exception.start < exception.end, {
    message: "must end after it starts",
    path: ["end"],
  });
export type AvailabilityException = z.infer<typeof AvailabilityException>;

/** `GET /api/calendar` query strings: up to 42 days (six weeks). */
export const CalendarQuery = z
  .strictObject({ from: LocalDate, to: LocalDate, resourceKey: Slug.optional() })
  .refine(
    (query) => {
      const days = daysBetween(query.from, query.to);
      return days >= 0 && days <= LIMITS.calendarRangeDays;
    },
    { message: `must be a range of 0 to ${LIMITS.calendarRangeDays} days`, path: ["to"] },
  );
export type CalendarQuery = z.infer<typeof CalendarQuery>;

/**
 * A holiday inside the requested range (1.11, ADR-0014 "Revision 1.11"): the server resolves the
 * vertical's holidays, recurring `MM-DD` entries included, to the days of the range. A holiday
 * closes the weekly hours; an extra opening on a holiday opens that time.
 */
export const CalendarHoliday = z.strictObject({ date: LocalDate, name: singleLine(48) });
export type CalendarHoliday = z.infer<typeof CalendarHoliday>;

export const CalendarResponse = z.strictObject({
  timeZone: TimeZone,
  resources: z.array(Resource).max(20),
  bookings: z.array(Booking).max(500),
  exceptions: z.array(AvailabilityException).max(200),
  /** At most one per day of the range (43 days counting both ends). */
  holidays: z.array(CalendarHoliday).max(LIMITS.calendarRangeDays + 1),
});
export type CalendarResponse = z.infer<typeof CalendarResponse>;

/** `PUT /api/resources/:id/hours`: replaces the resource's weekly hours. */
export const ResourceHoursRequest = z.strictObject({ weeklyHours: WeeklyHours });
export type ResourceHoursRequest = z.infer<typeof ResourceHoursRequest>;

/** `POST /api/availability/exceptions`. */
export const AvailabilityExceptionCreateRequest = z
  .strictObject({
    resourceId: Uuid,
    kind: ExceptionKind,
    start: Instant,
    end: Instant,
    note: singleLine(80).nullable(),
  })
  .refine((exception) => exception.start < exception.end, {
    message: "must end after it starts",
    path: ["end"],
  });
export type AvailabilityExceptionCreateRequest = z.infer<typeof AvailabilityExceptionCreateRequest>;
