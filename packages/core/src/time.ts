/**
 * Wall-clock time in IANA zones, without a date library (ADR-0015, U6). Pure: `Intl` only, no IO.
 *
 * Used by the fixture materializer (1.4) and the slot engine (2.4). Days are `YYYY-MM-DD`
 * strings and times `HH:MM` (24-hour), matching the contracts' `LocalDate` and `TimeOfDay`.
 * Instants are epoch milliseconds; callers format them with `new Date(ms).toISOString()`.
 */

const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;

/** ISO weekday keys, Monday first (the contracts' `WEEKDAYS`). */
export const WEEKDAY_KEYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
export type WeekdayKey = (typeof WEEKDAY_KEYS)[number];

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(zone: string): Intl.DateTimeFormat {
  let formatter = formatters.get(zone);
  if (formatter === undefined) {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone: zone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    formatters.set(zone, formatter);
  }
  return formatter;
}

export interface WallTime {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

/** The wall-clock reading of an instant in `zone`. */
export function wallTimeOf(epochMs: number, zone: string): WallTime {
  const parts: Record<string, number> = {};
  for (const part of formatterFor(zone).formatToParts(new Date(epochMs))) {
    if (part.type !== "literal") parts[part.type] = Number(part.value);
  }
  const { year, month, day, hour, minute, second } = parts;
  if (
    year === undefined ||
    month === undefined ||
    day === undefined ||
    hour === undefined ||
    minute === undefined ||
    second === undefined
  ) {
    throw new Error(`could not read the wall time in ${zone}`);
  }
  return { year, month, day, hour, minute, second };
}

/** The wall clock as if it were UTC, in milliseconds (for offset arithmetic). */
function wallAsUtc(wall: WallTime): number {
  return Date.UTC(wall.year, wall.month - 1, wall.day, wall.hour, wall.minute, wall.second);
}

/** The zone's UTC offset at an instant, in milliseconds (EST is −18,000,000). */
export function zoneOffsetMs(epochMs: number, zone: string): number {
  const whole = Math.floor(epochMs / 1000) * 1000;
  return wallAsUtc(wallTimeOf(whole, zone)) - whole;
}

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;

function parseDate(date: string): [number, number, number] {
  const match = DATE.exec(date);
  if (match === null) throw new Error(`"${date}" is not a YYYY-MM-DD date`);
  const [, y, m, d] = match.map(Number) as [number, number, number, number];
  const check = new Date(Date.UTC(y, m - 1, d));
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) {
    throw new Error(`"${date}" is not a real calendar date`);
  }
  return [y, m, d];
}

function parseTime(time: string): [number, number] {
  const match = TIME.exec(time);
  if (match === null) throw new Error(`"${time}" is not a 24-hour HH:MM time`);
  return [Number(match[1]), Number(match[2])];
}

/**
 * The instant at which `zone` shows `date` `time`. DST is resolved like Temporal's
 * `"compatible"` option: a time skipped by a spring-forward gap moves forward by the gap
 * (02:30 → 03:30 EDT), and a time repeated by a fall-back overlap takes the earlier instant.
 */
export function zonedTimeToEpochMs(date: string, time: string, zone: string): number {
  const [y, m, d] = parseDate(date);
  const [hour, minute] = parseTime(time);
  const wall = Date.UTC(y, m - 1, d, hour, minute);
  // Real zones change offset at most once in any 48 hours, so these two offsets cover every case.
  const before = zoneOffsetMs(wall - DAY_MS, zone);
  const after = zoneOffsetMs(wall + DAY_MS, zone);
  const matches = [wall - before, wall - after].filter(
    (candidate) => wallAsUtc(wallTimeOf(candidate, zone)) === wall,
  );
  if (matches.length > 0) return Math.min(...matches);
  // In a gap: keep the offset from before the transition, which lands after the gap.
  return wall - before;
}

/** The calendar day an instant falls on in `zone`, as `YYYY-MM-DD`. */
export function localDateOf(epochMs: number, zone: string): string {
  const { year, month, day } = wallTimeOf(epochMs, zone);
  return `${String(year).padStart(4, "0")}-${pad2(month)}-${pad2(day)}`;
}

/** The wall-clock time an instant shows in `zone`, as `HH:MM`. */
export function localTimeOf(epochMs: number, zone: string): string {
  const { hour, minute } = wallTimeOf(epochMs, zone);
  return `${pad2(hour)}:${pad2(minute)}`;
}

/** `date` plus `days` calendar days (negative to go back). */
export function addDays(date: string, days: number): string {
  const [y, m, d] = parseDate(date);
  const next = new Date(Date.UTC(y, m - 1, d) + days * DAY_MS);
  return next.toISOString().slice(0, 10);
}

/** The ISO weekday of a calendar day (no zone needed: a date is already local). */
export function weekdayOf(date: string): WeekdayKey {
  const [y, m, d] = parseDate(date);
  const sundayFirst = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return WEEKDAY_KEYS[(sundayFirst + 6) % 7] as WeekdayKey;
}

/** Minutes since midnight for an `HH:MM` time. */
export function minutesOfDay(time: string): number {
  const [hour, minute] = parseTime(time);
  return hour * 60 + minute;
}

/** `HH:MM` for minutes since midnight (0–1439). */
export function timeOfMinutes(minutes: number): string {
  if (!Number.isInteger(minutes) || minutes < 0 || minutes >= 1440) {
    throw new Error(`${minutes} is not a minute of the day`);
  }
  return `${pad2(Math.floor(minutes / 60))}:${pad2(minutes % 60)}`;
}

/** Whole minutes from `fromMs` to `toMs`. */
export function minutesBetween(fromMs: number, toMs: number): number {
  return Math.round((toMs - fromMs) / MINUTE_MS);
}

/**
 * The instants a calendar day spans in `zone`: `[start, end)` from its midnight to the next day's
 * (1.11, ADR-0021). A day with a clock change is 23 or 25 hours long (Lord Howe: 23.5 or 24.5); a
 * midnight skipped by a gap starts the day at the first instant after it.
 */
export function dayBoundsMs(date: string, zone: string): [number, number] {
  return [
    zonedTimeToEpochMs(date, "00:00", zone),
    zonedTimeToEpochMs(addDays(date, 1), "00:00", zone),
  ];
}

/** How many minutes the day really lasts in `zone` (1440 unless the clocks change that day). */
export function dayLengthMinutes(date: string, zone: string): number {
  const [start, end] = dayBoundsMs(date, zone);
  return Math.round((end - start) / MINUTE_MS);
}

/**
 * Where an instant sits on its day's wall clock in `zone`, in minutes since midnight (seconds as
 * a fraction). Calendars place items by this, so a 9 AM showing sits at 9 AM on either side of a
 * clock change; the two passes through a repeated hour share their places.
 */
export function wallMinutesOf(epochMs: number, zone: string): number {
  const { hour, minute, second } = wallTimeOf(epochMs, zone);
  return hour * 60 + minute + second / 60;
}

/**
 * The first day of the week that contains `date`, for a week starting on `firstDay` (ISO numbering,
 * as `Intl.Locale#getWeekInfo()` gives it: 1 = Monday … 7 = Sunday).
 */
export function weekStartOf(date: string, firstDay: number): string {
  if (!Number.isInteger(firstDay) || firstDay < 1 || firstDay > 7) {
    throw new Error(`${firstDay} is not an ISO weekday (1–7)`);
  }
  const iso = WEEKDAY_KEYS.indexOf(weekdayOf(date)) + 1;
  return addDays(date, -((iso - firstDay + 7) % 7));
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

const labelFormatters = new Map<string, [Intl.DateTimeFormat, Intl.DateTimeFormat]>();

/**
 * A slot or booking label in the tenant's zone and locale, e.g. `Tue, Mar 10 · 2:00 – 2:30 PM EDT`
 * (the contracts' `SlotOffer.label`; ADR-0014: labels are formatted on the server).
 */
export function formatTimeRangeLabel(
  startMs: number,
  endMs: number,
  zone: string,
  locale: string,
): string {
  const cacheKey = `${locale} ${zone}`;
  let pair = labelFormatters.get(cacheKey);
  if (pair === undefined) {
    pair = [
      new Intl.DateTimeFormat(locale, {
        timeZone: zone,
        weekday: "short",
        month: "short",
        day: "numeric",
      }),
      new Intl.DateTimeFormat(locale, {
        timeZone: zone,
        hour: "numeric",
        minute: "2-digit",
        timeZoneName: "short",
      }),
    ];
    labelFormatters.set(cacheKey, pair);
  }
  const [day, time] = pair;
  return `${day.format(startMs)} · ${time.formatRange(startMs, endMs)}`;
}
