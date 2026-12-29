import type { EvalRunSummary, InsightsDay, InsightsWindow } from "@orvix-ai-crm/contracts";

/**
 * The Insights page's words, numbers and dates (design-system §14; ADR-0022 §15–§16): everything in
 * the brand's locale, built from `Intl` only, and pure, so node tests pin it. Days arrive as
 * `YYYY-MM-DD` in the business's zone and are formatted on a UTC date, so no zone can shift them; a
 * test run is an instant and is dated in the business's zone too.
 */

export const WINDOW_DAYS: Readonly<Record<InsightsWindow, number>> = { "7d": 7, "30d": 30 };

export interface Numbers {
  /** "1,204" */
  count: (n: number) => string;
  /** "2.7 sec", in a tile. */
  seconds: (ms: number) => string;
  /** "2.7 seconds", in a sentence and for screen readers. */
  secondsLong: (ms: number) => string;
  /** "2.7s", where there's no room. */
  secondsShort: (ms: number) => string;
  /** "6s": a round number on the axis. */
  secondsAxis: (ms: number) => string;
  /** "87%" */
  percent: (share: number) => string;
}

export function numbersOf(locale: string): Numbers {
  const nf = (options: Intl.NumberFormatOptions) => new Intl.NumberFormat(locale, options);
  const unit = (unitDisplay: "short" | "long" | "narrow", digits: number) =>
    nf({
      style: "unit",
      unit: "second",
      unitDisplay,
      minimumFractionDigits: digits,
      maximumFractionDigits: 1,
    });
  const count = nf({ maximumFractionDigits: 0 });
  const [short, long, narrow, axis] = [
    unit("short", 1),
    unit("long", 1),
    unit("narrow", 1),
    unit("narrow", 0),
  ];
  const percent = nf({ style: "percent", maximumFractionDigits: 0 });
  return {
    count: (n) => count.format(n),
    seconds: (ms) => short.format(ms / 1000),
    secondsLong: (ms) => long.format(ms / 1000),
    secondsShort: (ms) => narrow.format(ms / 1000),
    secondsAxis: (ms) => axis.format(ms / 1000),
    percent: (share) => percent.format(share),
  };
}

const utc = (day: string) => new Date(`${day}T12:00:00Z`);

export interface Dates {
  /** "Thu, Dec 24" */
  day: (day: string) => string;
  /** "Dec 24" */
  shortDay: (day: string) => string;
  /** "Thu" */
  weekday: (day: string) => string;
  /** "24" */
  dayOfMonth: (day: string) => string;
}

export function datesOf(locale: string): Dates {
  const f = (options: Intl.DateTimeFormatOptions) => {
    const format = new Intl.DateTimeFormat(locale, { timeZone: "UTC", ...options });
    return (day: string) => format.format(utc(day));
  };
  return {
    day: f({ weekday: "short", month: "short", day: "numeric" }),
    shortDay: f({ month: "short", day: "numeric" }),
    weekday: f({ weekday: "short" }),
    dayOfMonth: f({ day: "numeric" }),
  };
}

/** One place on a chart's time axis. */
export interface Point {
  key: string;
  /** Under the plot, on one or two lines: "Thu" over "24", or "Dec 24". */
  tick: readonly [string, string];
  /** In the line above the plot, in the table and for screen readers. */
  name: string;
  /** Still running: today so far. */
  open: boolean;
}

/** The days of a window; the last one is today. */
export function dayPoints(days: readonly InsightsDay[], locale: string): Point[] {
  const dates = datesOf(locale);
  const week = days.length <= 7;
  return days.map(({ day }, i) => {
    const open = i === days.length - 1;
    const tick: readonly [string, string] = open
      ? ["Today", ""]
      : week
        ? [dates.weekday(day), dates.dayOfMonth(day)]
        : [dates.shortDay(day), ""];
    return {
      key: day,
      tick,
      name: open ? `${dates.day(day)} (today so far)` : dates.day(day),
      open,
    };
  });
}

/** Test runs, oldest first, each dated in the business's zone. Two on one day also say when. */
export function runPoints(
  runs: readonly EvalRunSummary[],
  locale: string,
  timeZone: string,
): Point[] {
  const f = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale, { timeZone, ...options });
  const day = f({ weekday: "short", month: "short", day: "numeric" });
  const tick = f({ month: "short", day: "numeric" });
  const time = f({ hour: "numeric", minute: "2-digit" });
  const names = runs.map((run) => day.format(new Date(run.startedAt)));
  return runs.map((run, i) => {
    const at = new Date(run.startedAt);
    const twice = names.filter((name) => name === names[i]).length > 1;
    const name = names[i] ?? "";
    return {
      key: run.id,
      tick: [tick.format(at), ""],
      name: twice ? `${name}, ${time.format(at)}` : name,
      open: false,
    };
  });
}

/** Steps the axes may use; a chart shows three of them above zero. */
export const COUNT_STEPS = [
  1, 2, 3, 4, 5, 6, 8, 10, 15, 20, 25, 30, 40, 50, 75, 100, 150, 200, 250, 500, 1000,
];
export const MS_STEPS = [
  500, 1000, 2000, 3000, 4000, 5000, 10_000, 15_000, 20_000, 30_000, 60_000, 200_000,
];

export function stepFor(peak: number, steps: readonly number[]): number {
  return steps.find((step) => step * 3 >= peak) ?? Math.ceil(peak / 3);
}

/**
 * An SVG path through the values, in a 100 × 100 box (0 at the bottom). A `null` lifts the pen, so
 * nothing is ever drawn across a day with nothing to say.
 */
export function linePath(values: readonly (number | null)[], top: number): string {
  let out = "";
  let down = false;
  values.forEach((value, i) => {
    if (value !== null) {
      const x = ((i + 0.5) / values.length) * 100;
      const y = 100 - (value / top) * 100;
      out += `${down ? "L" : "M"}${x.toFixed(3)} ${y.toFixed(3)}`;
    }
    down = value !== null;
  });
  return out;
}

export const plural = (n: number, one: string, other: string): string => (n === 1 ? one : other);
