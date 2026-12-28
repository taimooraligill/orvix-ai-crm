import type {
  AvailabilityException,
  Booking,
  CalendarHoliday,
  Resource,
} from "@orvix-ai-crm/contracts";
import {
  addDays,
  dayBoundsMs,
  dayLengthMinutes,
  wallMinutesOf,
  weekdayOf,
} from "@orvix-ai-crm/core";

/**
 * The calendar's pure geometry (ADR-0021 §11; design-system §11 "Calendar"): the days of a week in
 * the office's zone, each agent's open time, time off and extra hours per day in wall-clock
 * minutes, the cropped hour range (U2), and the lanes that overlapping showings share. No DOM, so
 * node tests (with fast-check) cover it. Positions follow the office wall clock: a 9 AM showing sits
 * at 9 AM on either side of a clock change, and the two passes through a repeated hour share a row.
 */

export interface CalendarDay {
  /** `YYYY-MM-DD` in the office's zone. */
  date: string;
  /** The day's instants, `[start, end)` (23 or 25 hours on a clock-change day). */
  start: number;
  end: number;
  /** Minutes the clocks move that day: 60 forward (a 23-hour day), −60 back, 0 otherwise. */
  clockShift: number;
  holiday: string | null;
  today: boolean;
  past: boolean;
}

/** The 7 days from `weekStart` (the locale's first day of the week). */
export function weekDays(
  weekStart: string,
  zone: string,
  today: string,
  holidays: readonly CalendarHoliday[] = [],
): CalendarDay[] {
  return Array.from({ length: 7 }, (_, i) => {
    const date = addDays(weekStart, i);
    const [start, end] = dayBoundsMs(date, zone);
    return {
      date,
      start,
      end,
      clockShift: 1440 - dayLengthMinutes(date, zone),
      holiday: holidays.find((h) => h.date === date)?.name ?? null,
      today: date === today,
      past: date < today,
    };
  });
}

/** A stretch of a day's wall clock, in minutes since midnight: `from < to`, within 0–1440. */
export interface Span {
  from: number;
  to: number;
}

/** The part of `[startMs, endMs)` that falls on `day`, in wall-clock minutes; `null` if none. */
export function spanOn(
  day: CalendarDay,
  startMs: number,
  endMs: number,
  zone: string,
): Span | null {
  const a = Math.max(startMs, day.start);
  const b = Math.min(endMs, day.end);
  if (a >= b) return null;
  const from = a <= day.start ? 0 : wallMinutesOf(a, zone);
  let to = b >= day.end ? 1440 : wallMinutesOf(b, zone);
  // Inside the repeated hour of a fall-back day the wall clock runs backwards: keep the length.
  if (to <= from) to = Math.min(1440, from + (b - a) / 60_000);
  return to > from ? { from, to } : null;
}

/** Spans joined where they overlap or touch, earliest first. */
export function unionSpans(spans: readonly Span[]): Span[] {
  const out: Span[] = [];
  for (const span of [...spans].sort((a, b) => a.from - b.from || a.to - b.to)) {
    const last = out.at(-1);
    if (last !== undefined && span.from <= last.to) last.to = Math.max(last.to, span.to);
    else out.push({ ...span });
  }
  return out;
}

/** `spans` with every part covered by `cuts` removed. */
export function subtractSpans(spans: readonly Span[], cuts: readonly Span[]): Span[] {
  let out = unionSpans(spans);
  for (const cut of unionSpans(cuts)) {
    out = out.flatMap((span) => {
      if (cut.to <= span.from || cut.from >= span.to) return [span];
      const parts: Span[] = [];
      if (cut.from > span.from) parts.push({ from: span.from, to: cut.from });
      if (cut.to < span.to) parts.push({ from: cut.to, to: span.to });
      return parts;
    });
  }
  return out;
}

/** The parts of `range` that no span covers. */
export function complementSpans(spans: readonly Span[], range: Span): Span[] {
  return subtractSpans([range], spans);
}

const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

export interface ExceptionSpan {
  span: Span;
  exception: AvailabilityException;
}

/** One agent's day: weekly hours (closed on a holiday), extra hours, time off. */
export interface AgentDay {
  resource: Resource;
  /** The weekly hours that day (none on a holiday). */
  hours: Span[];
  /** Weekly hours and extra hours together (an extra opening on a holiday opens that time, D3). */
  open: Span[];
  extra: ExceptionSpan[];
  timeOff: ExceptionSpan[];
}

/** One of a day's exceptions: whose it is, and its part of that day. */
export interface DayException extends ExceptionSpan {
  agent: Resource;
}

/** A day's time off and extra hours, everyone's together, earliest first. */
export function dayExceptions(agentDays: readonly AgentDay[]): DayException[] {
  return agentDays
    .flatMap(({ resource, timeOff, extra }) =>
      [...timeOff, ...extra].map((part) => ({ ...part, agent: resource })),
    )
    .sort((a, b) => a.span.from - b.span.from || a.span.to - b.span.to);
}

export function agentDay(
  resource: Resource,
  day: CalendarDay,
  exceptions: readonly AvailabilityException[],
  zone: string,
): AgentDay {
  const hours =
    day.holiday !== null
      ? []
      : resource.weeklyHours[weekdayOf(day.date)].map(([from, to]) => ({
          from: minutes(from),
          to: minutes(to),
        }));
  const extra: ExceptionSpan[] = [];
  const timeOff: ExceptionSpan[] = [];
  for (const exception of exceptions) {
    if (exception.resourceId !== resource.id) continue;
    const span = spanOn(day, Date.parse(exception.start), Date.parse(exception.end), zone);
    if (span === null) continue;
    (exception.kind === "extra" ? extra : timeOff).push({ span, exception });
  }
  return {
    resource,
    hours,
    open: unionSpans([...hours, ...extra.map((e) => e.span)]),
    extra,
    timeOff,
  };
}

/** When at least one agent is open and not on time off ("All agents" shading). */
export function anyoneOpen(days: readonly AgentDay[]): Span[] {
  return unionSpans(
    days.flatMap((d) =>
      subtractSpans(
        d.open,
        d.timeOff.map((t) => t.span),
      ),
    ),
  );
}

/**
 * The grid's hours (U2): from an hour before the earliest opening to an hour after the latest
 * closing across the agents' weekly hours, in whole hours, widened to take in `extents` (the
 * week's showings and exceptions). Without any hours, `fallback` (config's range) stands in.
 */
export function hoursRange(
  resources: readonly Resource[],
  extents: readonly Span[],
  fallback: readonly [number, number],
): Span {
  const intervals = resources.flatMap((r) => Object.values(r.weeklyHours).flat());
  const open = intervals.length > 0 ? Math.min(...intervals.map(([f]) => minutes(f))) : fallback[0];
  const close =
    intervals.length > 0 ? Math.max(...intervals.map(([, t]) => minutes(t))) : fallback[1];
  let from = Math.floor((open - 60) / 60) * 60;
  let to = Math.ceil((close + 60) / 60) * 60;
  for (const span of extents) {
    from = Math.min(from, Math.floor(span.from / 60) * 60);
    to = Math.max(to, Math.ceil(span.to / 60) * 60);
  }
  return { from: Math.max(0, from), to: Math.min(1440, Math.max(to, from + 60)) };
}

/**
 * A held range with room for `spans` (whole hours, never narrower), or the same object when they
 * already fit: a showing is never hidden while the layout waits for the next input (1.11b, B9).
 */
export function widenTo(range: Span, spans: readonly Span[]): Span {
  let { from, to } = range;
  for (const span of spans) {
    from = Math.min(from, Math.floor(span.from / 60) * 60);
    to = Math.max(to, Math.min(1440, Math.ceil(span.to / 60) * 60));
  }
  return from === range.from && to === range.to ? range : { from, to };
}

/** The same range before any answer: from config only. */
export function configRange(openMinutes: readonly [number, number]): Span {
  return hoursRange([], [], openMinutes);
}

/** The later of two days: a new exception starts today, or on a later week's first day (B2). */
export const laterDay = (a: string, b: string): string => (a.localeCompare(b) > 0 ? a : b);

// ── Lanes for showings that overlap ("All agents") ──

export interface Placed<T> {
  item: T;
  top: number;
  height: number;
  lane: number;
  /** Columns the item's group is split into (the "+N" column counts). */
  columns: number;
}

export interface Overflow<T> {
  top: number;
  height: number;
  /** The "+N" column, or 0 with `columns` 1 when the whole group is one button. */
  lane: number;
  columns: number;
  hidden: T[];
}

/**
 * Lanes for a day's blocks, by their drawn extents (`top` to `top + height`, px): overlapping
 * blocks sit side by side. A group needing more lanes than `maxLanes` shows `maxLanes − 1` lanes and
 * a "+N" column listing the rest; with room for a single lane, the whole group is one button.
 *
 * With `grow`, whatever is shorter than `wanted` (a "+N" too) reaches down to it, only where that's
 * free: never over the next one in its lane or a later group, and never past `floor` (1.11c, C3). It
 * changes no lane: what overlaps is decided by the extents given.
 */
export function packDay<T>(
  blocks: readonly { item: T; top: number; height: number }[],
  maxLanes: number,
  grow?: { wanted: number; floor: number },
): { placed: Placed<T>[]; overflow: Overflow<T>[] } {
  const sorted = [...blocks].sort((a, b) => a.top - b.top || b.height - a.height);
  const groups: { blocks: (typeof sorted)[number][]; end: number }[] = [];
  for (const block of sorted) {
    const last = groups.at(-1);
    if (last !== undefined && block.top < last.end) {
      last.blocks.push(block);
      last.end = Math.max(last.end, block.top + block.height);
    } else groups.push({ blocks: [block], end: block.top + block.height });
  }
  const placed: Placed<T>[] = [];
  const overflow: Overflow<T>[] = [];
  const limit = Math.max(1, Math.floor(maxLanes));
  for (const [g, group] of groups.entries()) {
    const [firstPlaced, firstOverflow] = [placed.length, overflow.length];
    const ends: number[] = [];
    const lanes = group.blocks.map((block) => {
      let lane = ends.findIndex((end) => end <= block.top);
      if (lane === -1) lane = ends.length;
      ends[lane] = block.top + block.height;
      return lane;
    });
    const top = group.blocks[0]?.top ?? 0;
    const height = group.end - top;
    if (ends.length <= limit) {
      group.blocks.forEach((block, i) => {
        placed.push({ ...block, lane: lanes[i] ?? 0, columns: ends.length });
      });
    } else if (limit === 1) {
      overflow.push({ top, height, lane: 0, columns: 1, hidden: group.blocks.map((b) => b.item) });
    } else {
      const shown = limit - 1;
      const hidden: T[] = [];
      group.blocks.forEach((block, i) => {
        const lane = lanes[i] ?? 0;
        if (lane < shown) placed.push({ ...block, lane, columns: limit });
        else hidden.push(block.item);
      });
      overflow.push({ top, height, lane: shown, columns: limit, hidden });
    }
    if (grow === undefined) continue;
    const mine = [...placed.slice(firstPlaced), ...overflow.slice(firstOverflow)];
    const end = Math.min(grow.floor, groups[g + 1]?.blocks[0]?.top ?? grow.floor);
    for (const one of mine) {
      const below = mine.filter((o) => o.lane === one.lane && o.top > one.top).map((o) => o.top);
      one.height = Math.max(one.height, Math.min(grow.wanted, Math.min(end, ...below) - one.top));
    }
  }
  return { placed, overflow };
}

// ── What the page shows ──

/** Confirmed showings only (D10), minus pending cancels, for one agent or all. */
export function visibleBookings(
  bookings: readonly Booking[],
  agentId: string | null,
  hidden: (id: string) => boolean,
): Booking[] {
  return bookings.filter(
    (b) =>
      b.status === "confirmed" && !hidden(b.id) && (agentId === null || b.resource.id === agentId),
  );
}

/** The week's showings and exceptions as wall-clock spans per day (to widen the hours, U2). */
export function weekExtents(
  days: readonly CalendarDay[],
  ranges: readonly { start: string; end: string }[],
  zone: string,
): Span[] {
  return days.flatMap((day) =>
    ranges.flatMap((r) => {
      const span = spanOn(day, Date.parse(r.start), Date.parse(r.end), zone);
      return span === null ? [] : [span];
    }),
  );
}
