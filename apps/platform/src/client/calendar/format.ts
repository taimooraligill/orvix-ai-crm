import type { AvailabilityException, Booking, WeeklyHours } from "@orvix-ai-crm/contracts";
import { addDays, localDateOf, localTimeOf, WEEKDAY_KEYS, zoneOffsetMs } from "@orvix-ai-crm/core";
import type { CalendarSpec } from "./spec";

/**
 * The calendar's words and times (design-system §11 "Calendar", §12; ADR-0021 D8): office time in
 * the brand locale with its own 12- or 24-hour clock, built from `Intl` only. Pure, so node tests
 * pin them. Wall-clock minutes (hours, spans) are formatted on a UTC date, so no zone can shift
 * them; instants are formatted in the office's zone.
 */

export type Clock = Pick<CalendarSpec, "locale" | "hourCycle">;

const cache = new Map<string, Intl.DateTimeFormat>();
function fmt(locale: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = `${locale} ${JSON.stringify(options)}`;
  let f = cache.get(key);
  if (f === undefined) {
    f = new Intl.DateTimeFormat(locale, options);
    cache.set(key, f);
  }
  return f;
}

const timeOptions = (clock: Clock, timeZone: string): Intl.DateTimeFormatOptions => ({
  timeZone,
  hour: "numeric",
  minute: "2-digit",
  hourCycle: clock.hourCycle,
});

/** Wall-clock minutes as the locale writes them ("9:00 AM", "17:30"); 1440 reads as midnight. */
export function clockTime(clock: Clock, minutes: number): string {
  const whole = Math.round(minutes) % 1440;
  return fmt(clock.locale, timeOptions(clock, "UTC")).format(Date.UTC(2000, 0, 1, 0, whole));
}

/** `HH:MM` as the locale writes it ("9:00 AM", "17:30"). */
export function clockText(clock: Clock, time: string): string {
  return clockTime(clock, Number(time.slice(0, 2)) * 60 + Number(time.slice(3)));
}

/** An hour for the grid's gutter, as short as the locale writes it ("9 AM", "09"). */
export function clockHour(clock: Clock, minutes: number): string {
  const whole = Math.round(minutes) % 1440;
  return fmt(clock.locale, { timeZone: "UTC", hour: "numeric", hourCycle: clock.hourCycle }).format(
    Date.UTC(2000, 0, 1, 0, whole),
  );
}

/** "9:00 AM – 5:30 PM" (the locale's range, shared parts once: "2:00 – 6:00 PM"). */
export function clockRange(clock: Clock, from: number, to: number): string {
  const f = fmt(clock.locale, timeOptions(clock, "UTC"));
  if (Math.round(to) >= 1440) return `${clockTime(clock, from)} – ${clockTime(clock, to)}`;
  return f.formatRange(
    Date.UTC(2000, 0, 1, 0, Math.round(from)),
    Date.UTC(2000, 0, 1, 0, Math.round(to)),
  );
}

/** An instant's time in the office's zone ("10:00 AM"). */
export function officeTime(clock: Clock, zone: string, ms: number): string {
  return fmt(clock.locale, timeOptions(clock, zone)).format(ms);
}

/** A time as a showing writes it (1.11c): AM/PM apart, so it can give way in a narrow column. */
export interface TimeParts {
  /** "10:00", "1:00", "10 h 00": never broken over two lines. */
  clock: string;
  /** "AM", or `null` in a 24-hour locale. */
  period: string | null;
  /** The other half of the day's ("PM"), so both can keep the wider one's room. */
  otherPeriod: string | null;
  /** The locale writes AM/PM first (Korean, Traditional Chinese). */
  periodFirst: boolean;
}

export function officeTimeParts(clock: Clock, zone: string, ms: number): TimeParts {
  const partsAt = (when: number) => fmt(clock.locale, timeOptions(clock, zone)).formatToParts(when);
  const parts = partsAt(ms);
  const at = parts.findIndex((part) => part.type === "dayPeriod");
  const later = at < 0 ? undefined : partsAt(ms + 12 * 3_600_000)[at];
  const text = parts.filter((_, i) => i !== at).map((part) => part.value);
  return {
    clock: text.join("").trim(),
    period: parts[at]?.value ?? null,
    otherPeriod: later?.value ?? null,
    periodFirst: at >= 0 && at < parts.findIndex((part) => part.type === "hour"),
  };
}

/** "10:00 – 10:30 AM" in the office's zone. */
export function officeRange(clock: Clock, zone: string, start: number, end: number): string {
  return fmt(clock.locale, timeOptions(clock, zone)).formatRange(start, end);
}

const noon = (date: string) => Date.parse(`${date}T12:00:00Z`);

/** "Tuesday, December 15" (the day's heading for screen readers and the agenda). */
export function dayHeading(locale: string, date: string): string {
  return fmt(locale, { timeZone: "UTC", weekday: "long", month: "long", day: "numeric" }).format(
    noon(date),
  );
}

/** "Tue" and "15" for the grid's day header. */
export function dayShort(locale: string, date: string): { weekday: string; day: string } {
  return {
    weekday: fmt(locale, { timeZone: "UTC", weekday: "short" }).format(noon(date)),
    day: fmt(locale, { timeZone: "UTC", day: "numeric" }).format(noon(date)),
  };
}

/** The month's name ("December"), for names that spell a short day out. */
export function monthOf(locale: string, date: string): string {
  return fmt(locale, { timeZone: "UTC", month: "long" }).format(noon(date));
}

/** "Dec 20 – 26, 2026" (or across months and years as the locale writes it). */
export function weekLabel(locale: string, weekStart: string): string {
  return fmt(locale, {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
    year: "numeric",
  }).formatRange(noon(weekStart), noon(addDays(weekStart, 6)));
}

function zoneName(
  locale: string,
  zone: string,
  at: number,
  style: "longGeneric" | "shortGeneric" | "long",
): string {
  return (
    fmt(locale, { timeZone: zone, timeZoneName: style })
      .formatToParts(at)
      .find((p) => p.type === "timeZoneName")?.value ?? zone
  );
}

/** The office's zone by name: "Eastern Time (ET)". */
export function zoneLabel(locale: string, zone: string, at: number): string {
  const long = zoneName(locale, zone, at, "longGeneric");
  const short = zoneName(locale, zone, at, "shortGeneric");
  return short === long ? long : `${long} (${short})`;
}

/** "Times in Eastern Time (ET), the office's time zone." (D8). */
export const zoneLine = (locale: string, zone: string, at: number): string =>
  `Times in ${zoneLabel(locale, zone, at)}, the office's time zone.`;

/**
 * The viewer's own time for a showing, when their zone differs from the office's (D8): "Fri, Dec 11 ·
 * 8:00 PM your time (Pakistan Standard Time)". `null` when the offsets match at that moment.
 */
export function viewerLine(
  clock: Clock,
  officeZone: string,
  viewerZone: string,
  ms: number,
): string | null {
  if (viewerZone === officeZone || zoneOffsetMs(ms, viewerZone) === zoneOffsetMs(ms, officeZone)) {
    return null;
  }
  const day = fmt(clock.locale, {
    timeZone: viewerZone,
    weekday: "short",
    month: "short",
    day: "numeric",
  }).format(ms);
  const time = fmt(clock.locale, timeOptions(clock, viewerZone)).format(ms);
  return `${day} · ${time} your time (${zoneName(clock.locale, viewerZone, ms, "long")})`;
}

/** The locale's weekday names, short ("Mon"), by key. */
function weekdayNames(locale: string): Record<(typeof WEEKDAY_KEYS)[number], string> {
  // 2024-01-01 is a Monday.
  return Object.fromEntries(
    WEEKDAY_KEYS.map((key, i) => [
      key,
      fmt(locale, { timeZone: "UTC", weekday: "short" }).format(noon(addDays("2024-01-01", i))),
    ]),
  ) as Record<(typeof WEEKDAY_KEYS)[number], string>;
}

/**
 * An agent's week in a line, from the locale's first day: "Sun closed · Mon–Fri 9:00 AM – 5:30 PM ·
 * Sat 10:00 AM – 2:00 PM". Days with the same hours in a row share one entry.
 */
export function hoursSummary(clock: Clock, firstDay: number, hours: WeeklyHours): string {
  const names = weekdayNames(clock.locale);
  const order = Array.from(
    { length: 7 },
    (_, i) => WEEKDAY_KEYS[(firstDay - 1 + i) % 7] as (typeof WEEKDAY_KEYS)[number],
  );
  const text = (key: (typeof WEEKDAY_KEYS)[number]) => {
    const day = hours[key];
    return day.length === 0
      ? "closed"
      : day
          .map(([from, to]) =>
            clockRange(
              clock,
              Number(from.slice(0, 2)) * 60 + Number(from.slice(3)),
              Number(to.slice(0, 2)) * 60 + Number(to.slice(3)),
            ),
          )
          .join(", ");
  };
  const runs: { first: string; last: string; text: string }[] = [];
  for (const key of order) {
    const t = text(key);
    const run = runs.at(-1);
    if (run !== undefined && run.text === t) run.last = key;
    else runs.push({ first: key, last: key, text: t });
  }
  return runs
    .map((run) => {
      const first = names[run.first as (typeof WEEKDAY_KEYS)[number]];
      const days =
        run.first === run.last
          ? first
          : `${first}–${names[run.last as (typeof WEEKDAY_KEYS)[number]]}`;
      return `${days} ${run.text}`;
    })
    .join(" · ");
}

// ── Time off and extra hours (1.11b) ──

export const kindLabel = (kind: AvailabilityException["kind"]): string =>
  kind === "blackout" ? "Time off" : "Extra hours";

/** An exception's part of one day: "2:00 – 6:00 PM", "all day", "from 6:00 PM", "until 11:00 AM". */
export function spanText(clock: Clock, { from, to }: { from: number; to: number }): string {
  if (from <= 0 && to >= 1440) return "all day";
  if (to >= 1440) return `from ${clockTime(clock, from)}`;
  if (from <= 0) return `until ${clockTime(clock, to)}`;
  return clockRange(clock, from, to);
}

/**
 * When an exception runs, in office time: "Tue, Dec 15 · 2:00 – 6:00 PM", "Mon, Dec 21 – Wed, Dec 23 ·
 * All day", or "Sat, Mar 13, 6:00 PM – Mon, Mar 15, 11:00 AM". The year shows only when it isn't
 * `now`'s.
 */
export function exceptionWhen(
  clock: Clock,
  zone: string,
  exception: Pick<AvailabilityException, "start" | "end">,
  now: number,
): string {
  const start = Date.parse(exception.start);
  const end = Date.parse(exception.end);
  const midnight = (ms: number) => localTimeOf(ms, zone) === "00:00";
  const allDay = midnight(start) && midnight(end);
  const from = localDateOf(start, zone);
  const to = localDateOf(allDay ? end - 1 : end, zone);
  const year = localDateOf(now, zone).slice(0, 4);
  const day = (date: string) =>
    fmt(clock.locale, {
      timeZone: "UTC",
      weekday: "short",
      month: "short",
      day: "numeric",
      ...(from.startsWith(year) && to.startsWith(year) ? {} : { year: "numeric" }),
    }).format(noon(date));
  if (allDay) return `${from === to ? day(from) : `${day(from)} – ${day(to)}`} · All day`;
  if (from === to) return `${day(from)} · ${officeRange(clock, zone, start, end)}`;
  return `${day(from)}, ${officeTime(clock, zone, start)} – ${day(to)}, ${officeTime(clock, zone, end)}`;
}

/** The client's name, or "Unnamed client". */
export function clientName(booking: Booking, clientNoun: string, locale: string): string {
  return booking.lead?.name ?? `Unnamed ${clientNoun.toLocaleLowerCase(locale)}`;
}

/** "Booked by the assistant" / "on the website" / "by staff" (the booking's channel). */
export function channelLabel(channel: Booking["channel"]): string {
  return channel === "agent"
    ? "Booked by the assistant"
    : channel === "widget"
      ? "Booked on the website"
      : "Booked by staff";
}
