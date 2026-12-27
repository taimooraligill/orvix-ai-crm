import type { AvailabilityException, Booking, Resource } from "@orvix-ai-crm/contracts";
import { Avatar, cn, Skeleton, StatusBadge } from "@orvix-ai-crm/ui";
import Video from "lucide-react/icons/video";
import { Fragment, useRef } from "react";
import { useFlip } from "../catalog/flip";
import type { OrvixBrand } from "../shell/brand-types";
import { term } from "../shell/brands";
import { clientName, clockRange, dayHeading, officeRange } from "./format";
import type { CalendarSpec } from "./spec";
import { agentDay, anyoneOpen, type CalendarDay, spanOn } from "./week";

/**
 * The agenda (ADR-0021 U1; design-system §11 "Calendar"): the week's 7 days as a list, at every
 * width (the only view on phones, the default on touch tablets). A closed day or a holiday is one
 * compact line, an empty open day says "No showings", then each day's exceptions (plain text in
 * 1.11a) and its showings as 44 px rows. Rows glide when a live change reorders them (FLIP), so
 * an arrival never shifts the rows below.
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
}: AgendaProps) {
  const list = useRef<HTMLOListElement>(null);
  const clientNoun = term(brand, "lead", 1);
  const showings = term(brand, "booking");
  const perDay = days.map((day) => ({
    day,
    rows: bookings
      .filter((b) => spanOn(day, Date.parse(b.start), Date.parse(b.end), zone) !== null)
      .filter((b) => Date.parse(b.start) >= day.start || days[0]?.date === day.date)
      .sort((a, b) => a.start.localeCompare(b.start)),
  }));
  useFlip(
    list,
    perDay.flatMap((d) => d.rows.map((r) => r.id)),
  );
  return (
    <ol
      ref={list}
      data-slot="calendar-agenda"
      aria-busy={busy || undefined}
      className={cn("m-0 grid list-none gap-3 p-0", busy && "opacity-60")}
    >
      {perDay.map(({ day, rows }) => {
        const agentDays = resources.map((r) => agentDay(r, day, exceptions, zone));
        const mine = agent ? agentDays.find((d) => d.resource.id === agent.id) : undefined;
        const open = mine ? mine.open : anyoneOpen(agentDays);
        const closed = open.length === 0;
        const headingId = `agenda-${day.date}`;
        const lines = (mine ? [mine] : agentDays).flatMap((d) => [
          ...d.timeOff.map((t) => ({
            key: t.exception.id,
            text: `${agent ? "" : `${d.resource.name} · `}Time off ${clockRange(spec, t.span.from, t.span.to)}${t.exception.note ? ` · ${t.exception.note}` : ""}`,
          })),
          ...d.extra.map((t) => ({
            key: t.exception.id,
            text: `${agent ? "" : `${d.resource.name} · `}Extra hours ${clockRange(spec, t.span.from, t.span.to)}${t.exception.note ? ` · ${t.exception.note}` : ""}`,
          })),
        ]);
        return (
          // A day card glides too when a showing above it comes or goes (the rows inside ride it).
          <li key={day.date} data-flip-key={`day-${day.date}`}>
            <section
              aria-labelledby={headingId}
              data-day={day.date}
              className={cn("card grid gap-2 p-4", closed && rows.length === 0 && "py-3")}
            >
              <h3
                id={headingId}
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
                <p className="m-0 text-foreground text-small">{day.holiday} · Closed</p>
              ) : closed ? (
                <p className="m-0 text-muted-foreground text-small">Closed</p>
              ) : mine ? (
                <p className="m-0 text-muted-foreground text-small">
                  Open{" "}
                  {mine.hours.map((s) => clockRange(spec, s.from, s.to)).join(", ") ||
                    "for extra hours only"}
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
                <ul className="m-0 grid list-none gap-1 p-0">
                  {lines.map((line) => (
                    <li key={line.key} className="text-muted-foreground text-small">
                      {line.text}
                    </li>
                  ))}
                </ul>
              ) : null}
              {rows.length > 0 ? (
                <ul className="m-0 grid list-none gap-1.5 p-0">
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
                <p className="m-0 text-muted-foreground text-small">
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
          {officeRange(spec, zone, Date.parse(booking.start), Date.parse(booking.end))}
          <span className="sr-only">, </span>
        </span>
        <span className="grid min-w-0 gap-0.5">
          {/* Data text takes its own direction (an English name keeps its start in RTL, 1.9b note). */}
          <span dir="auto" className="truncate font-[560] text-small">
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
