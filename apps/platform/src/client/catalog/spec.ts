import type { VerticalConfig } from "@orvix-ai-crm/config";
import type { CountNoun } from "../landing/format";

/**
 * The vertical's catalog spec as the catalog page and its editor need it (ADR-0020 U1): the
 * currency and locale, the categories, every attribute's field spec (labels, units, limits,
 * options), the card and filter fields and the interval labels (ADR-0013 "Revision 1.10").
 * Built at build time into the lazy `virtual:orvix-catalog` module, so the first load and the
 * landing page never carry it and client code never imports a vertical config. DOM-free: the
 * theme plugin imports it in Node. Descriptions (written for the LLM) stay out.
 */

interface Base {
  key: string;
  label: string;
  /** The item may omit this value; otherwise it is required. */
  optional: boolean;
}

export type CatalogFieldSpec =
  | (Base & { type: "text"; maxLength: number })
  | (Base & {
      type: "integer" | "number";
      min: number;
      max: number;
      unit?: string;
      countNoun?: CountNoun;
    })
  | (Base & { type: "boolean" | "date" })
  | (Base & { type: "enum"; options: { value: string; label: string }[] })
  | (Base & { type: "multiEnum"; options: { value: string; label: string }[]; maxItems: number });

export interface CatalogSpec {
  locale: string;
  currency: string;
  categories: { key: string; label: string }[];
  attributes: CatalogFieldSpec[];
  cardFields: string[];
  /** `price` or attribute keys. */
  filterFields: string[];
  priceIntervals: { one_time: string; month: string };
}

/** The vertical's catalog spec (build time). */
export function catalogSpecOf(config: VerticalConfig): CatalogSpec {
  return {
    locale: config.locale,
    currency: config.currency,
    categories: config.catalog.categories.map((c) => ({ key: c.key, label: c.label })),
    attributes: config.catalog.attributes.map((field): CatalogFieldSpec => {
      const base = { key: field.key, label: field.label, optional: field.optional === true };
      switch (field.type) {
        case "text":
          return { ...base, type: "text", maxLength: field.maxLength };
        case "integer":
        case "number":
          return {
            ...base,
            type: field.type,
            min: field.min,
            max: field.max,
            ...(field.unit ? { unit: field.unit } : {}),
            ...(field.countNoun ? { countNoun: field.countNoun } : {}),
          };
        case "enum":
          return {
            ...base,
            type: "enum",
            options: field.options.map((o) => ({ value: o.value, label: o.label })),
          };
        case "multiEnum":
          return {
            ...base,
            type: "multiEnum",
            options: field.options.map((o) => ({ value: o.value, label: o.label })),
            maxItems: field.maxItems,
          };
        default:
          return { ...base, type: field.type };
      }
    }),
    cardFields: [...config.catalog.cardFields],
    filterFields: [...config.catalog.filterFields],
    priceIntervals: { ...config.catalog.priceIntervals },
  };
}

export const fieldOf = (spec: CatalogSpec, key: string): CatalogFieldSpec | undefined =>
  spec.attributes.find((field) => field.key === key);
