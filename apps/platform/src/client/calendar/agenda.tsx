import type { AvailabilityException, Booking, Resource } from "@orvix-ai-crm/contracts";
import { Avatar, cn, Skeleton, StatusBadge } from "@orvix-ai-crm/ui";
import Video from "lucide-react/icons/video";
import { Fragment, useRef } from "react";
import { useFlip } from "../catalog/flip";
import type { OrvixBrand } from "../shell/brand-types";
import { term } from "../shell/brands";
import { clientName, clockRange, dayHeading, kindLabel, officeRange, spanText } from "./format";
import type { CalendarSpec } from "./spec";
import {
  agentDay,
  anyoneOpen,
  type CalendarDay,
  dayExceptions,
  type ExceptionSpan,
  spanOn,
} from "./week";

/**
 * The agenda (ADR-0021 U1; design-system §11 "Calendar"): the week's 7 days as a list, at every
 * width (the only view on phones, the default on touch tablets). A closed day or a holiday is one
 * compact line, an empty open day says "No showings", then each day's time off and extra hours and
 * its showings, all as 44 px rows that open their sheet. Rows and day cards glide when anything
 * above them comes, goes or changes height (FLIP), so an arrival never shifts the rows below.
 */

export interface AgendaProps {
  brand: OrvixBrand;
  spec: CalendarSpec;
  zone: string;
  days: readonly CalendarDay[];
  resources: readonly Resource[];
  agent: Resource | null;
  bookings: readonly Booking[];
  exceptions: readonly AvailabilityException[];
  busy: boolean;
  /** A showing's tint: `live` fades over 1.6 s (1.9b), `static` holds (state pages). */
  highlightOf: (id: string) => "live" | "static" | undefined;
  onOpen: (id: string) => void;
  /** Opens a day's time off or extra hours (1.11b). */
  onOpenException: (id: string) => void;
}

export function Agenda({
  brand,
  spec,
  zone,
  days,
  resources,
  agent,
  bookings,
  exceptions,
  busy,
  highlightOf,
  onOpen,
  onOpenException,
}: AgendaProps) {
  const list = useRef<HTMLOListElement>(null);
  const clientNoun = term(brand, "lead", 1);
  const showings = term(brand, "booking");
  const perDay = days.map((day) => {
    const agentDays = resources.map((r) => agentDay(r, day, exceptions, zone));
    const mine = agent ? agentDays.find((d) => d.resource.id === agent.id) : undefined;
    return {
      day,
      mine,
      closed: (mine ? mine.open : anyoneOpen(agentDays)).length === 0,
      hours: mine ? mine.hours.map((s) => clockRange(spec, s.from, s.to)).join(", ") : "",
      lines: dayExceptions(mine ? [mine] : agentDays),
      rows: bookings
        .filter((b) => spanOn(day, Date.parse(b.start), Date.parse(b.end), zone) !== null)
        .filter((b) => Date.parse(b.start) >= day.start || days[0]?.date === day.date)
        .sort((a, b) => a.start.localeCompare(b.start)),
    };
  });
  // Everything that can change a card's height: when any of it does, the cards and rows glide.
  useFlip(
    list,
    perDay.flatMap((d) => [
      `${d.day.date} ${d.closed} ${d.hours}`,
      ...d.lines.map((line) => line.exception.id),
      ...d.rows.map((r) => r.id),
    ]),
  );
  return (
    <ol
      ref={list}
      data-slot="calendar-agenda"
      aria-busy={busy || undefined}
      className={cn("m-0 grid list-none gap-3 p-0", busy && "opacity-60")}
    >
      {perDay.map(({ day, rows, mine, closed, hours, lines }) => {
        const headingId = `agenda-${day.date}`;
        return (
          // A day card glides too when a showing above it comes or goes (the rows inside ride it), and
          // so does each part of it: time off coming back pushes the showings below it down.
          <li key={day.date} data-flip-key={`day-${day.date}`}>
            <section
              aria-labelledby={headingId}
              data-day={day.date}
              className={cn("card grid gap-2 p-4", closed && rows.length === 0 && "py-3")}
            >
              <h3
                id={headingId}
                data-flip-key={`title-${day.date}`}
                className="m-0 flex flex-wrap items-center gap-2 font-[600] text-small"
              >
                {dayHeading(spec.locale, day.date)}
                {day.today ? (
                  <StatusBadge tone="neutral" className="h-5">
                    Today
                  </StatusBadge>
                ) : null}
              </h3>
              {day.holiday !== null ? (
                <p data-flip-key={`hours-${day.date}`} className="m-0 text-foreground text-small">
                  {day.holiday} · Closed
                </p>
              ) : closed || mine ? (
                <p
                  data-flip-key={`hours-${day.date}`}
                  className="m-0 text-muted-foreground text-small"
                >
                  {closed ? "Closed" : `Open ${hours || "for extra hours only"}`}
                </p>
              ) : null}
              {day.clockShift !== 0 ? (
                <p className="m-0 text-muted-foreground text-small">
                  Clocks go {day.clockShift > 0 ? "forward" : "back"}{" "}
                  {Math.abs(day.clockShift) === 60
                    ? "1 hour"
                    : `${Math.abs(day.clockShift)} minutes`}
                </p>
              ) : null}
              {lines.length > 0 ? (
                <ul className="m-0 grid list-none gap-1.5 p-0">
                  {lines.map((line) => (
                    <li
                      key={line.exception.id}
                      data-flip-key={`exception-${line.exception.id}-${day.date}`}
                    >
                      <ExceptionRow
                        spec={spec}
                        line={line}
                        owner={agent ? undefined : line.agent}
                        locale={brand.locale}
                        onOpen={onOpenException}
                      />
                    </li>
                  ))}
                </ul>
              ) : null}
              {rows.length > 0 ? (
                <ul
                  data-flip-key={`showings-${day.date}`}
                  className="m-0 grid list-none gap-1.5 p-0"
                >
                  {rows.map((booking) => (
                    <li key={booking.id} data-flip-key={booking.id}>
                      <AgendaRow
                        spec={spec}
                        zone={zone}
                        booking={booking}
                        highlight={highlightOf(booking.id)}
                        clientNoun={clientNoun}
                        locale={brand.locale}
                        onOpen={onOpen}
                      />
                    </li>
                  ))}
                </ul>
              ) : closed ? null : (
                <p
                  data-flip-key={`showings-${day.date}`}
                  className="m-0 text-muted-foreground text-small"
                >
                  No {showings.toLocaleLowerCase(spec.locale)}
                </p>
              )}
            </section>
          </li>
        );
      })}
    </ol>
  );
}

/** In the padding before its part, which the line's start cuts off: a dot only ever sits between two. */
const dot = (
  <span aria-hidden="true" className="absolute start-1.5 font-normal text-muted-foreground">
    ·
  </span>
);

/** "Priya Raman · Time off 2:00 – 6:00 PM · Closing appointment", with its band's pattern. */
function ExceptionRow({
  spec,
  line: { exception, span },
  owner,
  locale,
  onOpen,
}: {
  spec: CalendarSpec;
  line: ExceptionSpan;
  /** Whose it is, under "All agents". */
  owner: Resource | undefined;
  locale: string;
  onOpen: (id: string) => void;
}) {
  return (
    <button
      type="button"
      data-open-exception={exception.id}
      onClick={() => onOpen(exception.id)}
      className="grid min-h-11 w-full grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 rounded-[10px] border border-border bg-surface-2 px-3 py-2 text-start text-small hover:border-neutral-8"
    >
      <span
        aria-hidden="true"
        className={cn(
          "relative size-5 rounded-[5px]",
          exception.kind === "blackout" ? "cal-timeoff" : "cal-extra",
        )}
      />
      <span className="min-w-0 overflow-hidden">
        <span className="-ms-4 flex flex-wrap items-center">
          {owner ? (
            <span className="flex items-center gap-1.5 ps-4 text-foreground">
              <Avatar
                name={owner.name}
                locale={locale}
                size="sm"
                className="size-5 text-[0.5625rem]"
              />
              {owner.name}
              <span className="sr-only">, </span>
            </span>
          ) : null}
          <span className="relative ps-4 font-[560] text-foreground">
            {owner ? dot : null}
            {kindLabel(exception.kind)} <bdi className="tabular-nums">{spanText(spec, span)}</bdi>
          </span>
          {exception.note ? (
            <span className="relative min-w-0 ps-4 text-muted-foreground">
              {dot}
              <span className="sr-only">, </span>
              <span dir="auto" className="block truncate">
                {exception.note}
              </span>
            </span>
          ) : null}
        </span>
      </span>
    </button>
  );
}

function AgendaRow({
  spec,
  zone,
  booking,
  highlight,
  clientNoun,
  locale,
  onOpen,
}: {
  spec: CalendarSpec;
  zone: string;
  booking: Booking;
  highlight: "live" | "static" | undefined;
  clientNoun: string;
  locale: string;
  onOpen: (id: string) => void;
}) {
  const virtual = booking.service.key.includes("virtual");
  return (
    <button
      type="button"
      data-open-booking={booking.id}
      data-highlight={highlight}
      onClick={() => onOpen(booking.id)}
      className={cn(
        "cal-block relative grid min-h-11 w-full grid-cols-[minmax(0,auto)_minmax(0,1fr)] items-center gap-x-3 gap-y-0.5 rounded-[10px] border border-border bg-surface px-3 py-2 text-start hover:border-neutral-8 max-sm:grid-cols-1",
        highlight === "live" && "cal-rise",
      )}
    >
      {/* A new time is new text: keyed by the times, it replaces the old in place instead of moving
          (from 640 px the time column is as wide as its text, so a shorter time slid the client). */}
      <Fragment key={`${booking.start}|${booking.end}`}>
        {/* The name is the row's own text (WCAG 2.5.3); separators are hidden, commas read instead. */}
        <span className="font-[600] text-small tabular-nums">
          <bdi>{officeRange(spec, zone, Date.parse(booking.start), Date.parse(booking.end))}</bdi>
          <span className="sr-only">, </span>
        </span>
        <span className="grid min-w-0 gap-0.5">
          {/* Data text takes its own direction (an English name keeps its start in RTL, 1.9b note). */}
          <span dir="auto" className="align-with-page truncate font-[560] text-small">
            {clientName(booking, clientNoun, locale)}
            {booking.catalogItem ? (
              <span className="font-normal text-muted-foreground">
                <span aria-hidden="true"> · </span>
                <span className="sr-only">, </span>
                {booking.catalogItem.title}
              </span>
            ) : null}
          </span>
          <span className="flex min-w-0 items-center gap-1.5 text-caption text-muted-foreground">
            <Avatar
              name={booking.resource.name}
              locale={locale}
              size="sm"
              className="size-5 text-[0.5625rem]"
            />
            <span className="sr-only">, </span>
            <span className="truncate">{booking.resource.name}</span>
            <span aria-hidden="true">·</span>
            <span className="sr-only">, </span>
            {virtual ? <Video aria-hidden="true" className="size-3 shrink-0" /> : null}
            <span className="truncate">{booking.service.name}</span>
          </span>
        </span>
      </Fragment>
    </button>
  );
}

export function AgendaSkeleton() {
  return (
    <div aria-hidden="true" className="grid gap-3">
      {["s0", "s1", "s2", "s3"].map((i) => (
        <div key={i} className="card grid gap-2 p-4">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-11 w-full" />
        </div>
      ))}
    </div>
  );
}
