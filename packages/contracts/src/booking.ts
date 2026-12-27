import * as z from "zod";
import { BookingChannel, BookingStatus, ResourceKind } from "./enums";
import {
  Contact,
  IdempotencyKey,
  MediaUrl,
  PersonName,
  RefCode,
  SlotToken,
  Slug,
  singleLine,
  Uuid,
} from "./primitives";
import { daysBetween, Instant, LocalDate, TimeZone } from "./time";
import { LIMITS } from "./values";

/**
 * Booking contracts (PLAN C2.2, ADR-0003). Bookings are made only from server-issued slot tokens,
 * through one booking service with two entry points (D1):
 * - chat: `book_appointment` after the visitor's approval click; idempotency key = tool-call ID;
 * - REST: `POST /api/bookings` from the widget slot picker or admin; a client idempotency key.
 */

/** A service as shown next to a slot or booking. */
export const ServiceRef = z.strictObject({
  key: Slug,
  name: singleLine(48),
  durationMin: z.int().min(5).max(480),
});
export type ServiceRef = z.infer<typeof ServiceRef>;

/** A bookable person or room as shown on slot pickers, approval cards and calendars. */
export const ResourceSummary = z.strictObject({
  id: Uuid,
  key: Slug,
  name: singleLine(48),
  kind: ResourceKind,
  /** e.g. `Senior Buyer's Agent`. */
  roleTitle: singleLine(48).nullable(),
  avatarUrl: MediaUrl.nullable(),
});
export type ResourceSummary = z.infer<typeof ResourceSummary>;

/**
 * One bookable slot. The token and its display fields travel together, so an approval card can
 * render only server-verified details for the token it approves (D3): never text from the model.
 */
export const SlotOffer = z
  .strictObject({
    slotToken: SlotToken,
    /** The appointment itself; buffers are added to the stored range, not shown. */
    start: Instant,
    end: Instant,
    /** Formatted on the server in the tenant's zone and locale, e.g. `Tue, Mar 10 · 2:00–2:30 PM EDT`. */
    label: singleLine(80),
    timeZone: TimeZone,
    service: ServiceRef,
    resource: ResourceSummary,
  })
  .refine((slot) => slot.start < slot.end, { message: "must end after it starts", path: ["end"] });
export type SlotOffer = z.infer<typeof SlotOffer>;

/** A catalog item as linked from a booking (e.g. the property a showing is for). */
export const CatalogItemRef = z.strictObject({ id: Uuid, title: singleLine(120) });

/** A booking as every surface sees it: confirmation, calendar, lead drawer, tool results. */
export const Booking = z
  .strictObject({
    id: Uuid,
    refCode: RefCode,
    status: BookingStatus,
    start: Instant,
    end: Instant,
    label: singleLine(80),
    timeZone: TimeZone,
    service: ServiceRef,
    resource: ResourceSummary,
    lead: z.strictObject({ id: Uuid, name: PersonName }).nullable(),
    catalogItem: CatalogItemRef.nullable(),
    channel: BookingChannel,
    /** Optimistic concurrency: send it back to reschedule or cancel (`STALE_VERSION` if stale). */
    version: z.int().min(1),
    createdAt: Instant,
    updatedAt: Instant,
  })
  .refine((booking) => booking.start < booking.end, {
    message: "must end after it starts",
    path: ["end"],
  });
export type Booking = z.infer<typeof Booking>;

// ── REST bodies (D1) ──────────────────────────────────────────────────────────────────────────

/** `POST /api/bookings`. A replayed key returns the original booking; a reused one with a different body is `IDEMPOTENCY_KEY_REUSED`. */
export const BookingCreateRequest = z.strictObject({
  slotToken: SlotToken,
  contact: Contact,
  catalogItemId: Uuid.nullable(),
  idempotencyKey: IdempotencyKey,
});
export type BookingCreateRequest = z.infer<typeof BookingCreateRequest>;

/** `PATCH /api/bookings/:id`: move to a new slot (`SLOT_TAKEN` or `STALE_VERSION` on conflict). */
export const BookingRescheduleRequest = z.strictObject({
  slotToken: SlotToken,
  version: z.int().min(1),
});
export type BookingRescheduleRequest = z.infer<typeof BookingRescheduleRequest>;

/** `POST /api/bookings/:id/cancel`. The freed range is bookable immediately. */
export const BookingCancelRequest = z.strictObject({ version: z.int().min(1) });
export type BookingCancelRequest = z.infer<typeof BookingCancelRequest>;

/**
 * Query strings are strings: dates, keys and IDs only (ADR-0014). `excludeBookingId` (1.11, U3):
 * a reschedule asks for times as if that booking weren't there, so the times next to its own slot
 * are offered; the server checks it names a booking of the session's tenant (else `NOT_FOUND`).
 */
export const AvailabilityQuery = z
  .strictObject({
    serviceKey: Slug,
    from: LocalDate,
    to: LocalDate,
    resourceKey: Slug.optional(),
    excludeBookingId: Uuid.optional(),
  })
  .refine(
    (query) => {
      const days = daysBetween(query.from, query.to);
      return days >= 0 && days <= LIMITS.calendarRangeDays;
    },
    { message: `must be a range of 0 to ${LIMITS.calendarRangeDays} days`, path: ["to"] },
  );
export type AvailabilityQuery = z.infer<typeof AvailabilityQuery>;

/** `GET /api/availability`: slots for the widget's slot picker (no LLM involved). */
export const AvailabilityResponse = z.strictObject({
  timeZone: TimeZone,
  slots: z.array(SlotOffer).max(100),
});
export type AvailabilityResponse = z.infer<typeof AvailabilityResponse>;
