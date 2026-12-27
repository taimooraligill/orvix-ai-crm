import type { AvailabilityException, Booking, Resource } from "@orvix-ai-crm/contracts";
import {
  Avatar,
  cn,
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
  prefersReducedMotion,
  StatusBadge,
  springEasing,
} from "@orvix-ai-crm/ui";
import Video from "lucide-react/icons/video";
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { OrvixBrand } from "../shell/brand-types";
import { term } from "../shell/brands";
import {
  clientName,
  clockHour,
  clockRange,
  dayHeading,
  dayShort,
  officeRange,
  officeTime,
} from "./format";
import type { CalendarSpec } from "./spec";
import {
  type AgentDay,
  agentDay,
  anyoneOpen,
  type CalendarDay,
  complementSpans,
  packDay,
  type Span,
  spanOn,
  subtractSpans,
} from "./week";

/**
 * The week grid (ADR-0021 §11; design-system §11 "Calendar"): 7 day sections after a time gutter,
 * the hours cropped to the opening range (U2), at the office's wall clock. Each day is a `section`
 * with its heading and a visually hidden summary of its hours, then its showings as buttons in time
 * order; nothing here is dragged (WCAG 2.5.7: "Change time" in the sheet is the single-pointer
 * path). The shading, bands and the current-time line are decorative (`aria-hidden`); their facts
 * are in each day's summary. Under "All agents" overlapping showings share lanes, with "+N" past
 * the lanes that fit (44 px wide on touch, note 2).
 */

/** Pixels per hour: 72 on fine pointers, 132 on coarse ones (a 20-minute showing is 44 px). */
export const HOUR_PX = { fine: 72, coarse: 132 } as const;
/** A block is never shorter than this (and a lane never narrower). */
export const MIN_BLOCK_PX = { fine: 24, coarse: 44 } as const;
/** A lane's width: its block plus 2 px of gap each side (a 44 px target on touch, note 2). */
export const MIN_LANE_PX = { fine: 32, coarse: 48 } as const;
/**
 * The day header has one fixed height (the weekday and date, then two lines of notes), so a week
 * with a holiday or exceptions is as tall as one without and a week change never shifts the page
 * (note 5); a third note reads "+N more" (the day's summary and the agenda say everything).
 */
export const DAY_HEADER_CLASS = "h-[4.75rem]";

export interface WeekViewProps {
  brand: OrvixBrand;
  spec: CalendarSpec;
  zone: string;
  days: readonly CalendarDay[];
  resources: readonly Resource[];
  agent: Resource | null;
  bookings: readonly Booking[];
  exceptions: readonly AvailabilityException[];
  range: Span;
  coarse: boolean;
  now: number;
  busy: boolean;
  /** A showing's tint: `live` fades over 1.6 s (1.9b), `static` holds (state pages). */
  highlightOf: (id: string) => "live" | "static" | undefined;
  /** The week, agent and view: blocks glide only while this stays the same. */
  layoutKey: string;
  onOpen: (id: string) => void;
}

interface Block {
  booking: Booking;
  span: Span;
}

export function WeekView({
  brand,
  spec,
  zone,
  days,
  resources,
  agent,
  bookings,
  exceptions,
  range,
  coarse,
  now,
  busy,
  highlightOf,
  layoutKey,
  onOpen,
}: WeekViewProps) {
  const hourPx = coarse ? HOUR_PX.coarse : HOUR_PX.fine;
  const perMin = hourPx / 60;
  const height = (range.to - range.from) * perMin;
  const clientNoun = term(brand, "lead", 1);
  const grid = useRef<HTMLDivElement>(null);
  const [columnWidth, setColumnWidth] = useState(140);

  // The lanes that fit depend on a day column's width (measured before paint).
  useLayoutEffect(() => {
    const first = grid.current?.querySelector<HTMLElement>("[data-day-body]");
    if (!first) return;
    const measure = () => setColumnWidth(first.getBoundingClientRect().width);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(first);
    return () => observer.disconnect();
  }, []);
  const maxLanes = Math.max(
    1,
    Math.floor(columnWidth / (coarse ? MIN_LANE_PX.coarse : MIN_LANE_PX.fine)),
  );

  useGlide(grid, layoutKey);

  const nowMinutes = (() => {
    const today = days.find((d) => d.today);
    if (!today || now < today.start || now >= today.end) return null;
    const span = spanOn(today, now, now + 60_000, zone);
    return span && span.from >= range.from && span.from <= range.to ? span.from : null;
  })();

  const hours: number[] = [];
  for (let m = Math.ceil(range.from / 60) * 60; m < range.to; m += 60) hours.push(m);

  return (
    <div
      ref={grid}
      data-slot="calendar-week"
      aria-busy={busy || undefined}
      className={cn(
        "card grid grid-cols-[3.5rem_repeat(7,minmax(0,1fr))] grid-rows-[auto_auto] overflow-hidden p-0",
        busy && "opacity-60",
      )}
    >
      <div
        aria-hidden="true"
        className="row-span-2 grid grid-rows-subgrid border-hairline border-e"
      >
        <div className="border-hairline border-b" />
        <div className="relative" style={{ height }}>
          {hours.map((m) => (
            <span
              key={m}
              className="absolute inset-x-1 -translate-y-1/2 whitespace-nowrap text-end text-caption text-muted-foreground tabular-nums"
              style={{ top: (m - range.from) * perMin }}
            >
              {m === range.from ? "" : clockHour(spec, m)}
            </span>
          ))}
        </div>
      </div>
      {days.map((day) => {
        const agentDays = resources.map((r) => agentDay(r, day, exceptions, zone));
        const mine = agent ? agentDays.find((d) => d.resource.id === agent.id) : undefined;
        const blocks: Block[] = bookings.flatMap((booking) => {
          const span = spanOn(day, Date.parse(booking.start), Date.parse(booking.end), zone);
          return span ? [{ booking, span }] : [];
        });
        return (
          <DayColumn
            key={day.date}
            brand={brand}
            spec={spec}
            zone={zone}
            day={day}
            agent={agent}
            agentDays={agentDays}
            mine={mine}
            blocks={blocks}
            range={range}
            perMin={perMin}
            height={height}
            coarse={coarse}
            maxLanes={maxLanes}
            nowMinutes={day.today ? nowMinutes : null}
            highlightOf={highlightOf}
            clientNoun={clientNoun}
            onOpen={onOpen}
          />
        );
      })}
    </div>
  );
}

function DayColumn({
  brand,
  spec,
  zone,
  day,
  agent,
  agentDays,
  mine,
  blocks,
  range,
  perMin,
  height,
  coarse,
  maxLanes,
  nowMinutes,
  highlightOf,
  clientNoun,
  onOpen,
}: {
  brand: OrvixBrand;
  spec: CalendarSpec;
  zone: string;
  day: CalendarDay;
  agent: Resource | null;
  agentDays: AgentDay[];
  mine: AgentDay | undefined;
  blocks: Block[];
  range: Span;
  perMin: number;
  height: number;
  coarse: boolean;
  maxLanes: number;
  nowMinutes: number | null;
  highlightOf: (id: string) => "live" | "static" | undefined;
  clientNoun: string;
  onOpen: (id: string) => void;
}) {
  const headingId = `day-${day.date}`;
  const { weekday, day: number } = dayShort(spec.locale, day.date);
  const openNow = mine
    ? subtractSpans(
        mine.open,
        mine.timeOff.map((t) => t.span),
      )
    : anyoneOpen(agentDays);
  const closed = complementSpans(openNow, range);
  const y = (m: number) => (Math.max(range.from, Math.min(range.to, m)) - range.from) * perMin;
  const minPx = coarse ? MIN_BLOCK_PX.coarse : MIN_BLOCK_PX.fine;
  const packed = packDay(
    blocks
      .slice()
      .sort((a, b) => a.booking.start.localeCompare(b.booking.start))
      .map((b) => ({
        item: b,
        top: y(b.span.from),
        height: Math.max(
          minPx,
          (Math.min(b.span.to, range.to) - Math.max(b.span.from, range.from)) * perMin,
        ),
      })),
    agent ? 1 : maxLanes,
  );
  const summary = daySummary(spec, day, agent, agentDays, mine, blocks.length, brand);
  // Notes under the heading: the holiday, the clock change and, under "All agents", each agent's
  // time off and extra hours as plain text (note 1: they become buttons with 1.11b's sheet).
  const notes: { key: string; text: string; strong?: boolean }[] = [];
  if (day.holiday !== null) notes.push({ key: "h", text: `${day.holiday} · Closed`, strong: true });
  if (day.clockShift !== 0) {
    const size = Math.abs(day.clockShift) === 60 ? "1 hour" : `${Math.abs(day.clockShift)} minutes`;
    notes.push({ key: "c", text: `Clocks go ${day.clockShift > 0 ? "forward" : "back"} ${size}` });
  }
  if (!agent) {
    for (const d of agentDays) {
      for (const t of d.timeOff)
        notes.push({
          key: t.exception.id,
          text: `${d.resource.name} · time off ${clockRange(spec, t.span.from, t.span.to)}`,
        });
      for (const t of d.extra)
        notes.push({
          key: t.exception.id,
          text: `${d.resource.name} · extra hours ${clockRange(spec, t.span.from, t.span.to)}`,
        });
    }
  }
  const shownNotes =
    notes.length <= 2
      ? notes
      : [notes[0] as (typeof notes)[number], { key: "more", text: `+${notes.length - 1} more` }];
  const order = packed.placed
    .map((p) => p.item)
    .concat(packed.overflow.flatMap((o) => o.hidden))
    .sort((a, b) => a.booking.start.localeCompare(b.booking.start));
  return (
    <section
      aria-labelledby={headingId}
      data-day={day.date}
      className="row-span-2 grid min-w-0 grid-rows-subgrid border-hairline border-e last:border-e-0"
    >
      <header
        className={cn(
          "grid content-start gap-0.5 overflow-hidden border-hairline border-b px-2 py-1.5",
          DAY_HEADER_CLASS,
          day.holiday !== null && "cal-holiday",
        )}
      >
        <h3
          id={headingId}
          className="m-0 flex flex-wrap items-baseline gap-x-1.5 font-[600] text-small"
        >
          <span className="sr-only">{dayHeading(spec.locale, day.date)}</span>
          <span aria-hidden="true" className="text-muted-foreground">
            {weekday}
          </span>
          <span
            aria-hidden="true"
            className="text-[1.25rem] text-foreground leading-none tabular-nums"
          >
            {number}
          </span>
          {day.today ? (
            <StatusBadge tone="neutral" className="h-5">
              Today
            </StatusBadge>
          ) : null}
        </h3>
        <ul aria-hidden="true" className="m-0 grid list-none p-0">
          {shownNotes.map((note) => (
            <li
              key={note.key}
              className={cn(
                "text-caption",
                shownNotes.length === 1 ? "line-clamp-2" : "truncate",
                note.strong ? "text-foreground" : "text-muted-foreground",
              )}
            >
              {note.text}
            </li>
          ))}
        </ul>
        <p className="sr-only">{summary}</p>
      </header>
      <div
        data-day-body=""
        className="cal-hours relative"
        style={
          {
            height,
            "--cal-hour": `${perMin * 60}px`,
            "--cal-offset": `${-((range.from % 60) * perMin)}px`,
          } as React.CSSProperties
        }
      >
        <div aria-hidden="true" className="absolute inset-0">
          {closed.map((s) => (
            <div
              key={`c${s.from}`}
              data-cal="closed"
              className="cal-closed absolute inset-x-0"
              style={{ top: y(s.from), height: y(s.to) - y(s.from) }}
            />
          ))}
          {mine
            ? mine.timeOff.map(({ span, exception }) => (
                <Band
                  key={exception.id}
                  kind="timeoff"
                  span={span}
                  y={y}
                  note={exception.note}
                  spec={spec}
                />
              ))
            : null}
          {mine
            ? mine.extra.map(({ span, exception }) => (
                <Band
                  key={exception.id}
                  kind="extra"
                  span={span}
                  y={y}
                  note={exception.note}
                  spec={spec}
                />
              ))
            : null}
          {nowMinutes !== null ? (
            <div
              data-cal="now"
              className="cal-now absolute inset-x-0 top-0"
              style={{ "--cal-now": `${y(nowMinutes)}px` } as React.CSSProperties}
            />
          ) : null}
        </div>
        <ul className="m-0 list-none p-0">
          {order.map((block) => {
            const place = packed.placed.find((p) => p.item === block);
            if (!place) return null;
            const width = 100 / place.columns;
            return (
              // FLIP moves the positioned item itself, so Chromium sees the move cancelled (1.9b).
              <li
                key={block.booking.id}
                data-flip-key={block.booking.id}
                className="absolute px-0.5"
                style={{
                  top: place.top,
                  height: place.height,
                  insetInlineStart: `${place.lane * width}%`,
                  inlineSize: `${width}%`,
                }}
              >
                <ShowingBlock
                  spec={spec}
                  zone={zone}
                  booking={block.booking}
                  height={place.height}
                  showAgent={agent === null}
                  highlight={highlightOf(block.booking.id)}
                  clientNoun={clientNoun}
                  locale={brand.locale}
                  onOpen={onOpen}
                />
              </li>
            );
          })}
          {packed.overflow.map((group) => {
            const width = 100 / group.columns;
            const first = group.hidden[0];
            return (
              <li
                key={`more-${first?.booking.id}`}
                data-flip-key={`more-${first?.booking.id}`}
                className="absolute px-0.5"
                style={{
                  top: group.top,
                  height: Math.max(group.height, minPx),
                  insetInlineStart: `${group.lane * width}%`,
                  inlineSize: `${width}%`,
                }}
              >
                <MoreShowings
                  spec={spec}
                  zone={zone}
                  blocks={group.hidden}
                  whole={group.columns === 1}
                  clientNoun={clientNoun}
                  showingNoun={term(brand, "booking", 1)}
                  showingsNoun={term(brand, "booking")}
                  locale={brand.locale}
                  onOpen={onOpen}
                />
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}

function Band({
  kind,
  span,
  y,
  note,
  spec,
}: {
  kind: "timeoff" | "extra";
  span: Span;
  y: (m: number) => number;
  note: string | null;
  spec: CalendarSpec;
}) {
  const top = y(span.from);
  const h = y(span.to) - top;
  if (h <= 0) return null;
  return (
    <div
      data-cal={kind}
      className={cn(
        "absolute inset-x-0 overflow-hidden",
        kind === "timeoff" ? "cal-timeoff" : "cal-extra mx-0.5",
      )}
      style={{ top, height: h }}
    >
      <span className="m-1 inline-block max-w-[calc(100%-0.5rem)] truncate rounded-[4px] bg-surface px-1 text-caption text-foreground">
        {kind === "timeoff" ? "Time off" : "Extra hours"}
        {note ? ` · ${note}` : ""}
        <span className="sr-only"> {clockRange(spec, span.from, span.to)}</span>
      </span>
    </div>
  );
}

function ShowingBlock({
  spec,
  zone,
  booking,
  height,
  showAgent,
  highlight,
  clientNoun,
  locale,
  onOpen,
}: {
  spec: CalendarSpec;
  zone: string;
  booking: Booking;
  height: number;
  showAgent: boolean;
  highlight: "live" | "static" | undefined;
  clientNoun: string;
  locale: string;
  onOpen: (id: string) => void;
}) {
  const virtual = booking.service.key.includes("virtual");
  const roomy = height >= 44;
  return (
    <button
      type="button"
      data-open-booking={booking.id}
      data-highlight={highlight}
      onClick={() => onOpen(booking.id)}
      className={cn(
        "cal-block relative flex size-full min-w-0 flex-col items-start overflow-hidden rounded-[8px] border border-border bg-surface px-1.5 text-start hover:border-neutral-8",
        highlight === "live" && "cal-rise",
        roomy ? "justify-start py-1" : "justify-center",
      )}
    >
      {/* A new time is new text: keyed by the times, it replaces the old in place instead of moving
          (a shorter time would slide the name inside a block that glides, a layout shift). */}
      <Fragment key={`${booking.start}|${booking.end}`}>
        <span className="flex w-full min-w-0 items-center gap-1 text-caption leading-tight">
          {showAgent ? (
            <Avatar
              name={booking.resource.name}
              locale={locale}
              size="sm"
              className="size-4 text-[0.5rem]"
            />
          ) : null}
          {/* The name is the visible text plus hidden details (WCAG 2.5.3: the label is in the name). */}
          <span className="shrink-0 font-[600] tabular-nums">
            {officeTime(spec, zone, Date.parse(booking.start))}
          </span>
          <span className="sr-only"> to {officeTime(spec, zone, Date.parse(booking.end))}, </span>
          {/* Data text takes its own direction (an English name keeps its start in RTL, 1.9b note). */}
          <span dir="auto" className="min-w-0 truncate">
            {clientName(booking, clientNoun, locale)}
          </span>
          <span className="sr-only">
            , {booking.service.name}, {booking.resource.name}
            {!roomy && booking.catalogItem ? `, ${booking.catalogItem.title}` : ""}
          </span>
          {virtual ? (
            <Video aria-hidden="true" className="size-3 shrink-0 text-muted-foreground" />
          ) : null}
        </span>
        {roomy && booking.catalogItem ? (
          <span className="w-full truncate text-caption text-muted-foreground leading-tight">
            <span className="sr-only">, </span>
            {booking.catalogItem.title}
          </span>
        ) : null}
      </Fragment>
    </button>
  );
}

function MoreShowings({
  spec,
  zone,
  blocks,
  whole,
  clientNoun,
  showingNoun,
  showingsNoun,
  locale,
  onOpen,
}: {
  spec: CalendarSpec;
  zone: string;
  blocks: Block[];
  whole: boolean;
  clientNoun: string;
  showingNoun: string;
  showingsNoun: string;
  locale: string;
  onOpen: (id: string) => void;
}) {
  const n = blocks.length;
  const first = blocks[0];
  const label = whole
    ? `${n} ${(n === 1 ? showingNoun : showingsNoun).toLocaleLowerCase(locale)}`
    : `+${n}`;
  // The name starts with the visible label (WCAG 2.5.3).
  const from = first ? ` from ${officeTime(spec, zone, Date.parse(first.booking.start))}` : "";
  const name = whole
    ? `${label}${from}`
    : `${label} more ${(n === 1 ? showingNoun : showingsNoun).toLocaleLowerCase(locale)}${from}`;
  return (
    <Popover>
      <PopoverTrigger
        aria-label={name}
        className="flex size-full min-h-6 items-start justify-center rounded-[8px] border border-border border-dashed bg-surface-2 px-1 py-1 font-[600] text-caption hover:border-neutral-8 pointer-coarse:min-h-11"
      >
        {label}
      </PopoverTrigger>
      <PopoverContent className="grid w-72 gap-2">
        <PopoverTitle className="m-0 font-[600] text-small">{name}</PopoverTitle>
        <ul className="m-0 grid list-none gap-1 p-0">
          {blocks.map((b) => (
            <li key={b.booking.id}>
              <button
                type="button"
                data-open-booking={b.booking.id}
                onClick={() => onOpen(b.booking.id)}
                className="grid min-h-11 w-full content-center rounded-[8px] px-2 text-start hover:bg-neutral-3"
              >
                <span className="text-small">
                  <span className="font-[600] tabular-nums">
                    {officeRange(
                      spec,
                      zone,
                      Date.parse(b.booking.start),
                      Date.parse(b.booking.end),
                    )}
                  </span>{" "}
                  <span dir="auto">{clientName(b.booking, clientNoun, locale)}</span>
                </span>
                <span className="text-caption text-muted-foreground">
                  {b.booking.service.name} · {b.booking.resource.name}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}

/** What a screen reader hears under a day's heading (the bands and shading are decorative). */
function daySummary(
  spec: CalendarSpec,
  day: CalendarDay,
  agent: Resource | null,
  agentDays: AgentDay[],
  mine: AgentDay | undefined,
  count: number,
  brand: OrvixBrand,
): string {
  const parts: string[] = [];
  if (day.holiday !== null) parts.push(`${day.holiday}, closed.`);
  if (day.clockShift !== 0)
    parts.push(`Clocks go ${day.clockShift > 0 ? "forward" : "back"} today.`);
  const describe = (d: AgentDay) => {
    const open =
      d.hours.length > 0 ? d.hours.map((s) => clockRange(spec, s.from, s.to)).join(", ") : "closed";
    const extra = d.extra.map(
      (e) =>
        `extra hours ${clockRange(spec, e.span.from, e.span.to)}${e.exception.note ? `, ${e.exception.note}` : ""}`,
    );
    const off = d.timeOff.map(
      (t) =>
        `time off ${clockRange(spec, t.span.from, t.span.to)}${t.exception.note ? `, ${t.exception.note}` : ""}`,
    );
    return [open, ...extra, ...off].join("; ");
  };
  if (agent && mine) parts.push(`${agent.name}: ${describe(mine)}.`);
  else for (const d of agentDays) parts.push(`${d.resource.name}: ${describe(d)}.`);
  const noun = (count === 1 ? term(brand, "booking", 1) : term(brand, "booking")).toLocaleLowerCase(
    spec.locale,
  );
  parts.push(
    count === 0
      ? `No ${term(brand, "booking").toLocaleLowerCase(spec.locale)}.`
      : `${count} ${noun}.`,
  );
  return parts.join(" ");
}

/**
 * Blocks glide to their new places while a live change lands (1.9b): FLIP measured in page
 * coordinates, on `--spring-soft`, only while the week, agent and view stay the same. Under
 * reduced motion nothing glides.
 */
function useGlide(container: React.RefObject<HTMLElement | null>, layoutKey: string) {
  const places = useRef(new Map<string, { x: number; y: number }>());
  const key = useRef(layoutKey);
  const painted = useRef(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      painted.current = true;
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  useLayoutEffect(() => {
    const now = new Map<string, { x: number; y: number }>();
    const els = container.current?.querySelectorAll<HTMLElement>("[data-flip-key]") ?? [];
    for (const el of els) {
      const r = el.getBoundingClientRect();
      now.set(el.dataset.flipKey as string, {
        x: r.left + window.scrollX,
        y: r.top + window.scrollY,
      });
    }
    const same = key.current === layoutKey;
    key.current = layoutKey;
    // Any change of place within the same week, agent and view glides (a live change, a move, a
    // cancel coming back), once the first paint is done; under reduced motion nothing glides.
    if (same && painted.current && !prefersReducedMotion()) {
      const easing = springEasing("spring-soft", container.current ?? undefined);
      for (const el of els) {
        const before = places.current.get(el.dataset.flipKey as string);
        const after = now.get(el.dataset.flipKey as string);
        if (!before || !after) continue;
        const dx = before.x - after.x;
        const dy = before.y - after.y;
        if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) continue;
        el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], {
          duration: 520,
          easing,
        });
      }
    }
    places.current = now;
  });
  useEffect(() => {
    const onResize = () => {
      const now = new Map<string, { x: number; y: number }>();
      for (const el of container.current?.querySelectorAll<HTMLElement>("[data-flip-key]") ?? []) {
        const r = el.getBoundingClientRect();
        now.set(el.dataset.flipKey as string, {
          x: r.left + window.scrollX,
          y: r.top + window.scrollY,
        });
      }
      places.current = now;
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [container]);
}

export function WeekSkeleton({ height }: { height: number }) {
  return (
    <div
      aria-hidden="true"
      className="card grid grid-cols-[3.5rem_repeat(7,minmax(0,1fr))] overflow-hidden p-0"
    >
      <div className="border-hairline border-e" />
      {["s0", "s1", "s2", "s3", "s4", "s5", "s6"].map((i) => (
        <Fragment key={i}>
          <div className="grid border-hairline border-e last:border-e-0">
            <div className={cn("border-hairline border-b px-2 py-1.5", DAY_HEADER_CLASS)}>
              <span className="block h-3 w-10 animate-pulse rounded bg-neutral-3" />
            </div>
            <div style={{ height }} className="cal-hours" />
          </div>
        </Fragment>
      ))}
    </div>
  );
}
