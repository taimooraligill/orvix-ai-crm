import type { AttributeValue, LeadCard } from "@orvix-ai-crm/contracts";
import type { OrvixBrand } from "../shell/brand-types";
import { term } from "../shell/brands";
import type { QualificationFieldSpec } from "./qualification-spec";
import type { LeadSource, LeadStage, LeadUrgency } from "./search";

/**
 * Display strings for the pipeline (design-system §11 "Pipeline"): the brand's vocabulary and
 * stage labels, `Intl` for money, numbers and times in the brand's locale, no brand literals
 * (ADR-0012 §5). Pure, so node tests pin them.
 */

const lower = (brand: OrvixBrand, text: string) => text.toLocaleLowerCase(brand.locale);

/** The fixed stage's label in the brand's words. */
export const stageLabel = (brand: OrvixBrand, stage: LeadStage): string =>
  brand.stages?.[stage] ?? stage;

/** A name to show for a lead: the name, else the email, else "Unnamed client". */
export function leadName(brand: OrvixBrand, card: Pick<LeadCard, "name" | "email">): string {
  return card.name ?? card.email ?? `Unnamed ${lower(brand, term(brand, "lead", 1))}`;
}

/** The lead noun in lower case, e.g. "clients" (plural by `count`). */
export const leadNoun = (brand: OrvixBrand, count = 2): string =>
  lower(brand, term(brand, "lead", count));

export function countLabel(brand: OrvixBrand, count: number, more: boolean): string {
  return `${count}${more ? " or more" : ""} ${lower(brand, term(brand, "lead", count))}`;
}

const money = new Map<string, Intl.NumberFormat>();
function moneyFormat(locale: string, currency: string, compact: boolean): Intl.NumberFormat {
  const key = `${locale} ${currency} ${compact}`;
  let format = money.get(key);
  if (format === undefined) {
    format = new Intl.NumberFormat(locale, {
      style: "currency",
      currency,
      // Explicit on both ends: ICU versions differ on currency defaults ("$1.00M" vs "$1M").
      minimumFractionDigits: 0,
      maximumFractionDigits: compact ? 2 : 0,
      ...(compact ? { notation: "compact" as const } : {}),
    });
    money.set(key, format);
  }
  return format;
}

/**
 * The budget: compact for a purchase ("$1M–$1.25M"), whole units "a month" for rent
 * ("$2,800–$3,200 a month"); "From …" or "Up to …" when one end is open; `null` with none.
 */
export function budgetLabel(
  brand: OrvixBrand,
  card: Pick<LeadCard, "budgetMinCents" | "budgetMaxCents" | "budgetInterval" | "currency">,
): string | null {
  const { budgetMinCents: min, budgetMaxCents: max } = card;
  if (min === null && max === null) return null;
  const monthly = card.budgetInterval === "month";
  const format = moneyFormat(brand.locale, card.currency, !monthly);
  const units = (cents: number) => cents / 100;
  const text =
    min !== null && max !== null
      ? min === max
        ? format.format(units(min))
        : format.formatRange(units(min), units(max))
      : min !== null
        ? `From ${format.format(units(min))}`
        : `Up to ${format.format(units(max as number))}`;
  return monthly ? `${text} a month` : text;
}

export const URGENCY_LABELS: Record<LeadUrgency, string> = {
  high: "High urgency",
  med: "Medium urgency",
  low: "Low urgency",
};
export const URGENCY_OPTION_LABELS: Record<LeadUrgency, string> = {
  high: "High",
  med: "Medium",
  low: "Low",
};

/** Where a lead came from, in plain words. */
export function sourceLabel(source: LeadSource): string {
  switch (source) {
    case "agent":
      return "Via the assistant";
    case "widget":
      return "Via the booking widget";
    case "admin":
      return "Added by hand";
    default:
      return "Demo data";
  }
}
export const SOURCE_OPTION_LABELS: Record<LeadSource, string> = {
  agent: "Assistant",
  widget: "Booking widget",
  admin: "Added by hand",
  seed: "Demo data",
};

export const scoreLabel = (score: number | null): string | null =>
  score === null ? null : `Score ${score}`;

/** "Showing Thu, Dec 10 · 2:00 PM EST" from the server's own slot label. */
export function nextBookingLabel(brand: OrvixBrand, card: Pick<LeadCard, "nextBooking">): string {
  return card.nextBooking === null ? "" : `${term(brand, "booking", 1)} ${card.nextBooking.label}`;
}

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["year", 365 * 86_400_000],
  ["month", 30 * 86_400_000],
  ["week", 7 * 86_400_000],
  ["day", 86_400_000],
  ["hour", 3_600_000],
  ["minute", 60_000],
];

/** "2 hr. ago", "yesterday", "just now" (`Intl.RelativeTimeFormat`, short). */
export function relativeTime(locale: string, iso: string, now: number): string {
  const diff = Date.parse(iso) - now;
  const format = new Intl.RelativeTimeFormat(locale, { numeric: "auto", style: "short" });
  for (const [unit, ms] of UNITS) {
    if (Math.abs(diff) >= ms) return format.format(Math.round(diff / ms), unit);
  }
  return format.format(0, "minute");
}

/** A date and time in the brand's locale (for `title` attributes and the drawer). */
export function absoluteTime(locale: string, iso: string, timeZone?: string): string {
  return new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
    ...(timeZone ? { timeZone } : {}),
  }).format(Date.parse(iso));
}

/** A qualification value as the drawer shows it; `null` when unknown ("Not stated"). */
export function qualificationValue(
  locale: string,
  field: QualificationFieldSpec,
  value: AttributeValue | null | undefined,
): string | null {
  if (value === null || value === undefined) return null;
  switch (field.type) {
    case "boolean":
      return value === true ? "Yes" : value === false ? "No" : null;
    case "integer":
    case "number": {
      if (typeof value !== "number") return null;
      const text = new Intl.NumberFormat(locale).format(value);
      return field.unit ? `${text} ${field.unit}` : text;
    }
    case "enum":
      return typeof value === "string"
        ? (field.options.find((o) => o.value === value)?.label ?? value)
        : null;
    case "multiEnum": {
      if (!Array.isArray(value) || value.length === 0) return null;
      const labels = value.map((v) => field.options.find((o) => o.value === v)?.label ?? String(v));
      return new Intl.ListFormat(locale, { type: "conjunction" }).format(labels);
    }
    case "date": {
      if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
      // A calendar date: format it at noon UTC so no zone moves it to another day.
      return new Intl.DateTimeFormat(locale, { dateStyle: "long", timeZone: "UTC" }).format(
        Date.parse(`${value}T12:00:00Z`),
      );
    }
    default:
      return typeof value === "string" && value.trim() !== "" ? value : null;
  }
}
