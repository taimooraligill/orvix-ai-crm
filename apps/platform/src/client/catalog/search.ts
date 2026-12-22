import type { CatalogFilterValue, CatalogSearchRequest } from "@orvix-ai-crm/contracts";
import { CATALOG_SORTS, LIMITS, PRICE_INTERVALS } from "@orvix-ai-crm/contracts/values";
import { cleanQuery } from "../pipeline/search";
import type { CatalogFieldSpec, CatalogSpec } from "./spec";

/**
 * `/app/catalog` search params (ADR-0020 D2, D3), checked by hand so no Zod reaches the client
 * (ADR-0014 U2). This module runs in the route tree (the first load), so it knows no vertical:
 * it checks the syntax only, and `catalogRequest` drops anything the vertical's spec doesn't
 * allow. Unknown or malformed values are dropped, never passed on; defaults stay out of the URL.
 *
 * - `view`: `table` (the grid is the default).
 * - `q`: trimmed, spaces collapsed, at most 80 characters.
 * - `category`: a slug. `interval`: `one_time` | `month` (For sale / For rent).
 * - `price`: whole units of the tenant's currency, `min..max`, `min..` or `..max`; only used once
 *   an interval is chosen (a price range compares within one interval, ADR-0014 "Revision 1.4a").
 * - `f.<fieldKey>`: one range filter per field, the same syntax (an "N+" choice is `k..`). The
 *   `f.` prefix keeps a vertical's field keys from colliding with page parameters.
 * - `sort`: `relevance` | `price_asc` | `price_desc` | `newest` (the default; `relevance` while
 *   searching). Price sorts need an interval, `relevance` a query; otherwise the default applies.
 * - `item`: the open editor, a UUID or `new`.
 */

export type PriceInterval = (typeof PRICE_INTERVALS)[number];
export type CatalogSort = (typeof CATALOG_SORTS)[number];

export interface Range {
  min: number | null;
  max: number | null;
}

export interface CatalogSearch {
  view?: "table";
  q?: string;
  category?: string;
  interval?: PriceInterval;
  /** `min..max` in whole units. */
  price?: string;
  sort?: CatalogSort;
  item?: string;
  /** `f.<fieldKey>`: `min..max`. */
  [filter: `f.${string}`]: string | undefined;
}

export type CatalogPatch = { [K in keyof CatalogSearch]?: CatalogSearch[K] | undefined };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SLUG = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const FIELD_PARAM = /^f\.([a-z][a-zA-Z0-9]{0,31})$/;
const NUMBER = "-?\\d{1,15}(?:\\.\\d{1,4})?";
const RANGE = new RegExp(`^(${NUMBER})?\\.\\.(${NUMBER})?$`);

/** `"300..600"` → `{ min: 300, max: 600 }`; `undefined` when malformed, empty or reversed. */
export function parseRange(value: unknown): Range | undefined {
  if (typeof value !== "string") return undefined;
  const m = RANGE.exec(value);
  if (!m || (m[1] === undefined && m[2] === undefined)) return undefined;
  const min = m[1] === undefined ? null : Number(m[1]);
  const max = m[2] === undefined ? null : Number(m[2]);
  if (min !== null && max !== null && min > max) return undefined;
  return { min, max };
}

export function formatRange(range: Range): string | undefined {
  if (range.min === null && range.max === null) return undefined;
  return `${range.min ?? ""}..${range.max ?? ""}`;
}

const oneOf = <T extends string>(values: readonly T[], value: unknown): T | undefined =>
  typeof value === "string" && (values as readonly string[]).includes(value)
    ? (value as T)
    : undefined;

export function parseCatalogSearch(raw: Record<string, unknown>): CatalogSearch {
  const search: CatalogSearch = {};
  if (raw.view === "table") search.view = "table";
  const q = cleanQuery(raw.q);
  if (q !== undefined) search.q = q;
  if (typeof raw.category === "string" && raw.category.length <= 40 && SLUG.test(raw.category)) {
    search.category = raw.category;
  }
  const interval = oneOf(PRICE_INTERVALS, raw.interval);
  if (interval) search.interval = interval;
  const price = parseRange(raw.price);
  if (price && (price.min ?? 0) >= 0 && (price.max ?? 0) >= 0) search.price = formatRange(price);
  const sort = oneOf(CATALOG_SORTS, raw.sort);
  if (sort && sort !== "newest") search.sort = sort;
  if (typeof raw.item === "string" && (raw.item === "new" || UUID.test(raw.item))) {
    search.item = raw.item.toLowerCase();
  }
  let filters = 0;
  for (const [key, value] of Object.entries(raw)) {
    if (!FIELD_PARAM.test(key) || filters >= LIMITS.catalogFilters) continue;
    const range = parseRange(value);
    if (range) {
      search[key as `f.${string}`] = formatRange(range);
      filters += 1;
    }
  }
  return search;
}

/** The `f.<key>` params present in a search. */
export function filterParams(search: CatalogSearch): `f.${string}`[] {
  return Object.keys(search).filter(
    (key) => FIELD_PARAM.test(key) && search[key as `f.${string}`] !== undefined,
  ) as `f.${string}`[];
}

/** Whether anything narrows the list (what "Clear filters" clears). */
export function isFiltered(search: CatalogSearch): boolean {
  return (
    search.q !== undefined ||
    search.category !== undefined ||
    search.interval !== undefined ||
    search.price !== undefined ||
    filterParams(search).length > 0
  );
}

/** "Clear filters": drops every filter and keeps view, sort (if still valid) and item. */
export function clearedPatch(search: CatalogSearch): CatalogPatch {
  const patch: CatalogPatch = {
    q: undefined,
    category: undefined,
    interval: undefined,
    price: undefined,
  };
  for (const key of filterParams(search)) patch[key] = undefined;
  if (search.sort === "price_asc" || search.sort === "price_desc" || search.sort === "relevance") {
    patch.sort = undefined;
  }
  return patch;
}

/** `previous` with `patch` applied; removed keys stay present as `undefined` (1.9a gotcha). */
export function patchSearch<T extends object>(previous: T, patch: CatalogPatch): T {
  return { ...previous, ...patch };
}

/**
 * The sort in effect: the URL's choice when it can apply, otherwise the default ("Newest", or
 * "Best match" while searching). Price sorts need an interval (owner note 1); `relevance` a query.
 */
export function effectiveSort(search: CatalogSearch): CatalogSort {
  const chosen = search.sort;
  if ((chosen === "price_asc" || chosen === "price_desc") && search.interval !== undefined) {
    return chosen;
  }
  if (chosen === "relevance" && search.q !== undefined) return "relevance";
  if (chosen === "newest") return "newest";
  return search.q !== undefined ? "relevance" : "newest";
}

/** The sorts the page offers for this search (owner note 1). */
export function availableSorts(search: CatalogSearch): CatalogSort[] {
  return CATALOG_SORTS.filter((sort) => {
    if (sort === "relevance") return search.q !== undefined;
    if (sort === "price_asc" || sort === "price_desc") return search.interval !== undefined;
    return true;
  });
}

/**
 * The "N+" rule (ADR-0020 D3, owner note 2): a range filter on an `integer` or `number` field with
 * `max − min ≤ 10` is a minimum select. Its thresholds are the whole numbers from `⌊min⌋ + 1`, at
 * most 5, never above `⌊max⌋`; choosing `k` sends `{ min: k, max: null }` (values ≥ k match).
 * Returns `undefined` for fields that get Min and Max fields instead.
 */
export function minimumThresholds(field: CatalogFieldSpec): number[] | undefined {
  if (field.type !== "integer" && field.type !== "number") return undefined;
  if (!(field.max - field.min <= 10)) return undefined;
  const first = Math.floor(field.min) + 1;
  const last = Math.min(first + 4, Math.floor(field.max));
  const thresholds: number[] = [];
  for (let k = first; k <= last; k++) thresholds.push(k);
  return thresholds.length > 0 ? thresholds : undefined;
}

/** The range filters this vertical offers, in config order (`price` is separate). */
export function rangeFields(spec: CatalogSpec): CatalogFieldSpec[] {
  return spec.filterFields.flatMap((key) => {
    if (key === "price") return [];
    const field = spec.attributes.find((f) => f.key === key);
    return field && (field.type === "integer" || field.type === "number") ? [field] : [];
  });
}

/** The range a filter param holds, if this vertical has that range filter. */
export function rangeFilterOf(search: CatalogSearch, field: CatalogFieldSpec): Range | undefined {
  return parseRange(search[`f.${field.key}`]);
}

/** Minor units per whole unit for a currency (USD 100, JPY 1). */
export function minorPerUnit(currency: string, locale: string): number {
  const digits =
    new Intl.NumberFormat(locale, { style: "currency", currency }).resolvedOptions()
      .maximumFractionDigits ?? 2;
  return 10 ** digits;
}

/** The API request for a search, with only what this vertical's spec allows. */
export function catalogRequest(
  search: CatalogSearch,
  spec: CatalogSpec,
  cursor: string | null = null,
): CatalogSearchRequest {
  const filters: Record<string, CatalogFilterValue> = {};
  for (const field of rangeFields(spec)) {
    const range = rangeFilterOf(search, field);
    if (range) filters[field.key] = { min: range.min, max: range.max };
  }
  const factor = minorPerUnit(spec.currency, spec.locale);
  const price =
    search.interval !== undefined && spec.filterFields.includes("price")
      ? parseRange(search.price)
      : undefined;
  return {
    query: search.q ?? null,
    category:
      search.category !== undefined && spec.categories.some((c) => c.key === search.category)
        ? search.category
        : null,
    priceInterval: search.interval ?? null,
    price: price
      ? {
          min: price.min === null ? null : Math.round(price.min * factor),
          max: price.max === null ? null : Math.round(price.max * factor),
        }
      : null,
    filters,
    sort: effectiveSort(search),
    includeInactive: true,
    cursor,
    limit: LIMITS.pageSize,
  };
}
