/**
 * Display strings for the landing showcase, formatted once at build time (`plugins/theme-data.ts`)
 * and shipped as data, so the prerendered page and the client render the same characters whatever
 * `Intl` data the browser has (ADR-0017 "Revision 1.7": hydration must match). Pure.
 */

export function priceLabel(
  price: number,
  interval: "one_time" | "month" | "week" | "day" | "hour" | (string & {}),
  locale: string,
  currency: string,
): string {
  const money = new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(price);
  const per: Record<string, string> = {
    month: "per month",
    week: "per week",
    day: "per day",
    hour: "per hour",
  };
  return per[interval] ? `${money} ${per[interval]}` : money;
}

/** A noun in the plural forms its locale uses (`other` always), as config carries them. */
export type CountNoun = Partial<Record<"zero" | "one" | "two" | "few" | "many", string>> & {
  other: string;
};

/**
 * One fact on a listing card, the same on the landing page, in the chat and in the catalog
 * (1.10a): a text or option value as is; a number with its unit ("1,850 sq ft"); a count with its
 * noun in the right plural form ("1 bedroom", "2.5 bathrooms"); otherwise the label first
 * ("Year built 1962"), which reads right at any count.
 */
export function factLabel(
  fact: { label: string; value: number | string; unit?: string; countNoun?: CountNoun },
  locale: string,
): string {
  if (typeof fact.value === "string") return fact.value;
  const value = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(fact.value);
  if (fact.unit) return `${value} ${fact.unit}`;
  if (fact.countNoun) {
    const form = new Intl.PluralRules(locale).select(fact.value);
    const noun = (form === "other" ? undefined : fact.countNoun[form]) ?? fact.countNoun.other;
    return `${value} ${noun}`;
  }
  // Label first ("Year built 1962", "Floor 12"): group digits only from five on, so a year never
  // reads "1,962"; larger values still group ("Lot 12,500").
  const plain = new Intl.NumberFormat(locale, { maximumFractionDigits: 1, useGrouping: "min2" });
  return `${fact.label} ${plain.format(fact.value)}`;
}

/** `HH:MM` → the locale's time of day ("3:00 PM" in `en-US`), with no date or zone involved. */
export function timeLabel(time: string, locale: string): string {
  const [hours, minutes] = time.split(":").map(Number);
  return new Intl.DateTimeFormat(locale, {
    hour: "numeric",
    minute: "2-digit",
    timeZone: "UTC",
  }).format(Date.UTC(2000, 0, 1, hours ?? 0, minutes ?? 0));
}
