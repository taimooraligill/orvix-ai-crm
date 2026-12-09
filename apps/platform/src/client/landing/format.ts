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

export function factLabel(
  fact: { label: string; value: number | string; unit?: string },
  locale: string,
): string {
  if (typeof fact.value === "string") return fact.value;
  const value = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(fact.value);
  return fact.unit ? `${value} ${fact.unit}` : `${value} ${fact.label.toLocaleLowerCase(locale)}`;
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
