import type { VerticalConfig } from "@orvix-ai-crm/config";

/**
 * The vertical's calendar spec as the calendar page needs it before its first answer (ADR-0021
 * §15): the office zone (to work out "this week"), the brand locale's first day of the week and
 * hour cycle, the slot step, lead time and horizon, and the configured opening range (the cropped
 * grid's first height, U2). Built at build time into the lazy `virtual:orvix-calendar` module, so
 * the first load and the landing page never carry it. DOM-free: the theme plugin imports it in
 * Node, where `Intl.Locale#getWeekInfo()` is missing (Node 22.14) but the `weekInfo` getter isn't,
 * so every browser gets the same first day (`getWeekInfo()` is Baseline only since July 2026).
 */
export interface CalendarSpec {
  timeZone: string;
  locale: string;
  /** ISO numbering: 1 = Monday … 7 = Sunday (en-US: 7). */
  firstDay: number;
  /** The locale's clock: `h12` / `h11` (with AM and PM) or `h23` / `h24`. */
  hourCycle: "h11" | "h12" | "h23" | "h24";
  slotStepMin: number;
  leadTimeHours: number;
  horizonDays: number;
  /** The earliest opening and the latest closing across every agent's weekly hours, in minutes. */
  openMinutes: [number, number];
}

interface WeekInfo {
  firstDay: number;
}

/** The locale's first day of the week, from `getWeekInfo()` or the older `weekInfo` getter. */
export function firstDayOf(locale: string): number {
  const tag = new Intl.Locale(locale) as Intl.Locale & {
    getWeekInfo?: () => WeekInfo;
    weekInfo?: WeekInfo;
  };
  const info = tag.getWeekInfo?.() ?? tag.weekInfo;
  const day = info?.firstDay;
  if (typeof day !== "number" || !Number.isInteger(day) || day < 1 || day > 7) {
    throw new Error(`${locale}: this runtime can't tell the first day of the week`);
  }
  return day;
}

export function hourCycleOf(locale: string): CalendarSpec["hourCycle"] {
  const cycle = new Intl.DateTimeFormat(locale, { hour: "numeric" }).resolvedOptions().hourCycle;
  return cycle === "h11" || cycle === "h23" || cycle === "h24" ? cycle : "h12";
}

const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

export function calendarSpecOf(config: VerticalConfig): CalendarSpec {
  const { booking, locale } = config;
  const weeks = [booking.weeklyHours, ...booking.resources.flatMap((r) => r.weeklyHours ?? [])];
  const intervals = weeks.flatMap((week) => Object.values(week).flat());
  const opens = intervals.map(([from]) => minutes(from));
  const closes = intervals.map(([, to]) => minutes(to));
  return {
    timeZone: booking.timezone,
    locale,
    firstDay: firstDayOf(locale),
    hourCycle: hourCycleOf(locale),
    slotStepMin: booking.slotStepMin,
    leadTimeHours: booking.leadTimeHours,
    horizonDays: booking.horizonDays,
    openMinutes: opens.length > 0 ? [Math.min(...opens), Math.max(...closes)] : [9 * 60, 17 * 60],
  };
}
