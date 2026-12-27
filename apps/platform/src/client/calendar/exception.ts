import type {
  AvailabilityException,
  AvailabilityExceptionCreateRequest,
  Booking,
} from "@orvix-ai-crm/contracts";
import {
  addDays,
  asciiDigits,
  dayBoundsMs,
  localDateOf,
  zonedTimeToEpochMs,
} from "@orvix-ai-crm/core";
import { textIssue } from "../shell/text-rules";
import { clockText } from "./format";
import type { CalendarSpec } from "./spec";

/**
 * A new exception's pure parts (1.11b, ADR-0021 §19, §20, B2, B5): GOV.UK's three date fields in
 * the locale's order, the range in office time, the checks and their words, and the part of a time
 * off that can hold booked showings (D7). `exceptionRequestProblem` mirrors the contract by hand, as
 * the hours do; the rules stricter than it (today or later, not already over) sit in
 * `checkException` and have their own tests.
 */

export type ExceptionKind = AvailabilityException["kind"];
export type DatePart = "day" | "month" | "year";
export type DateParts = Record<DatePart, string>;

export interface ExceptionDraft {
  kind: ExceptionKind;
  resourceId: string | null;
  start: DateParts;
  startTime: string | null;
  end: DateParts;
  endTime: string | null;
  /** Whole days, from the start of the first to the end of the last (time off only). */
  allDay: boolean;
  note: string;
}

export const NOTE_MAX = 80;
const DAY = 86_400_000;

/** The order a locale writes a date's parts in (en-US: month, day, year). */
export function dateOrder(locale: string): DatePart[] {
  const order = new Intl.DateTimeFormat(locale, {
    year: "numeric",
    month: "numeric",
    day: "numeric",
  })
    .formatToParts(0)
    .flatMap(({ type }) => (type === "day" || type === "month" || type === "year" ? [type] : []));
  return order.length === 3 ? order : ["day", "month", "year"];
}

export function partsOf(date: string): DateParts {
  const [year = "", month = "", day = ""] = date.split("-");
  return { year, month: String(Number(month)), day: String(Number(day)) };
}

export function blankException(
  kind: ExceptionKind,
  resourceId: string | null,
  date: string,
): ExceptionDraft {
  return {
    kind,
    resourceId,
    start: partsOf(date),
    startTime: null,
    end: partsOf(date),
    endTime: null,
    allDay: false,
    note: "",
  };
}

export const sameParts = (a: DateParts, b: DateParts): boolean =>
  a.day === b.day && a.month === b.month && a.year === b.year;

/** A new start date; the end follows while the two were the same day. */
export function withStart(draft: ExceptionDraft, start: DateParts): ExceptionDraft {
  return { ...draft, start, end: sameParts(draft.start, draft.end) ? start : draft.end };
}

type Read = { date: string } | { missing: DatePart[] } | { wrong: DatePart };

/** The date three fields give, the fields still empty, or the first one that can't be right. */
export function readDate(parts: DateParts): Read {
  const text = (part: DatePart) => asciiDigits(parts[part]).trim();
  const missing = (["day", "month", "year"] as const).filter((part) => text(part) === "");
  if (missing.length > 0) return { missing };
  // The last year leaves room for the day after (an all-day range ends at the next midnight).
  if (!/^\d{4}$/.test(text("year")) || text("year") === "9999") return { wrong: "year" };
  if (!/^(?:0?[1-9]|1[0-2])$/.test(text("month"))) return { wrong: "month" };
  const date = `${text("year")}-${text("month").padStart(2, "0")}-${text("day").padStart(2, "0")}`;
  const real = /^\d{1,2}$/.test(text("day")) && Number.isFinite(Date.parse(`${date}T00:00:00Z`));
  return real && new Date(`${date}T00:00:00Z`).toISOString().startsWith(date)
    ? { date }
    : { wrong: "day" };
}

const dateIn = (parts: DateParts): string | null => {
  const read = readDate(parts);
  return "date" in read ? read.date : null;
};

export interface Range {
  /** `[start, end)`, in epoch milliseconds. */
  start: number;
  end: number;
}

/** The range the form describes in office time, once it's whole and ends after it starts. */
export function rangeOf(draft: ExceptionDraft, zone: string): Range | null {
  const from = dateIn(draft.start);
  const to = dateIn(draft.end);
  if (from === null || to === null) return null;
  const whole = draft.allDay && draft.kind === "blackout";
  if (!whole && (draft.startTime === null || draft.endTime === null)) return null;
  const start = whole
    ? dayBoundsMs(from, zone)[0]
    : zonedTimeToEpochMs(from, draft.startTime as string, zone);
  const end = whole
    ? dayBoundsMs(to, zone)[1]
    : zonedTimeToEpochMs(to, draft.endTime as string, zone);
  return start < end ? { start, end } : null;
}

export interface ExceptionIssue {
  /** The control to fix: its ID is `field-<field>`. */
  field: string;
  message: string;
}

export type ExceptionCheck =
  | { ok: true; body: AvailabilityExceptionCreateRequest }
  | { ok: false; issues: ExceptionIssue[] };

const listed = (words: readonly string[]) =>
  words.length < 2 ? (words[0] ?? "") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;

/** GOV.UK's words for a date that can't be used; `null` when it can. */
function dateIssue(which: "Start" | "End", parts: DateParts, order: readonly DatePart[]) {
  const read = readDate(parts);
  const at = (part: DatePart) => `${which.toLowerCase()}-${part}`;
  if ("date" in read) return null;
  if ("wrong" in read) {
    return { field: at(read.wrong), message: `${which} date must be a real date` };
  }
  const missing = order.filter((part) => read.missing.includes(part));
  return {
    field: at(missing[0] ?? "day"),
    message:
      missing.length === 3
        ? `Enter ${which === "Start" ? "a start" : "an end"} date`
        : `${which} date must include a ${listed(missing)}`,
  };
}

export interface CheckContext {
  clock: Pick<CalendarSpec, "locale" | "hourCycle">;
  zone: string;
  now: number;
  /** "an agent", for "Choose an agent". */
  who: string;
}

/** Everything to fix before the exception can be saved, in the form's order, or the request. */
export function checkException(draft: ExceptionDraft, context: CheckContext): ExceptionCheck {
  const { clock, zone, now, who } = context;
  const issues: ExceptionIssue[] = [];
  const add = (field: string, message: string) => issues.push({ field, message });
  const order = dateOrder(clock.locale);
  const whole = draft.allDay && draft.kind === "blackout";
  const from = dateIn(draft.start);
  const to = dateIn(draft.end);
  const today = localDateOf(now, zone);

  if (draft.resourceId === null) add("agent", `Choose ${who}`);

  const startIssue = dateIssue("Start", draft.start, order);
  if (startIssue) add(startIssue.field, startIssue.message);
  else if (from !== null && from < today) {
    add(`start-${order[0]}`, "Start date must be today or in the future");
  }
  if (!whole && draft.startTime === null) add("start-time", "Enter a start time");

  const endIssue = dateIssue("End", draft.end, order);
  if (endIssue) add(endIssue.field, endIssue.message);
  else if (from !== null && to !== null && to < from) {
    add(`end-${order[0]}`, "End date must be the same as or after the start date");
  }
  if (!whole && draft.endTime === null) add("end-time", "Enter an end time");
  else if (!whole && draft.startTime !== null && from !== null && to !== null && to >= from) {
    const end = zonedTimeToEpochMs(to, draft.endTime as string, zone);
    if (end <= zonedTimeToEpochMs(from, draft.startTime, zone)) {
      add("end-time", `End time must be after ${clockText(clock, draft.startTime)}`);
    } else if (from >= today && end <= now) {
      // It would be over already, and an exception that has ended can't be deleted (B1).
      add("end-time", "End time must be in the future");
    }
  }

  const note = draft.note.trim();
  const problem = note === "" ? undefined : textIssue(note, NOTE_MAX);
  if (problem !== undefined) {
    add(
      "note",
      problem === "long"
        ? `Note must be ${NOTE_MAX} characters or less`
        : "Note can't contain line breaks, control or text-direction characters",
    );
  }

  const range = rangeOf(draft, zone);
  if (issues.length > 0 || range === null || draft.resourceId === null)
    return { ok: false, issues };
  return {
    ok: true,
    body: {
      resourceId: draft.resourceId,
      kind: draft.kind,
      start: new Date(range.start).toISOString(),
      end: new Date(range.end).toISOString(),
      note: note === "" ? null : note,
    },
  };
}

const UUID =
  /^(?:[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}|0{8}-0{4}-0{4}-0{4}-0{12}|f{8}-f{4}-f{4}-f{4}-f{12})$/i;
const INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const isInstant = (value: unknown): value is string => {
  if (typeof value !== "string" || !INSTANT.test(value)) return false;
  const ms = Date.parse(value);
  return Number.isFinite(ms) && new Date(ms).toISOString() === value;
};

/** `AvailabilityExceptionCreateRequest`'s rules on any value, by hand; `null` when it passes. */
export function exceptionRequestProblem(value: unknown): string | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return "not an object";
  const body = value as Record<string, unknown>;
  const known = ["resourceId", "kind", "start", "end", "note"];
  if (Object.keys(body).some((key) => !known.includes(key))) return "an unknown key";
  if (typeof body.resourceId !== "string" || !UUID.test(body.resourceId)) return "resourceId";
  if (body.kind !== "blackout" && body.kind !== "extra") return "kind";
  if (!isInstant(body.start)) return "start";
  if (!isInstant(body.end)) return "end";
  if (body.start >= body.end) return "must end after it starts";
  if (body.note === null) return null;
  if (typeof body.note !== "string" || textIssue(body.note, NOTE_MAX) !== undefined) return "note";
  return null;
}

// ── Time off over booked showings (D7, B5) ──

/** `calendar.get` answers at most this many days at once, counting both ends. */
export const WINDOW_DAYS = 43;

/**
 * The days to ask `calendar.get` for: the part of the range that can hold a booked showing, from
 * now to the horizon (every booking and move stops there; a day more for one that starts at its
 * edge), in pieces the endpoint allows. Config's longest horizon, 60 days, takes two.
 */
export function warningWindows(
  range: Range,
  now: number,
  horizonDays: number,
  zone: string,
): [string, string][] {
  const first = Math.max(range.start, now);
  const last = Math.min(range.end - 1, now + (horizonDays + 1) * DAY);
  if (last < first) return [];
  const windows: [string, string][] = [];
  const to = localDateOf(last, zone);
  let from = localDateOf(first, zone);
  for (let end = addDays(from, WINDOW_DAYS - 1); end < to; end = addDays(from, WINDOW_DAYS - 1)) {
    windows.push([from, end]);
    from = addDays(end, 1);
  }
  windows.push([from, to]);
  return windows;
}

/** The agent's confirmed showings inside the range that someone could still move or cancel. */
export function showingsIn(
  bookings: readonly Booking[],
  agentId: string,
  range: Range,
  now: number,
  hidden: (id: string) => boolean = () => false,
): Booking[] {
  const seen = new Set<string>();
  return bookings
    .filter((b) => {
      const start = Date.parse(b.start);
      const inside =
        b.status === "confirmed" &&
        b.resource.id === agentId &&
        start > now &&
        start < range.end &&
        Date.parse(b.end) > range.start &&
        !hidden(b.id) &&
        !seen.has(b.id);
      if (inside) seen.add(b.id);
      return inside;
    })
    .sort((a, b) => a.start.localeCompare(b.start));
}
