import type { CatalogItemCreateRequest } from "@orvix-ai-crm/contracts";
import type { PriceInterval } from "./search";
import { minorPerUnit } from "./search";
import type { CatalogFieldSpec, CatalogSpec } from "./spec";

/**
 * The listing editor's checks, written by hand from the contracts and the vertical's field specs
 * (ADR-0020 U3): the contract schemas plus `compileAttributes` would cost 31.6–38.6 KiB gzip in
 * the editor's lazy chunk. A node property test compares these checks with the real schemas in
 * both directions, with hostile input, so they can't drift. Messages are written from the field
 * spec (labels, limits, units), never from Zod's text.
 */

// ── The contracts' text rules (`singleLine`, `multiLine` in `@orvix-ai-crm/contracts`) ──

const CONTROL = /\p{Cc}/u;
const CONTROL_EXCEPT_LINE_BREAKS = /[^\P{Cc}\t\n\r]/u;
const BIDI_CONTROL = /[‪-‮⁦-⁩]/u;
const HAS_VISIBLE = /\S/u;
const SLUG = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

export type TextIssue = "blank" | "long" | "control" | "bidi";

/** Code points, as Zod's `.max()` counts them. */
export const codePoints = (text: string): number => Array.from(text).length;

/** `singleLine(max)` (or `multiLine(max)` with `multiline`): the first rule it breaks. */
export function textIssue(
  value: string,
  max: number,
  { multiline = false }: { multiline?: boolean } = {},
): TextIssue | undefined {
  if (value.length === 0) return "blank";
  if (codePoints(value) > max) return "long";
  if (!HAS_VISIBLE.test(value)) return "blank";
  if ((multiline ? CONTROL_EXCEPT_LINE_BREAKS : CONTROL).test(value)) return "control";
  if (BIDI_CONTROL.test(value)) return "bidi";
  return undefined;
}

/** `z.iso.date()`: a real calendar date as `YYYY-MM-DD`. */
export function isIsoDate(value: string): boolean {
  const m = ISO_DATE.exec(value);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (mo < 1 || mo > 12 || d < 1) return false;
  const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][mo - 1] as number;
  return d <= days;
}

export type AttributeIssue =
  | "type"
  | "text"
  | "blank"
  | "long"
  | "range"
  | "whole"
  | "option"
  | "items"
  | "repeat"
  | "date";

/**
 * One attribute value against its field spec: `compileAttributes`' value schema in config, and the
 * contract's `AttributeValue` union. Returns the first rule broken, or `undefined`.
 */
export function attributeIssue(
  field: CatalogFieldSpec,
  value: unknown,
): AttributeIssue | undefined {
  switch (field.type) {
    case "text": {
      if (typeof value !== "string") return "type";
      // `singleLine(maxLength)` in config and `singleLine(500)` in the contract (ADR-0014 1.10).
      const issue = textIssue(value, Math.min(field.maxLength, 500));
      return issue === "blank" ? "blank" : issue === "long" ? "long" : issue ? "text" : undefined;
    }
    case "number":
    case "integer":
      if (typeof value !== "number" || !Number.isFinite(value)) return "type";
      if (field.type === "integer" && !Number.isSafeInteger(value)) return "whole";
      return value < field.min || value > field.max ? "range" : undefined;
    case "boolean":
      return typeof value === "boolean" ? undefined : "type";
    case "enum":
      if (typeof value !== "string") return "type";
      return field.options.some((o) => o.value === value) ? undefined : "option";
    case "multiEnum": {
      if (!Array.isArray(value)) return "type";
      if (value.length > Math.min(field.maxItems, 20)) return "items";
      for (const item of value) {
        if (typeof item !== "string") return "type";
        if (!field.options.some((o) => o.value === item) || item.length > 40 || !SLUG.test(item)) {
          return "option";
        }
      }
      return new Set(value).size === value.length ? undefined : "repeat";
    }
    case "date":
      if (typeof value !== "string") return "type";
      return isIsoDate(value) ? undefined : "date";
  }
}

export type AttributesIssue =
  | { key: string; issue: AttributeIssue | "missing" }
  | { key: string; issue: "unknown" };

/** A whole `attributes` record: required fields present, no unknown keys, each value valid. */
export function attributesIssues(
  fields: readonly CatalogFieldSpec[],
  values: Readonly<Record<string, unknown>>,
): AttributesIssue[] {
  const issues: AttributesIssue[] = [];
  const known = new Set(fields.map((f) => f.key));
  for (const key of Object.keys(values)) {
    if (!known.has(key)) issues.push({ key, issue: "unknown" });
  }
  for (const field of fields) {
    const has = Object.hasOwn(values, field.key) && values[field.key] !== undefined;
    if (!has) {
      if (!field.optional) issues.push({ key: field.key, issue: "missing" });
      continue;
    }
    const issue = attributeIssue(field, values[field.key]);
    if (issue) issues.push({ key: field.key, issue });
  }
  return issues;
}

// ── The editor's form ───────────────────────────────────────────────────────────────────────

/** An attribute as the form holds it: field text, a switch, or a set of checkboxes. */
export type AttributeDraft = string | boolean | string[];

export interface ItemDraft {
  title: string;
  subtitle: string;
  category: string;
  /** Whole units as typed. */
  price: string;
  priceInterval: PriceInterval;
  summary: string;
  description: string;
  highlights: string[];
  attributes: Record<string, AttributeDraft>;
  active: boolean;
}

export type EditableField =
  | "title"
  | "subtitle"
  | "category"
  | "priceCents"
  | "priceInterval"
  | "summary"
  | "description"
  | "highlights"
  | "attributes"
  | "active";

export interface FormIssue {
  /** The field's form id: `title`, `price`, `highlights.2`, `attr.bedrooms`. */
  field: string;
  message: string;
}

/** Item text limits (the `CatalogItem` contract). */
export const ITEM_LIMITS = {
  title: 120,
  subtitle: 120,
  summary: 280,
  description: 4000,
  highlight: 80,
  highlights: 8,
} as const;

const TEXT_MESSAGE: Record<TextIssue, (label: string, max: number) => string> = {
  blank: (label) => `Enter ${label.toLowerCase()}`,
  long: (label, max) => `${label} must be ${max.toLocaleString("en-US")} characters or fewer`,
  control: (label) => `${label} can't contain control characters or line breaks`,
  bidi: (label) => `${label} can't contain text-direction control characters`,
};

function numberText(value: number, locale: string): string {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(value);
}

/** The message for an attribute issue, from its field spec. */
export function attributeMessage(
  field: CatalogFieldSpec,
  issue: AttributeIssue | "missing" | "unknown",
  locale: string,
): string {
  const label = field.label;
  const unit = "unit" in field && field.unit ? ` ${field.unit}` : "";
  switch (issue) {
    case "missing":
      return field.type === "enum"
        ? `Choose ${label.toLowerCase()}`
        : `Enter ${label.toLowerCase()}`;
    case "blank":
      return `Enter ${label.toLowerCase()}`;
    case "long":
      return field.type === "text"
        ? `${label} must be ${field.maxLength} characters or fewer`
        : `${label} is too long`;
    case "range":
      return "min" in field
        ? `${label} must be between ${numberText(field.min, locale)} and ${numberText(field.max, locale)}${unit}`
        : `${label} is out of range`;
    case "whole":
      return `${label} must be a whole number`;
    case "type":
      return field.type === "integer" || field.type === "number"
        ? `${label} must be a number`
        : `Check ${label.toLowerCase()}`;
    case "option":
      return `Choose a listed option for ${label.toLowerCase()}`;
    case "items":
      return field.type === "multiEnum"
        ? `Choose up to ${field.maxItems} ${label.toLowerCase()}`
        : `Check ${label.toLowerCase()}`;
    case "repeat":
      return `${label} has a repeated choice`;
    case "text":
      return `${label} can't contain line breaks, control or text-direction characters`;
    case "date":
      return `${label} must be a real date`;
    case "unknown":
      return `Check ${label.toLowerCase()}`;
  }
}

/** A typed number: digits with optional grouping commas or spaces and a `.` decimal part. */
export function parseTypedNumber(text: string): number | undefined {
  const compact = text.trim().replace(/[\s,  ]/g, "");
  if (!/^-?\d+(?:\.\d+)?$/.test(compact)) return undefined;
  return Number(compact);
}

/** A draft attribute as the API takes it (`undefined` when empty, for optional fields). */
export function attributeValue(
  field: CatalogFieldSpec,
  draft: AttributeDraft | undefined,
): unknown {
  if (draft === undefined) return undefined;
  switch (field.type) {
    case "integer":
    case "number": {
      if (typeof draft !== "string" || draft.trim() === "") return undefined;
      const value = parseTypedNumber(draft);
      return value === undefined ? Number.NaN : value;
    }
    case "text":
      return typeof draft === "string" && draft.trim() !== "" ? draft : undefined;
    case "enum":
      return typeof draft === "string" && draft !== "" ? draft : undefined;
    case "date":
      return typeof draft === "string" && draft !== "" ? draft : undefined;
    case "multiEnum":
      return Array.isArray(draft) ? draft : [];
    case "boolean":
      return typeof draft === "boolean" ? draft : undefined;
  }
}

export type DraftResult =
  | { ok: true; body: Omit<CatalogItemCreateRequest, "media" | "location"> }
  | { ok: false; issues: FormIssue[] };

/** Checks a draft and builds the request fields the editor owns (media and location excluded). */
export function checkDraft(draft: ItemDraft, spec: CatalogSpec): DraftResult {
  const issues: FormIssue[] = [];
  const text = (field: string, label: string, value: string, max: number, multiline = false) => {
    const issue = textIssue(value, max, { multiline });
    if (issue) issues.push({ field, message: TEXT_MESSAGE[issue](label, max) });
  };
  text("title", "Title", draft.title, ITEM_LIMITS.title);
  if (draft.subtitle !== "") text("subtitle", "Subtitle", draft.subtitle, ITEM_LIMITS.subtitle);
  if (!spec.categories.some((c) => c.key === draft.category)) {
    issues.push({ field: "category", message: "Choose a type" });
  }
  const factor = minorPerUnit(spec.currency, spec.locale);
  const whole = parseTypedNumber(draft.price);
  let priceCents = 0;
  if (draft.price.trim() === "") issues.push({ field: "price", message: "Enter a price" });
  else if (whole === undefined || whole < 0) {
    issues.push({ field: "price", message: "Enter the price as a number, such as 425000" });
  } else if (!Number.isInteger(whole) || !Number.isSafeInteger(whole * factor)) {
    issues.push({ field: "price", message: "Enter the price in whole units, without cents" });
  } else priceCents = whole * factor;
  text("summary", "Summary", draft.summary, ITEM_LIMITS.summary);
  text("description", "Description", draft.description, ITEM_LIMITS.description, true);
  const highlights = draft.highlights.map((h) => h.trim()).filter((h) => h !== "");
  if (highlights.length > ITEM_LIMITS.highlights) {
    issues.push({
      field: "highlights",
      message: `Keep up to ${ITEM_LIMITS.highlights} highlights`,
    });
  }
  draft.highlights.forEach((h, i) => {
    if (h.trim() !== "") text(`highlights.${i}`, `Highlight ${i + 1}`, h, ITEM_LIMITS.highlight);
  });
  const attributes: Record<string, unknown> = {};
  for (const field of spec.attributes) {
    const value = attributeValue(field, draft.attributes[field.key]);
    if (value !== undefined) attributes[field.key] = value;
  }
  for (const { key, issue } of attributesIssues(spec.attributes, attributes)) {
    const field = spec.attributes.find((f) => f.key === key);
    if (field)
      issues.push({ field: `attr.${key}`, message: attributeMessage(field, issue, spec.locale) });
  }
  if (issues.length > 0) return { ok: false, issues };
  return {
    ok: true,
    body: {
      title: draft.title,
      subtitle: draft.subtitle === "" ? null : draft.subtitle,
      category: draft.category,
      priceCents,
      priceInterval: draft.priceInterval,
      summary: draft.summary,
      description: draft.description,
      highlights,
      attributes: attributes as CatalogItemCreateRequest["attributes"],
      active: draft.active,
    },
  };
}
