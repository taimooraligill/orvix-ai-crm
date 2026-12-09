import * as z from "zod";
import { Booking } from "./booking";
import { AttributeValue } from "./catalog";
import { LeadSort, LeadSource, LeadStage, LeadUrgency, PriceInterval } from "./enums";
import {
  Currency,
  Cursor,
  Email,
  FieldKey,
  LlmEmail,
  MinorUnits,
  PersonName,
  Phone,
  page,
  singleLine,
  Uuid,
  WholeUnits,
} from "./primitives";
import { Instant } from "./time";

/** Lead (CRM) contracts (PLAN C2.1 `leads`). */

const leadFields = {
  id: Uuid,
  name: PersonName.nullable(),
  email: Email.nullable(),
  phone: Phone.nullable(),
  stage: LeadStage,
  urgency: LeadUrgency.nullable(),
  intent: singleLine(200).nullable(),
  /** 0–100 (core lead scoring). */
  score: z.int().min(0).max(100).nullable(),
  /** Minor units of `currency` (DB `budget_min_cents` / `budget_max_cents`). */
  budgetMinCents: MinorUnits.nullable(),
  budgetMaxCents: MinorUnits.nullable(),
  /** A purchase budget (`one_time`) or a monthly one such as rent (`month`); `null` with no budget (U2). */
  budgetInterval: PriceInterval.nullable(),
  currency: Currency,
  source: LeadSource,
  createdAt: Instant,
  updatedAt: Instant,
};

/** A pipeline card (Kanban and table). */
export const LeadCard = z.strictObject({
  ...leadFields,
  nextBooking: z.strictObject({ id: Uuid, start: Instant, label: singleLine(80) }).nullable(),
});
export type LeadCard = z.infer<typeof LeadCard>;

/** `GET /api/leads/:id`: the lead drawer. */
export const LeadDetail = z.strictObject({
  ...leadFields,
  /** The vertical's qualification fields (ADR-0013): every key present, `null` when unknown. */
  qualification: z.record(FieldKey, AttributeValue.nullable()),
  conversationId: Uuid.nullable(),
  bookings: z.array(Booking).max(20),
});
export type LeadDetail = z.infer<typeof LeadDetail>;

/**
 * `GET /api/leads` query strings. `urgency`, `source` and `sort` (ADR-0014 "Revision 1.9") filter
 * and order on the server, so they stay correct across pages; `sort` defaults to `recent`.
 */
export const LeadListQuery = z.strictObject({
  stage: LeadStage.optional(),
  q: singleLine(80).optional(),
  urgency: LeadUrgency.optional(),
  source: LeadSource.optional(),
  sort: LeadSort.optional(),
  cursor: Cursor.optional(),
});
export type LeadListQuery = z.infer<typeof LeadListQuery>;

export const LeadListResponse = page(LeadCard);
export type LeadListResponse = z.infer<typeof LeadListResponse>;

/** `PATCH /api/leads/:id`: a Kanban move. */
export const LeadPatchRequest = z.strictObject({ stage: LeadStage });
export type LeadPatchRequest = z.infer<typeof LeadPatchRequest>;

/**
 * The fixed part of milestone lead extraction (PLAN 3.7), LLM-facing: every key present, `null`
 * when not stated (strict structured-output modes), money in whole major units of the tenant's
 * currency (U4). The vertical's `qualification` fields are merged in by `packages/ai`.
 */
export const LeadExtractionBase = z.strictObject({
  name: PersonName.nullable().describe("The visitor's name, if they gave it."),
  email: LlmEmail.nullable().describe("The visitor's email address, if they gave it."),
  phone: Phone.nullable().describe("The visitor's phone number as they wrote it, if given."),
  intent: singleLine(200)
    .nullable()
    .describe("What the visitor wants, in one short sentence, if clear."),
  urgency: LeadUrgency.nullable().describe(
    "How soon the visitor wants to act: low, med (within weeks) or high (within days).",
  ),
  budgetMinWholeUnits: WholeUnits.nullable().describe(
    "Lowest budget the visitor stated, in whole units of the business's currency (no decimals, no thousands separators).",
  ),
  budgetMaxWholeUnits: WholeUnits.nullable().describe(
    "Highest budget the visitor stated, in whole units of the business's currency (no decimals, no thousands separators).",
  ),
  budgetInterval: PriceInterval.nullable().describe(
    "one_time if the stated budget is a one-off price (a purchase), month if it is a monthly amount such as rent, null if no budget was stated.",
  ),
});
export type LeadExtractionBase = z.infer<typeof LeadExtractionBase>;
