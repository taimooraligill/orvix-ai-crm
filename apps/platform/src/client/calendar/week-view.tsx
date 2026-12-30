import type { AvailabilityException, Booking, Resource } from "@orvix-ai-crm/contracts";
import {
  Avatar,
  cn,
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
  prefersReducedMotion,
  springEasing,
} from "@orvix-ai-crm/ui";
import ChevronDown from "lucide-react/icons/chevron-down";
import Video from "lucide-react/icons/video";
import { type CSSProperties, Fragment, type Ref, useEffect, useLayoutEffect, useRef } from "react";
import type { OrvixBrand } from "../shell/brand-types";
import { term } from "../shell/brands";
import { DayHeader, HeaderRuler } from "./day-header";
import {
  clientName,
  clockHour,
  clockRange,
  officeRange,
  officeTime,
  officeTimeParts,
  spanText,
} from "./format";
import { useSettledWidth, useTextScale } from "./settled";
import type { CalendarSpec } from "./spec";
import {
  type AgentDay,
  agentDay,
  anyoneOpen,
  type CalendarDay,
  complementSpans,
  dayExceptions,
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
 * are in each day's summary, and one button in each header opens the day's time off and extra hours
 * (1.11b, `day-header.tsx`). Under "All agents" overlapping showings share lanes, with "+N" past the
 * lanes that fit (44 px wide on touch, note 2). What a showing writes in the room it has is C1–C5 of
 * ADR-0021's "1.11c additions".
 */

/** Pixels per hour: 72 on fine pointers, 132 on coarse ones (a 20-minute showing is 44 px). */
export const HOUR_PX = { fine: 72, coarse: 132 } as const;
/** A block is never shorter than this. */
export const MIN_BLOCK_PX = { fine: 24, coarse: 44 } as const;
/** Where the time below is free, a shorter block grows to this: two lines of text (1.11c, C3). */
export const BLOCK_PX = { fine: 36, coarse: 44 } as const;
/**
 * The narrowest lane (1.11c, C2): its block plus 2 px of gap each side, a 44 px target on touch
 * (note 2), and room for a time and the first letters of a name.
 */
export const MIN_LANE_PX = 48;
/** The columns' settled width before anything has been measured (state pages at 1280 px). */
const FIRST_WIDTH = 140;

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
  /** Opens a day's time off or extra hours (1.11b). */
  onOpenException: (id: string) => void;
  /** State pages: this day's list of changes open. */
  openDay?: string;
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
  onOpenException,
  openDay,
}: WeekViewProps) {
  const scale = useTextScale();
  const hourPx = (coarse ? HOUR_PX.coarse : HOUR_PX.fine) * scale;
  const perMin = hourPx / 60;
  const height = (range.to - range.from) * perMin;
  const clientNoun = term(brand, "lead", 1);
  const grid = useRef<HTMLDivElement>(null);
  // The headers and the lanes follow the columns' settled width (measured before paint), so they
  // change once when a side panel or the rail opens or closes (B3).
  const [settled, measured] = useSettledWidth();
  const maxLanes = Math.max(1, Math.floor((settled ?? FIRST_WIDTH) / (MIN_LANE_PX * scale)));

  useGlide(grid, { layoutKey, from: range.from, perMin });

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
      className={cn(columnsClass, busy && "opacity-60")}
      style={settledStyle(settled)}
    >
      <HeaderRuler brand={brand} spec={spec} />
      <div
        aria-hidden="true"
        className="col-start-1 row-span-2 row-start-1 grid grid-rows-subgrid border-hairline border-e"
      >
        <div className="border-hairline border-b" />
        <div className="relative" style={{ height }}>
          {hours.map((m) => (
            <span
              key={m}
              className="absolute start-0 end-1 -translate-y-1/2 whitespace-nowrap text-end text-caption text-muted-foreground tabular-nums"
              style={{ top: (m - range.from) * perMin }}
            >
              {m === range.from ? "" : <bdi>{clockHour(spec, m)}</bdi>}
            </span>
          ))}
        </div>
      </div>
      {days.map((day, i) => {
        const agentDays = resources.map((r) => agentDay(r, day, exceptions, zone));
        const mine = agent ? agentDays.find((d) => d.resource.id === agent.id) : undefined;
        const blocks: Block[] = bookings.flatMap((booking) => {
          const span = spanOn(day, Date.parse(booking.start), Date.parse(booking.end), zone);
          return span ? [{ booking, span }] : [];
        });
        return (
          <DayColumn
            key={day.date}
            bodyRef={i === 0 ? measured : undefined}
            column={i + 2}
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
            scale={scale}
            maxLanes={maxLanes}
            settled={settled}
            nowMinutes={day.today ? nowMinutes : null}
            highlightOf={highlightOf}
            clientNoun={clientNoun}
            onOpen={onOpen}
            onOpenException={onOpenException}
            listOpen={openDay === day.date}
          />
        );
      })}
    </div>
  );
}

const columnsClass = "card cal-columns grid-rows-[auto_auto] overflow-hidden p-0";
const settledStyle = (width: number | null): CSSProperties =>
  width === null ? {} : ({ "--cal-w": `${width}px` } as CSSProperties);

function DayColumn({
  bodyRef,
  column,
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
  scale,
  maxLanes,
  settled,
  nowMinutes,
  highlightOf,
  clientNoun,
  onOpen,
  onOpenException,
  listOpen,
}: {
  /** On the first day: the columns' width is measured there. */
  bodyRef: Ref<HTMLDivElement> | undefined;
  /** The grid's column (the hour gutter is the first). */
  column: number;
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
  /** What larger text makes the hours and blocks grow by (`useTextScale`). */
  scale: number;
  maxLanes: number;
  /** The columns' settled width: with the lanes, the room each showing's text has. */
  settled: number | null;
  nowMinutes: number | null;
  highlightOf: (id: string) => "live" | "static" | undefined;
  clientNoun: string;
  onOpen: (id: string) => void;
  onOpenException: (id: string) => void;
  listOpen: boolean;
}) {
  const headingId = `day-${day.date}`;
  const openNow = mine
    ? subtractSpans(
        mine.open,
        mine.timeOff.map((t) => t.span),
      )
    : anyoneOpen(agentDays);
  const closed = complementSpans(openNow, range);
  const y = (m: number) => (Math.max(range.from, Math.min(range.to, m)) - range.from) * perMin;
  const minPx = (coarse ? MIN_BLOCK_PX.coarse : MIN_BLOCK_PX.fine) * scale;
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
    { wanted: (coarse ? BLOCK_PX.coarse : BLOCK_PX.fine) * scale, floor: height },
  );
  const summary = daySummary(spec, day, agent, agentDays, mine, blocks.length, brand);
  // One button in the header for all of them (B3).
  const exceptions = dayExceptions(mine ? [mine] : agentDays);
  const order = packed.placed
    .map((p) => p.item)
    .concat(packed.overflow.flatMap((o) => o.hidden))
    .sort((a, b) => a.booking.start.localeCompare(b.booking.start));
  return (
    <section
      aria-labelledby={headingId}
      data-day={day.date}
      // One column of the section's own width, never its content's: the header is laid out at a
      // settled width, and holding the column open with it would keep that width from changing.
      className="row-span-2 row-start-1 grid min-w-0 grid-cols-1 grid-rows-subgrid border-hairline border-e last:border-e-0"
      style={{ gridColumnStart: column }}
    >
      <DayHeader
        brand={brand}
        spec={spec}
        day={day}
        exceptions={exceptions}
        everyone={agent === null}
        headingId={headingId}
        summary={summary}
        onOpen={onOpenException}
        initiallyOpen={listOpen}
      />
      <div
        ref={bodyRef}
        data-day-body=""
        className="cal-hours relative row-start-2"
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
                data-place={placeOf(day.date, block.span.from, place.lane, place.columns)}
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
                  height={place.height / scale}
                  textKey={textKey(settled, place.columns)}
                  lanes={place.columns}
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
                data-place={placeOf(
                  day.date,
                  range.from + group.top / perMin,
                  group.lane,
                  group.columns,
                )}
                className="absolute px-0.5"
                style={{
                  top: group.top,
                  height: group.height,
                  insetInlineStart: `${group.lane * width}%`,
                  inlineSize: `${width}%`,
                }}
              >
                <MoreShowings
                  spec={spec}
                  zone={zone}
                  blocks={group.hidden}
                  height={group.height / scale}
                  textKey={textKey(settled, group.columns)}
                  lanes={group.columns}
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

/**
 * A caption line's height, to count a block's lines (`.cal-line`; the border takes 2 px). Blocks get
 * their height at the usual text size: it and its lines grow together (`useTextScale`).
 */
const LINE_PX = 15;
const linesIn = (height: number): number => Math.floor((height - 4) / LINE_PX);

/** Text drawn for a room of its own: another width or number of lanes makes it new (C5). */
const textKey = (settled: number | null, lanes: number): string =>
  `${Math.round(settled ?? 0)}/${lanes}`;

/** A time for a block: AM or PM is on a line nobody sees where there's no room for it (C1). */
function BlockTime({ spec, zone, ms }: { spec: CalendarSpec; zone: string; ms: number }) {
  const { clock, period, otherPeriod, periodFirst } = officeTimeParts(spec, zone, ms);
  const half = (
    <span className="cal-period" data-other={otherPeriod}>
      {period}
    </span>
  );
  return (
    <span
      className="cal-time font-[600] tabular-nums"
      data-short={period !== null && /^\p{Nd}\P{Nd}/u.test(clock) ? "" : undefined}
      data-period-first={periodFirst ? "" : undefined}
    >
      <bdi>
        {periodFirst ? <>{half} </> : null}
        <span className="whitespace-nowrap">{clock}</span>
        {period !== null && !periodFirst ? <> {half}</> : null}
      </bdi>
    </span>
  );
}

/**
 * A showing: the time, then the client, a line each, then the property where there's a third
 * (1.11c, C1). What doesn't fit is left out whole, never cut (`.cal-line`): AM/PM first, then the
 * video icon, then the initials. With no room to grow it has one line, and there the time is the
 * first to go: the block's place already shows it (C4). Its name has the visible text and the rest.
 */
function ShowingBlock({
  spec,
  zone,
  booking,
  height,
  textKey,
  lanes,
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
  textKey: string;
  lanes: number;
  showAgent: boolean;
  highlight: "live" | "static" | undefined;
  clientNoun: string;
  locale: string;
  onOpen: (id: string) => void;
}) {
  const lines = linesIn(height);
  const title = booking.catalogItem?.title;
  const time = <BlockTime spec={spec} zone={zone} ms={Date.parse(booking.start)} />;
  const until = (
    <span className="sr-only"> to {officeTime(spec, zone, Date.parse(booking.end))}, </span>
  );
  // Data text takes its own direction (an English name keeps its start in RTL, 1.9b note).
  const client = (
    <span dir="auto" data-client="" className="cal-name truncate align-with-page">
      {clientName(booking, clientNoun, locale)}
    </span>
  );
  const initials = showAgent ? (
    <Avatar
      name={booking.resource.name}
      locale={locale}
      size="sm"
      className="cal-tail size-4 text-[0.5rem]"
    />
  ) : null;
  return (
    <button
      type="button"
      data-open-booking={booking.id}
      data-highlight={highlight}
      onClick={() => onOpen(booking.id)}
      className={cn(
        "cal-block relative flex size-full min-w-0 flex-col items-start overflow-hidden rounded-[8px] border border-border bg-surface px-[3px] text-start text-caption hover:border-neutral-8",
        highlight === "live" && "cal-rise",
        height >= 44 ? "justify-start py-1" : "justify-center",
      )}
      style={{ "--cal-lanes": lanes } as CSSProperties}
    >
      {/* New times or a new width make new text: it's drawn at its place, never slid there (C5). */}
      <Fragment key={`${booking.start}|${booking.end}|${textKey}|${showAgent}`}>
        {lines < 2 ? (
          <span className="cal-line cal-line-only">
            {time}
            <span className="cal-who">
              {until}
              {client}
              {initials}
            </span>
          </span>
        ) : (
          <>
            <span className="cal-line">
              {time}
              {initials}
            </span>
            {until}
            <span className="cal-line">
              {client}
              {booking.service.key.includes("virtual") ? (
                <Video
                  aria-hidden="true"
                  className="cal-tail size-3 self-center text-muted-foreground"
                />
              ) : null}
            </span>
          </>
        )}
        <span className="sr-only">
          , {booking.service.name}, {booking.resource.name}
          {title ? ", " : ""}
        </span>
        {title ? (
          <span
            dir="auto"
            data-property={lines < 3 ? undefined : ""}
            className={
              lines < 3
                ? "sr-only"
                : "w-(--cal-room) truncate align-with-page text-muted-foreground"
            }
          >
            {title}
          </span>
        ) : null}
      </Fragment>
    </button>
  );
}

/**
 * The showings a lane has no room for: "+2", or "3 showings" when none has a lane of its own, with
 * their clients' first names under it (1.11c, C2). Where the word doesn't fit, the number has a
 * chevron: it opens a list.
 */
function MoreShowings({
  spec,
  zone,
  blocks,
  height,
  textKey,
  lanes,
  clientNoun,
  showingNoun,
  showingsNoun,
  locale,
  onOpen,
}: {
  spec: CalendarSpec;
  zone: string;
  blocks: Block[];
  height: number;
  textKey: string;
  lanes: number;
  clientNoun: string;
  showingNoun: string;
  showingsNoun: string;
  locale: string;
  onOpen: (id: string) => void;
}) {
  const n = blocks.length;
  const whole = lanes === 1;
  const first = blocks[0];
  const noun = (n === 1 ? showingNoun : showingsNoun).toLocaleLowerCase(locale);
  const label = whole ? `${n} ${noun}` : `+${n}`;
  // The name starts with the visible label (WCAG 2.5.3).
  const rest = `${whole ? "" : ` more ${noun}`}${
    first ? ` from ${officeTime(spec, zone, Date.parse(first.booking.start))}` : ""
  }`;
  const clients = blocks
    .map((b) => clientName(b.booking, clientNoun, locale).split(" ")[0])
    .join(", ");
  return (
    <Popover>
      <PopoverTrigger
        data-more=""
        className={cn(
          "cal-block flex size-full min-w-0 flex-col items-start overflow-hidden rounded-[8px] border border-border border-dashed bg-surface-2 px-[3px] text-start text-caption hover:border-neutral-8",
          height >= 44 ? "justify-start py-1" : "justify-center",
        )}
        style={{ "--cal-lanes": lanes } as CSSProperties}
      >
        <Fragment key={textKey}>
          <span className="cal-line cal-count font-[600]">
            <span className="cal-count-full">
              <bdi>{label}</bdi>
              {whole ? (
                <span aria-hidden="true" className="cal-count-short">
                  {n}
                  <ChevronDown className="size-3" />
                </span>
              ) : null}
            </span>
          </span>
          <span className="sr-only">{rest}: </span>
          <span className={linesIn(height) < 2 ? "sr-only" : "cal-line"}>
            <span dir="auto" data-clients="" className="cal-name truncate align-with-page">
              {clients}
            </span>
          </span>
        </Fragment>
      </PopoverTrigger>
      <PopoverContent className="grid w-72 gap-2">
        <PopoverTitle className="m-0 font-[600] text-small">
          <bdi>
            {label}
            {rest}
          </bdi>
        </PopoverTitle>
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
                  <bdi className="font-[600] tabular-nums">
                    {officeRange(
                      spec,
                      zone,
                      Date.parse(b.booking.start),
                      Date.parse(b.booking.end),
                    )}
                  </bdi>{" "}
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
        `extra hours ${spanText(spec, e.span)}${e.exception.note ? `, ${e.exception.note}` : ""}`,
    );
    const off = d.timeOff.map(
      (t) => `time off ${spanText(spec, t.span)}${t.exception.note ? `, ${t.exception.note}` : ""}`,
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

/** Where a block belongs, whatever the page around it does: its day, first minute and lane. */
const placeOf = (day: string, minute: number, lane: number, columns: number): string =>
  [day, minute, lane, columns].join("|");

/**
 * Blocks glide to their new places while a live change lands (1.9b): FLIP on `--spring-soft`, only
 * while the week, agent and view stay the same. What's compared is each block's own place, not
 * where it is on screen (1.11b, B3): when a side panel narrows the columns, a header grows or the
 * hours widen, every block moves with the grid and none glides by itself. Under reduced motion
 * nothing glides.
 */
function useGlide(
  container: React.RefObject<HTMLElement | null>,
  { layoutKey, from, perMin }: { layoutKey: string; from: number; perMin: number },
) {
  const places = useRef(new Map<string, string>());
  const key = useRef(layoutKey);
  const painted = useRef(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      painted.current = true;
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  // No dependency list: it runs after every commit, on purpose (places must stay current).
  useLayoutEffect(() => {
    const root = container.current;
    const now = new Map<string, string>();
    const before = places.current;
    const same = key.current === layoutKey;
    key.current = layoutKey;
    places.current = now;
    if (!root) return;
    const glides = same && painted.current && !prefersReducedMotion();
    const rtl = getComputedStyle(root).direction === "rtl";
    /** A place's corner in the grid as it is laid out now. */
    const corner = (place: string) => {
      const [day, minute, lane, columns] = place.split("|");
      const body = root
        .querySelector(`[data-day="${day}"] [data-day-body]`)
        ?.getBoundingClientRect();
      if (!body) return null;
      const along = (Number(lane) / Number(columns)) * body.width;
      return {
        x: rtl ? body.right - along : body.left + along,
        y: body.top + (Number(minute) - from) * perMin,
      };
    };
    const moved: { el: HTMLElement; dx: number; dy: number }[] = [];
    for (const el of root.querySelectorAll<HTMLElement>("[data-flip-key]")) {
      const id = el.dataset.flipKey as string;
      const place = el.dataset.place as string;
      now.set(id, place);
      const was = before.get(id);
      if (!glides || was === undefined || was === place) continue;
      const old = corner(was);
      const next = corner(place);
      if (!old || !next) continue;
      // A block already on its way starts from where it is on screen.
      const running = new DOMMatrixReadOnly(getComputedStyle(el).transform);
      moved.push({ el, dx: old.x - next.x + running.e, dy: old.y - next.y + running.f });
    }
    if (moved.length === 0) return;
    const easing = springEasing("spring-soft", root);
    for (const { el, dx, dy } of moved) {
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) continue;
      el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], {
        duration: 520,
        easing,
      });
    }
  });
}

/** The week before its first answer: the same columns, headers and hours, so nothing moves. */
export function WeekSkeleton({
  brand,
  spec,
  height,
}: {
  brand: OrvixBrand;
  spec: CalendarSpec;
  height: number;
}) {
  const [settled, measured] = useSettledWidth();
  return (
    <div
      aria-hidden="true"
      data-slot="calendar-week-skeleton"
      className={columnsClass}
      style={settledStyle(settled)}
    >
      <HeaderRuler brand={brand} spec={spec} />
      <div className="col-start-1 row-span-2 row-start-1 border-hairline border-e" />
      {["s0", "s1", "s2", "s3", "s4", "s5", "s6"].map((key, i) => (
        <div
          key={key}
          className="row-span-2 row-start-1 grid min-w-0 grid-cols-1 grid-rows-subgrid border-hairline border-e last:border-e-0"
          style={{ gridColumnStart: i + 2 }}
        >
          <div className="row-start-1 border-hairline border-b px-2 py-1.5">
            <span className="block h-3 w-10 max-w-full animate-pulse rounded bg-neutral-3" />
          </div>
          <div
            ref={i === 0 ? measured : undefined}
            data-day-body=""
            style={{ height }}
            className="cal-hours row-start-2"
          />
        </div>
      ))}
    </div>
  );
}
