import { bookingReference } from "@orvix-ai-crm/config";
import type { Booking, Contact, SlotOffer } from "@orvix-ai-crm/contracts";
import { LIMITS } from "@orvix-ai-crm/contracts/values";
import { alternatives, isFree, slotForToken } from "./availability";
import type { LeadRow, MockStore } from "./store";

/**
 * The mock booking service (ADR-0014 D1): one function behind both entry points, the REST twin
 * (`POST /api/bookings`, a time picked in the widget) and the chat's `book_appointment` after the
 * visitor's approval click. Every confirmed booking emits `booking.created` and `lead.upserted`
 * (ADR-0011; U7: 1.9's board animates the card). The real service is 2.5.
 */

const HOUR = 3_600_000;

export type BookingResult =
  | { ok: true; booking: Booking }
  | { ok: false; code: "SLOT_TOKEN_INVALID" | "SLOT_TOKEN_EXPIRED" | "NOT_FOUND" }
  | { ok: false; code: "SLOT_TAKEN"; alternatives: SlotOffer[] };

/** Upsert a lead from booking contact details (by email), as the booking service will (2.5). */
function leadForContact(store: MockStore, contact: Contact, source: "widget" | "agent"): LeadRow {
  const email = contact.email.toLowerCase();
  const existing = [...store.leads.values()].find((l) => l.email?.toLowerCase() === email);
  const now = store.iso();
  if (existing !== undefined) {
    const stage =
      existing.stage === "new" || existing.stage === "qualified" ? "booked" : existing.stage;
    const updated: LeadRow = { ...existing, stage, updatedAt: now };
    store.leads.set(existing.id, updated);
    return updated;
  }
  const lead: LeadRow = {
    id: crypto.randomUUID(),
    name: contact.name,
    email: contact.email,
    phone: contact.phone,
    stage: "booked",
    urgency: null,
    intent: null,
    score: null,
    budgetMinCents: null,
    budgetMaxCents: null,
    budgetInterval: null,
    currency: store.config.currency,
    source,
    createdAt: now,
    updatedAt: now,
    qualification: Object.fromEntries(store.config.qualification.fields.map((f) => [f.key, null])),
    conversationId: null,
  };
  store.leads.set(lead.id, lead);
  return lead;
}

/** The nearest free times for the same service and agent, the taken one excluded. */
export function nearestAlternatives(store: MockStore, slot: SlotOffer): SlotOffer[] {
  return (alternatives(store, slot, 100) ?? [])
    .filter((s) => s.slotToken !== slot.slotToken)
    .sort(
      (a, b) =>
        Math.abs(Date.parse(a.start) - Date.parse(slot.start)) -
        Math.abs(Date.parse(b.start) - Date.parse(slot.start)),
    )
    .slice(0, LIMITS.slotAlternatives)
    .sort((a, b) => a.start.localeCompare(b.start));
}

export function createBooking(
  store: MockStore,
  request: {
    slotToken: string;
    contact: Contact;
    catalogItemId: string | null;
    channel: "widget" | "agent";
  },
): BookingResult {
  const slot = slotForToken(store, request.slotToken);
  if (slot === undefined) return { ok: false, code: "SLOT_TOKEN_INVALID" };
  if (Date.parse(slot.start) < store.now() + store.config.booking.leadTimeHours * HOUR) {
    return { ok: false, code: "SLOT_TOKEN_EXPIRED" };
  }
  let property = null;
  if (request.catalogItemId !== null) {
    const item = store.catalog.get(request.catalogItemId);
    if (item === undefined) return { ok: false, code: "NOT_FOUND" };
    property = { id: item.id, title: item.title };
  }
  // `?chat=slot-taken` (preview): someone else books this time a moment before the visitor.
  if (store.scenarioOnce("slot-taken")) store.taken.add(slot.slotToken);
  if (!isFree(store, slot)) {
    return { ok: false, code: "SLOT_TAKEN", alternatives: nearestAlternatives(store, slot) };
  }
  store.touch();
  const lead = leadForContact(store, request.contact, request.channel);
  const id = crypto.randomUUID();
  const now = store.iso();
  const booking: Booking = {
    id,
    refCode: bookingReference(store.config.brand.name, id),
    status: "confirmed",
    start: slot.start,
    end: slot.end,
    label: slot.label,
    timeZone: slot.timeZone,
    service: slot.service,
    resource: slot.resource,
    lead: { id: lead.id, name: lead.name ?? request.contact.name },
    catalogItem: property,
    channel: request.channel,
    version: 1,
    createdAt: now,
    updatedAt: now,
  };
  store.bookings.set(id, booking);
  store.emit("booking.created", id);
  store.emit("lead.upserted", lead.id);
  return { ok: true, booking };
}
