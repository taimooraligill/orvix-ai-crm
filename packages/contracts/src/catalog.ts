import * as z from "zod";
import { CatalogSort, PriceInterval, RowOrigin } from "./enums";
import {
  Currency,
  Cursor,
  FieldKey,
  Location,
  MediaImage,
  MediaVideo,
  MinorUnits,
  multiLine,
  page,
  Slug,
  singleLine,
  Uuid,
} from "./primitives";
import { Instant } from "./time";
import { LIMITS } from "./values";

/**
 * Catalog contracts (PLAN C2.1 `catalog_items`). Each listing carries a gallery, an optional
 * walkthrough clip, a display address and a rich description, so a demo vertical reads like a
 * real, operating business (owner, 2026-12-08). Vertical-specific `attributes` are checked
 * against the vertical's field list by `compileAttributes` in `@orvix-ai-crm/config`.
 */

/**
 * One attribute value: the field types of ADR-0013 (`date` is a `YYYY-MM-DD` string). Text follows
 * the wire rule for all text: one line, not blank, no control or bidi characters (1.10a, ADR-0014
 * "Revision 1.10").
 */
export const AttributeValue = z.union([
  singleLine(500),
  z.number(),
  z.boolean(),
  z.array(Slug).max(20),
]);
export type AttributeValue = z.infer<typeof AttributeValue>;

export const Attributes = z
  .record(FieldKey, AttributeValue)
  .refine((attributes) => Object.keys(attributes).length <= 24, "must have at most 24 attributes");

/** Cover image first; the gallery is shown in this order. */
export const CatalogMedia = z.strictObject({
  images: z.array(MediaImage).max(LIMITS.galleryImages),
  video: MediaVideo.nullable(),
});
export type CatalogMedia = z.infer<typeof CatalogMedia>;

const itemFields = {
  title: singleLine(120),
  subtitle: singleLine(120).nullable(),
  category: Slug,
  priceCents: MinorUnits,
  /** Sale price (`one_time`) or monthly rent or fee (`month`). */
  priceInterval: PriceInterval,
  /** A one-line teaser (C2.1 `summary`). */
  summary: singleLine(280),
  /** Plain-text paragraphs (no HTML or Markdown). Excerpts go to the LLM, never the full text. */
  description: multiLine(4000),
  highlights: z.array(singleLine(80)).max(8),
  location: Location.nullable(),
  media: CatalogMedia,
  attributes: Attributes,
  active: z.boolean(),
};

/** `GET /api/catalog/:id`: the full listing. */
export const CatalogItem = z.strictObject({
  id: Uuid,
  origin: RowOrigin,
  ...itemFields,
  currency: Currency,
  createdAt: Instant,
  updatedAt: Instant,
});
export type CatalogItem = z.infer<typeof CatalogItem>;

/** A listing card for grids, tables and search results: cover image only, no long text. */
export const CatalogCard = z.strictObject({
  id: Uuid,
  origin: RowOrigin,
  title: itemFields.title,
  subtitle: itemFields.subtitle,
  category: itemFields.category,
  priceCents: itemFields.priceCents,
  priceInterval: itemFields.priceInterval,
  currency: Currency,
  summary: itemFields.summary,
  highlights: z.array(singleLine(80)).max(3),
  /** Display line only, e.g. `Park Slope, Brooklyn, NY`. */
  locationLabel: singleLine(80).nullable(),
  coverImage: MediaImage.nullable(),
  imageCount: z.int().min(0).max(LIMITS.galleryImages),
  hasVideo: z.boolean(),
  attributes: Attributes,
  active: z.boolean(),
});
export type CatalogCard = z.infer<typeof CatalogCard>;

/** `POST /api/catalog`. The currency is the tenant's; it isn't sent. */
export const CatalogItemCreateRequest = z.strictObject(itemFields);
export type CatalogItemCreateRequest = z.infer<typeof CatalogItemCreateRequest>;

/** `PATCH /api/catalog/:id`: any subset. Editing an inherited row creates the sandbox's own copy (C2.3). */
export const CatalogItemPatchRequest = z
  .strictObject(itemFields)
  .partial()
  .refine((patch) => Object.keys(patch).length > 0, "must change at least one field");
export type CatalogItemPatchRequest = z.infer<typeof CatalogItemPatchRequest>;

// ── Filters and search (kinds from `filterKind`, ADR-0013) ────────────────────────────────────

/** `range` filters (number and integer fields, and `price` in minor units). Both ends inclusive. */
export const RangeFilter = z
  .strictObject({ min: z.number().nullable(), max: z.number().nullable() })
  .refine((range) => range.min !== null || range.max !== null, "must set min, max or both")
  .refine((range) => range.min === null || range.max === null || range.min <= range.max, {
    message: "min must not exceed max",
    path: ["max"],
  });
export type RangeFilter = z.infer<typeof RangeFilter>;

/** `options` filters (enum and multiEnum fields): match any of these values. */
export const OptionsFilter = z.strictObject({ anyOf: z.array(Slug).min(1).max(20) });
export type OptionsFilter = z.infer<typeof OptionsFilter>;

/** `toggle` filters (boolean fields). */
export const ToggleFilter = z.strictObject({ equals: z.boolean() });
export type ToggleFilter = z.infer<typeof ToggleFilter>;

export const CatalogFilterValue = z.union([RangeFilter, OptionsFilter, ToggleFilter]);
export type CatalogFilterValue = z.infer<typeof CatalogFilterValue>;

/**
 * `POST /api/catalog/search` (a body, not a query string: filters are nested). The server checks
 * each filter key and kind against the vertical's `catalog.filterFields`.
 */
export const CatalogSearchRequest = z.strictObject({
  query: singleLine(120).nullable(),
  category: Slug.nullable(),
  /** Sale listings (`one_time`), rentals (`month`) or both (`null`); price ranges compare within one interval (U1). */
  priceInterval: PriceInterval.nullable(),
  /** Minor units. */
  price: RangeFilter.nullable(),
  filters: z
    .record(FieldKey, CatalogFilterValue)
    .refine(
      (filters) => Object.keys(filters).length <= LIMITS.catalogFilters,
      `must have at most ${LIMITS.catalogFilters} filters`,
    ),
  sort: CatalogSort,
  /** Admin views only; the widget never sees inactive listings. */
  includeInactive: z.boolean(),
  cursor: Cursor.nullable(),
  limit: z.int().min(1).max(LIMITS.pageSize),
});
export type CatalogSearchRequest = z.infer<typeof CatalogSearchRequest>;

export const CatalogSearchResponse = page(CatalogCard);
export type CatalogSearchResponse = z.infer<typeof CatalogSearchResponse>;
