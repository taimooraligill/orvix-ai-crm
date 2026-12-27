import type { Resource, WeeklyHours } from "@orvix-ai-crm/contracts";
import { addDays, WEEKDAY_KEYS, type WeekdayKey } from "@orvix-ai-crm/core";
import { clockText } from "./format";
import type { CalendarSpec } from "./spec";

/**
 * The hours editor's pure parts (1.11b, ADR-0021 §18, §20, B4, B8): the draft, "Copy to other
 * days…", the checks and their words, and whether an agent's hours really changed. The contract
 * would bring Zod into the lazy editor, so `weeklyHoursProblem` mirrors it by hand; a two-way
 * property test compares it with `ResourceHoursRequest` under hostile input.
 */

export type Range = readonly [string, string];

export interface RangeDraft {
  /** A stable key for its row (never sent). */
  id: number;
  from: string | null;
  to: string | null;
}

export interface DayDraft {
  open: boolean;
  /** Kept while a day is switched off, so switching it back on brings its times back. */
  ranges: RangeDraft[];
}

export type HoursDraft = Record<WeekdayKey, DayDraft>;

export const MAX_RANGES = 4;

let nextId = 0;
export const emptyRange = (): RangeDraft => ({ id: ++nextId, from: null, to: null });

export function draftOfHours(hours: WeeklyHours): HoursDraft {
  return Object.fromEntries(
    WEEKDAY_KEYS.map((key) => [
      key,
      {
        open: hours[key].length > 0,
        ranges: hours[key].map(([from, to]) => ({ id: ++nextId, from, to })),
      },
    ]),
  ) as HoursDraft;
}

/** A day's complete ranges as they'd be sent: `[]` when it's closed, else earliest first. */
function sentRanges(day: DayDraft): [string, string][] {
  if (!day.open) return [];
  return day.ranges
    .flatMap(({ from, to }): [string, string][] =>
      from !== null && to !== null ? [[from, to]] : [],
    )
    .sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]));
}

/** The weekly hours the draft sends (sorted; checked by `checkHours` first). */
export function hoursOf(draft: HoursDraft): WeeklyHours {
  return Object.fromEntries(
    WEEKDAY_KEYS.map((key) => [key, sentRanges(draft[key])]),
  ) as WeeklyHours;
}

export function sameHours(a: WeeklyHours, b: WeeklyHours): boolean {
  return WEEKDAY_KEYS.every(
    (key) =>
      a[key].length === b[key].length &&
      a[key].every(([from, to], i) => from === b[key][i]?.[0] && to === b[key][i]?.[1]),
  );
}

/**
 * Whether the form differs from the hours it was opened with. An unfinished range counts, and so
 * does an open day without any times yet; a stored time off the step grid doesn't (B8).
 */
export function hoursDirty(draft: HoursDraft, base: WeeklyHours): boolean {
  return (
    !sameHours(hoursOf(draft), base) ||
    WEEKDAY_KEYS.some(
      (key) =>
        draft[key].open &&
        (draft[key].ranges.length === 0 ||
          draft[key].ranges.some((r) => r.from === null || r.to === null)),
    )
  );
}

/**
 * Whether an agent's weekly hours really changed since the editor opened with them (B4). Their
 * origin counts too: it decides what Save does (the guest's own copy, or their own hours).
 */
export function hoursChangedSince(
  opened: Pick<Resource, "weeklyHours" | "origin">,
  latest: Pick<Resource, "weeklyHours" | "origin">,
): boolean {
  return opened.origin !== latest.origin || !sameHours(opened.weeklyHours, latest.weeklyHours);
}

/** `from`'s times and whether it's open, on each day in `to`; the other days stay as they are. */
export function copyDay(
  draft: HoursDraft,
  from: WeekdayKey,
  to: readonly WeekdayKey[],
): HoursDraft {
  const source = draft[from];
  const copies = to
    .filter((key) => key !== from)
    .map((key) => [
      key,
      { open: source.open, ranges: source.ranges.map((r) => ({ ...r, id: ++nextId })) },
    ]);
  return { ...draft, ...Object.fromEntries(copies) };
}

/** The locale's name for a weekday ("Tuesday"). */
export function weekdayLong(locale: string, key: WeekdayKey): string {
  // 2024-01-01 is a Monday.
  const date = addDays("2024-01-01", WEEKDAY_KEYS.indexOf(key));
  return new Intl.DateTimeFormat(locale, { timeZone: "UTC", weekday: "long" }).format(
    Date.parse(`${date}T12:00:00Z`),
  );
}

/** The week's days in the locale's order, from its first one. */
export function weekdayOrder(firstDay: number): WeekdayKey[] {
  return WEEKDAY_KEYS.map((_, i) => WEEKDAY_KEYS[(firstDay - 1 + i) % 7] as WeekdayKey);
}

// ── The checks ──

export interface HoursIssue {
  /** The input to fix: `hours-<day>-<row>-from` or `-to`. */
  field: string;
  day: WeekdayKey;
  message: string;
}

/**
 * What a person must fix before the hours can be saved, in day order (`order`: the locale's week).
 * The times are named in the office's clock.
 */
export function checkHours(
  draft: HoursDraft,
  clock: Pick<CalendarSpec, "locale" | "hourCycle">,
  order: readonly WeekdayKey[] = WEEKDAY_KEYS,
): HoursIssue[] {
  const say = (time: string) => clockText(clock, time);
  return order.flatMap((day): HoursIssue[] => {
    if (!draft[day].open) return [];
    const issues: HoursIssue[] = [];
    const add = (row: number, end: "from" | "to", message: string) =>
      issues.push({ field: `hours-${day}-${row}-${end}`, day, message });
    const rows = draft[day].ranges.map((range, row) => ({ ...range, row }));
    if (rows.length === 0) add(0, "from", "Enter a start time");
    for (const { from, to, row } of rows) {
      if (from === null) add(row, "from", "Enter a start time");
      if (to === null) add(row, "to", "Enter an end time");
      if (from !== null && to !== null && to <= from) {
        add(row, "to", `End time must be after ${say(from)}`);
      }
    }
    if (issues.length > 0) return issues;
    const sorted = rows
      .map((r) => ({ from: r.from as string, to: r.to as string, row: r.row }))
      .sort((a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to));
    sorted.forEach((range, i) => {
      const previous = sorted[i - 1];
      if (previous === undefined || previous.to < range.from) return;
      add(
        range.row,
        "from",
        previous.to === range.from
          ? `Leave a break after ${say(range.from)}, or join them into one`
          : `Leave a break between ${say(range.from)} and ${say(previous.to)}, or join them into one`,
      );
    });
    return issues;
  });
}

const TIME = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

/** `ResourceHoursRequest`'s rules on any value, by hand: the first one it breaks, else `null`. */
export function weeklyHoursProblem(value: unknown): string | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return "not an object";
  const keys = Object.keys(value);
  if (keys.length !== 7 || !WEEKDAY_KEYS.every((key) => Object.hasOwn(value, key))) {
    return "needs exactly the seven days";
  }
  for (const key of WEEKDAY_KEYS) {
    const day = (value as Record<string, unknown>)[key];
    if (!Array.isArray(day)) return `${key}: not a list`;
    if (day.length > MAX_RANGES) return `${key}: more than ${MAX_RANGES} ranges`;
    let previous: string | null = null;
    for (const range of day as unknown[]) {
      if (!Array.isArray(range) || range.length !== 2) return `${key}: not a pair`;
      const [from, to] = range as unknown[];
      if (
        typeof from !== "string" ||
        typeof to !== "string" ||
        !TIME.test(from) ||
        !TIME.test(to)
      ) {
        return `${key}: not HH:MM`;
      }
      if (from >= to) return `${key}: ends before it starts`;
      if (previous !== null && previous >= from) return `${key}: no break between ranges`;
      previous = to;
    }
  }
  return null;
}
