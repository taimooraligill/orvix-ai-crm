import * as z from "zod";
import { Booking, SlotOffer } from "./booking";
import { CatalogCard } from "./catalog";
import type { FilterKind } from "./enums";
import {
  CitationHandle,
  LlmEmail,
  PersonName,
  Phone,
  RefCode,
  SlotToken,
  Slug,
  singleLine,
  Uuid,
  WholeUnits,
} from "./primitives";
import { daysBetween, LlmLocalDate, LocalDate, TimeZone } from "./time";
import { LIMITS, PRICE_INTERVALS, type TOOL_NAMES } from "./values";

/**
 * Agent tool contracts (PLAN C2.4, 3.4; ADR-0014). For every tool:
 * - `input`: what the model sends. LLM-portable (`llmSchemaProblems` is empty): flat, every key
 *   present, `null` for "absent", every field described, money in whole major units of the
 *   tenant's currency (U4). Tenant, user, idempotency key and version come from the server.
 * - `output`: what the tool returns and the UI renders (cards, slot pickers, approval cards).
 * - `modelOutput`: the trimmed view the model sees (no IDs, media or long text), produced from
 *   `output` by `packages/ai`, to protect Groq's 8K tokens/minute (step 0.8).
 */

const modelSlot = z.strictObject({
  slotToken: SlotToken,
  label: singleLine(80),
  resource: singleLine(48),
});

const modelBooking = z.strictObject({
  refCode: RefCode,
  label: singleLine(80),
  service: singleLine(48),
  resource: singleLine(48),
});

const message = singleLine(160);

// ── search_knowledge_base ─────────────────────────────────────────────────────────────────────

export const SearchKnowledgeBaseInput = z.strictObject({
  query: singleLine(200).describe(
    "What to look up in the business's documents, in a few words. Use it only when the provided context does not answer the question.",
  ),
});
export type SearchKnowledgeBaseInput = z.infer<typeof SearchKnowledgeBaseInput>;

export const SearchKnowledgeBaseOutput = z.strictObject({
  results: z
    .array(
      z.strictObject({
        handle: CitationHandle,
        chunkId: Uuid,
        documentId: Uuid,
        title: singleLine(120),
        headingPath: z.array(singleLine(80)).max(6),
        content: z.string().min(1).max(2000),
      }),
    )
    .max(LIMITS.knowledgeResults),
});
export type SearchKnowledgeBaseOutput = z.infer<typeof SearchKnowledgeBaseOutput>;

export const SearchKnowledgeBaseModelOutput = z.strictObject({
  results: z
    .array(
      z.strictObject({
        handle: CitationHandle,
        title: singleLine(120),
        /** The heading path joined with ` › `. */
        section: z.string().max(240),
        content: z.string().min(1).max(2000),
      }),
    )
    .max(LIMITS.knowledgeResults),
});

// ── search_catalog (input compiled per vertical) ──────────────────────────────────────────────

/**
 * One filterable catalog field, as plain data. `@orvix-ai-crm/config` derives these from the
 * vertical's `catalog.filterFields` and `FieldSpec`s (its `filterKind`), so contracts never import
 * config.
 */
export type CatalogFilterSpec = {
  key: string;
  kind: FilterKind;
  label: string;
  description: string;
  /** `range` only. */
  integer?: boolean;
  min?: number;
  max?: number;
  unit?: string;
  /** `options` only: the allowed values. */
  options?: readonly string[];
};

export type CatalogSearchSpec = {
  /** The vertical's category keys. */
  categories: readonly [string, ...string[]];
  /** Its filter fields other than `price` (price filters are always present). */
  filters: readonly CatalogFilterSpec[];
};

/**
 * The `search_catalog` input for one vertical: flat, LLM-portable keys. A `range` field `x`
 * becomes `xMin` and `xMax`; an `options` field takes any of its values; a `toggle` field is
 * true (must have) or false (must not). Prices are whole major units of the tenant's currency.
 * Throws on duplicate keys, a configuration error that tests catch.
 */
export function searchCatalogInput(spec: CatalogSearchSpec) {
  const shape: Record<string, z.ZodType> = {
    query: singleLine(120)
      .nullable()
      .describe(
        "Keywords from the visitor about features, area or style (e.g. 'garden near the park'), or null.",
      ),
    category: z
      .enum(spec.categories)
      .nullable()
      .describe("Only listings in this category, or null for any category."),
    priceInterval: z
      .enum(PRICE_INTERVALS)
      .nullable()
      .describe(
        "one_time for a one-off price (a purchase), month for a monthly rent or fee, or null for either.",
      ),
    priceMinWholeUnits: WholeUnits.nullable().describe(
      "Lowest price in whole units of the business's currency (no decimals or separators; 500000 means 500,000; a monthly amount when priceInterval is month), or null.",
    ),
    priceMaxWholeUnits: WholeUnits.nullable().describe(
      "Highest price in whole units of the business's currency (no decimals or separators; 500000 means 500,000; a monthly amount when priceInterval is month), or null.",
    ),
  };
  const add = (key: string, schema: z.ZodType) => {
    if (key in shape) throw new Error(`search_catalog input: duplicate key "${key}"`);
    shape[key] = schema;
  };
  for (const filter of spec.filters) {
    const unit = filter.unit === undefined ? "" : ` (${filter.unit})`;
    const about = `${filter.label}${unit}: ${filter.description}`;
    if (filter.kind === "range") {
      let number = filter.integer ? z.int() : z.number();
      if (filter.min !== undefined) number = number.min(filter.min);
      if (filter.max !== undefined) number = number.max(filter.max);
      add(`${filter.key}Min`, number.nullable().describe(`Minimum ${about} Null for no minimum.`));
      add(`${filter.key}Max`, number.nullable().describe(`Maximum ${about} Null for no maximum.`));
    } else if (filter.kind === "options") {
      const [first, ...rest] = filter.options ?? [];
      if (first === undefined)
        throw new Error(`search_catalog input: "${filter.key}" has no options`);
      const options = [first, ...rest] as [string, ...string[]];
      add(
        filter.key,
        z
          .array(z.enum(options))
          .min(1)
          .max(options.length)
          .nullable()
          .describe(`${about} Matches any of the given values. Null for any.`),
      );
    } else {
      add(
        filter.key,
        z
          .boolean()
          .nullable()
          .describe(`${about} True to require it, false to exclude it, null for either.`),
      );
    }
  }
  return z.strictObject(shape);
}

/** The keys every `search_catalog` input has, whatever the vertical. */
export type SearchCatalogBaseInput = {
  query: string | null;
  category: string | null;
  priceInterval: (typeof PRICE_INTERVALS)[number] | null;
  priceMinWholeUnits: number | null;
  priceMaxWholeUnits: number | null;
};
export const SEARCH_CATALOG_BASE_KEYS = [
  "query",
  "category",
  "priceInterval",
  "priceMinWholeUnits",
  "priceMaxWholeUnits",
] as const;

export const SearchCatalogOutput = z.strictObject({
  /** Matches before the result cap. */
  total: z.int().min(0),
  items: z
    .array(z.strictObject({ handle: CitationHandle, card: CatalogCard }))
    .max(LIMITS.catalogResults),
});
export type SearchCatalogOutput = z.infer<typeof SearchCatalogOutput>;

export const SearchCatalogModelOutput = z.strictObject({
  total: z.int().min(0),
  items: z
    .array(
      z.strictObject({
        /** Cite as `[[handle]]`; pass as `itemRef` to book a visit for this listing. */
        handle: CitationHandle,
        title: singleLine(120),
        category: Slug,
        /** Formatted in the tenant's locale and currency, e.g. `$525,000` or `$3,200/mo`. */
        price: singleLine(40),
        location: singleLine(80).nullable(),
        /** The card fields, formatted, e.g. `3 bd · 2 ba · 1,450 sq ft`. */
        facts: singleLine(160),
        highlights: z.array(singleLine(80)).max(3),
        summary: singleLine(280),
      }),
    )
    .max(LIMITS.catalogResults),
});

// ── check_availability (D2: the server resolves dates) ────────────────────────────────────────

export const CheckAvailabilityInput = z
  .strictObject({
    serviceKey: Slug.describe(
      "The key of the service to book, from the services in your instructions.",
    ),
    when: singleLine(60).describe(
      "The visitor's own words about timing, copied as written (e.g. 'next Tuesday afternoon'); 'soonest' if they gave none. The server resolves it in the business's time zone.",
    ),
    fromDate: LlmLocalDate.nullable().describe(
      "Only when the visitor named an exact date: the first day to search, YYYY-MM-DD. Otherwise null.",
    ),
    toDate: LlmLocalDate.nullable().describe(
      "Only when the visitor named an exact date range: the last day to search, YYYY-MM-DD. Otherwise null.",
    ),
    resourceKey: Slug.nullable().describe(
      "The key of a specific team member, only if the visitor asked for one. Otherwise null.",
    ),
  })
  .refine(
    (input) =>
      input.fromDate === null ||
      input.toDate === null ||
      daysBetween(input.fromDate, input.toDate) >= 0,
    { message: "toDate must not be before fromDate", path: ["toDate"] },
  );
export type CheckAvailabilityInput = z.infer<typeof CheckAvailabilityInput>;

const availabilityRejection = z.strictObject({
  status: z.literal("rejected"),
  code: z.enum(["UNKNOWN_SERVICE", "UNKNOWN_RESOURCE", "OUTSIDE_HORIZON"]),
  message,
});

const clarification = z.strictObject({
  status: z.literal("needs_clarification"),
  question: message,
  options: z.array(singleLine(60)).max(4),
});

export const CheckAvailabilityOutput = z.discriminatedUnion("status", [
  z.strictObject({
    status: z.literal("ok"),
    timeZone: TimeZone,
    from: LocalDate,
    to: LocalDate,
    /** Empty when nothing is free in the range. */
    slots: z.array(SlotOffer).max(LIMITS.slotsPerResult),
  }),
  clarification,
  availabilityRejection,
]);
export type CheckAvailabilityOutput = z.infer<typeof CheckAvailabilityOutput>;

export const CheckAvailabilityModelOutput = z.discriminatedUnion("status", [
  z.strictObject({
    status: z.literal("ok"),
    /** The resolved range, formatted, e.g. `Tue, Mar 10 – Mon, Mar 16`. */
    range: singleLine(80),
    slots: z.array(modelSlot).max(LIMITS.slotsPerResult),
  }),
  clarification,
  availabilityRejection,
]);

// ── Writes: book, reschedule, cancel (each needs the visitor's approval click) ───────────────

const slotTaken = z.strictObject({
  status: z.literal("slot_taken"),
  /** The nearest free slots for the same service and resource. */
  alternatives: z.array(SlotOffer).max(LIMITS.slotAlternatives),
});
const modelSlotTaken = z.strictObject({
  status: z.literal("slot_taken"),
  alternatives: z.array(modelSlot).max(LIMITS.slotAlternatives),
});
const writeRejection = z.strictObject({
  status: z.literal("rejected"),
  code: z.enum(["SLOT_TOKEN_INVALID", "SLOT_TOKEN_EXPIRED", "ITEM_REF_INVALID", "STALE_VERSION"]),
  message,
});
/** No booking matches this reference and email (the same answer whether or not it exists). */
const notFound = z.strictObject({ status: z.literal("not_found") });
const alreadyCancelled = z.strictObject({ status: z.literal("already_cancelled") });

export const BookAppointmentInput = z.strictObject({
  slotToken: SlotToken.describe(
    "The slotToken of the slot the visitor chose, copied exactly from check_availability.",
  ),
  name: PersonName.describe("The visitor's full name."),
  email: LlmEmail.describe("The visitor's email address."),
  phone: Phone.nullable().describe("The visitor's phone number as written, or null if not given."),
  itemRef: CitationHandle.nullable().describe(
    "The handle of the listing this appointment is about, from search_catalog, or null.",
  ),
});
export type BookAppointmentInput = z.infer<typeof BookAppointmentInput>;

export const BookAppointmentOutput = z.discriminatedUnion("status", [
  z.strictObject({ status: z.literal("confirmed"), booking: Booking }),
  slotTaken,
  writeRejection,
]);
export type BookAppointmentOutput = z.infer<typeof BookAppointmentOutput>;

export const BookAppointmentModelOutput = z.discriminatedUnion("status", [
  z.strictObject({ status: z.literal("confirmed"), booking: modelBooking }),
  modelSlotTaken,
  writeRejection,
]);

const ownership = {
  refCode: RefCode.describe("The booking reference the visitor gave, e.g. CF-7K3M9Q."),
  email: LlmEmail.describe("The email address the booking was made with."),
};

export const RescheduleBookingInput = z.strictObject({
  ...ownership,
  slotToken: SlotToken.describe(
    "The slotToken of the new slot, copied exactly from check_availability.",
  ),
});
export type RescheduleBookingInput = z.infer<typeof RescheduleBookingInput>;

export const RescheduleBookingOutput = z.discriminatedUnion("status", [
  z.strictObject({ status: z.literal("rescheduled"), booking: Booking }),
  slotTaken,
  notFound,
  alreadyCancelled,
  writeRejection,
]);
export type RescheduleBookingOutput = z.infer<typeof RescheduleBookingOutput>;

export const RescheduleBookingModelOutput = z.discriminatedUnion("status", [
  z.strictObject({ status: z.literal("rescheduled"), booking: modelBooking }),
  modelSlotTaken,
  notFound,
  alreadyCancelled,
  writeRejection,
]);

export const CancelBookingInput = z.strictObject(ownership);
export type CancelBookingInput = z.infer<typeof CancelBookingInput>;

export const CancelBookingOutput = z.discriminatedUnion("status", [
  z.strictObject({ status: z.literal("cancelled"), booking: Booking }),
  notFound,
  alreadyCancelled,
]);
export type CancelBookingOutput = z.infer<typeof CancelBookingOutput>;

export const CancelBookingModelOutput = z.discriminatedUnion("status", [
  z.strictObject({ status: z.literal("cancelled"), booking: modelBooking }),
  notFound,
  alreadyCancelled,
]);

// ── Registry ──────────────────────────────────────────────────────────────────────────────────

type ToolContract = {
  input: z.ZodType | ((spec: CatalogSearchSpec) => z.ZodType);
  output: z.ZodType;
  modelOutput: z.ZodType;
};

/** Every tool's contracts, keyed by tool name (approval policy: `TOOL_APPROVAL` in `values.ts`). */
export const TOOL_CONTRACTS = {
  search_knowledge_base: {
    input: SearchKnowledgeBaseInput,
    output: SearchKnowledgeBaseOutput,
    modelOutput: SearchKnowledgeBaseModelOutput,
  },
  search_catalog: {
    input: searchCatalogInput,
    output: SearchCatalogOutput,
    modelOutput: SearchCatalogModelOutput,
  },
  check_availability: {
    input: CheckAvailabilityInput,
    output: CheckAvailabilityOutput,
    modelOutput: CheckAvailabilityModelOutput,
  },
  book_appointment: {
    input: BookAppointmentInput,
    output: BookAppointmentOutput,
    modelOutput: BookAppointmentModelOutput,
  },
  reschedule_booking: {
    input: RescheduleBookingInput,
    output: RescheduleBookingOutput,
    modelOutput: RescheduleBookingModelOutput,
  },
  cancel_booking: {
    input: CancelBookingInput,
    output: CancelBookingOutput,
    modelOutput: CancelBookingModelOutput,
  },
} as const satisfies Record<(typeof TOOL_NAMES)[number], ToolContract>;
