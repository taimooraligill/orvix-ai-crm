import type { CatalogCard } from "@orvix-ai-crm/contracts";
import type { CardFieldSpec, CardSpec } from "../chat/card-spec";
import { cardFactLabels, majorUnits } from "../chat/format";
import { priceLabel } from "../landing/format";
import type { OrvixBrand } from "../shell/brand-types";
import { term } from "../shell/brands";
import {
  type CatalogSearch,
  minimumThresholds,
  parseRange,
  type Range,
  rangeFields,
} from "./search";
import type { CatalogFieldSpec, CatalogSpec } from "./spec";

/**
 * Display strings for the catalog page and its editor (design-system §11 "Catalog"): labels,
 * units and words from the vertical (its spec and terminology), never from app code. Pure.
 */

export const noun = (brand: OrvixBrand, count = 2) =>
  term(brand, "catalogItem", count).toLocaleLowerCase(brand.locale);

/** The card fields as the chat's property cards format them (1.8b). */
export function cardSpecOf(spec: CatalogSpec): CardSpec {
  return {
    locale: spec.locale,
    fields: spec.cardFields.flatMap((key): CardFieldSpec[] => {
      const field = spec.attributes.find((f) => f.key === key);
      if (!field) return [];
      if (field.type === "integer" || field.type === "number") {
        return [
          {
            key,
            type: field.type,
            label: field.label,
            ...(field.unit ? { unit: field.unit } : {}),
            ...(field.countNoun ? { countNoun: field.countNoun } : {}),
          },
        ];
      }
      if (field.type === "enum") {
        return [{ key, type: "enum" as const, label: field.label, options: field.options }];
      }
      if (field.type === "text") return [{ key, type: "text" as const, label: field.label }];
      return [];
    }),
  };
}

/**
 * The card's facts, by the one formatter the landing page and the chat use too (1.10a): "1 bedroom",
 * "2.5 bathrooms", "1,850 sq ft", an option's label, a text value.
 */
export function cardFacts(card: CatalogCard, spec: CatalogSpec): string[] {
  return cardFactLabels(card, cardSpecOf(spec));
}

export function cardPrice(
  card: Pick<CatalogCard, "priceCents" | "priceInterval" | "currency">,
  locale: string,
): string {
  return priceLabel(
    majorUnits(card.priceCents, card.currency, locale),
    card.priceInterval,
    locale,
    card.currency,
  );
}

export const intervalLabel = (spec: CatalogSpec, interval: "one_time" | "month") =>
  spec.priceIntervals[interval];

export const categoryLabel = (spec: CatalogSpec, key: string) =>
  spec.categories.find((c) => c.key === key)?.label ?? key;

function numberText(value: number, locale: string): string {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(value);
}

function money(value: number, spec: CatalogSpec): string {
  return new Intl.NumberFormat(spec.locale, {
    style: "currency",
    currency: spec.currency,
    maximumFractionDigits: 0,
  }).format(value);
}

/** "3+" for a minimum choice; "1,200–2,400 sq ft", "at least 1,200 sq ft", "up to 2,400 sq ft". */
export function rangeText(field: CatalogFieldSpec, range: Range, locale: string): string {
  const unit = "unit" in field && field.unit ? ` ${field.unit}` : "";
  if (minimumThresholds(field) && range.max === null && range.min !== null) {
    return `${numberText(range.min, locale)}+`;
  }
  if (range.min !== null && range.max !== null) {
    return `${numberText(range.min, locale)}–${numberText(range.max, locale)}${unit}`;
  }
  if (range.min !== null) return `at least ${numberText(range.min, locale)}${unit}`;
  return `up to ${numberText(range.max ?? 0, locale)}${unit}`;
}

export function priceRangeText(range: Range, spec: CatalogSpec): string {
  if (range.min !== null && range.max !== null) {
    return `${money(range.min, spec)}–${money(range.max, spec)}`;
  }
  if (range.min !== null) return `from ${money(range.min, spec)}`;
  return `up to ${money(range.max ?? 0, spec)}`;
}

export interface FilterChip {
  /** What removing it patches. */
  key: "q" | "category" | "interval" | "price" | `f.${string}`;
  label: string;
}

/** The applied filters as removable chips, in the filter row's order. */
export function filterChips(search: CatalogSearch, spec: CatalogSpec): FilterChip[] {
  const chips: FilterChip[] = [];
  if (search.q !== undefined) chips.push({ key: "q", label: `Search: “${search.q}”` });
  if (search.category !== undefined && spec.categories.some((c) => c.key === search.category)) {
    chips.push({ key: "category", label: categoryLabel(spec, search.category) });
  }
  if (search.interval !== undefined) {
    chips.push({ key: "interval", label: intervalLabel(spec, search.interval) });
    const price = parseRange(search.price);
    if (price) chips.push({ key: "price", label: `Price: ${priceRangeText(price, spec)}` });
  }
  for (const field of rangeFields(spec)) {
    const range = parseRange(search[`f.${field.key}`]);
    if (range) {
      chips.push({
        key: `f.${field.key}`,
        label: `${field.label}: ${rangeText(field, range, spec.locale)}`,
      });
    }
  }
  return chips;
}

/** "12 properties", "1 property", "50+ properties". */
export function countText(brand: OrvixBrand, count: number, more: boolean): string {
  const shown = more
    ? `${count.toLocaleString(brand.locale)}+`
    : count.toLocaleString(brand.locale);
  return `${shown} ${noun(brand, more ? 2 : count)}`;
}

/** A listing's date in the brand's locale ("Dec 3, 2026"). */
export function dateText(locale: string, iso: string): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(Date.parse(iso));
}

/** A listing's title for a toast: quoted, cut at about 40 characters on a word, so toasts stay short. */
export function toastTitle(title: string, max = 40): string {
  const chars = Array.from(title);
  if (chars.length <= max) return `“${title}”`;
  const cut = chars.slice(0, max).join("");
  const space = cut.lastIndexOf(" ");
  return `“${(space > max * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…”`;
}
