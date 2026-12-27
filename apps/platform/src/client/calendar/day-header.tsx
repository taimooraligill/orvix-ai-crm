import {
  Avatar,
  cn,
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
  StatusBadge,
} from "@orvix-ai-crm/ui";
import type { ReactNode } from "react";
import type { OrvixBrand } from "../shell/brand-types";
import { dayHeading, dayShort, kindLabel, spanText } from "./format";
import { hyphenate } from "./hyphens";
import type { CalendarSpec } from "./spec";
import type { CalendarDay, DayException } from "./week";

/**
 * A day's header in the week view (1.11b, ADR-0021 B3; design-system §11 "Calendar"): the weekday
 * and date, the holiday and clock-change notes, and one button for the day's time off and extra
 * hours. Its height is reserved, never taken from the week: `HeaderRuler`, an invisible header
 * holding the worst case of every part, sits in the same grid row, so CSS makes the row that tall at
 * the column's real width, with the real fonts. The skeleton has the same ruler.
 *
 * A line keeps 8 px of padding at each side while its widest word fits, gives that up before any
 * word breaks, and then breaks at a soft hyphen (`.cal-fit`, `.cal-word`).
 */

/** "Priya Raman, 2:00 – 6:00 PM, Closing appointment". */
export function exceptionDetails(spec: CalendarSpec, { exception, agent, span }: DayException) {
  return [agent.name, spanText(spec, span), exception.note].filter(Boolean).join(", ");
}

/** Each word is a box of its own, so the line takes its direction from its text, not the page. */
const Words = ({ text }: { text: string }) => (
  <bdi>
    {text.split(" ").map((word, i) => (
      // biome-ignore lint/suspicious/noArrayIndexKey: a fixed line of words.
      <span key={i}>
        {i > 0 ? " " : null}
        <span className="cal-word">{hyphenate(word)}</span>
      </span>
    ))}
  </bdi>
);

function Heading({
  weekday,
  day,
  today,
  id,
  name,
}: {
  weekday: string;
  day: string;
  today: boolean;
  id?: string;
  /** The full date for screen readers; without it the heading is only a measure. */
  name?: string;
}) {
  const Tag = name === undefined ? "div" : "h3";
  return (
    <div className="cal-fit">
      <Tag id={id} className="m-0 flex flex-wrap items-baseline gap-x-1.5 font-[600] text-small">
        {name === undefined ? null : <span className="sr-only">{name}</span>}
        <span aria-hidden="true" className="text-muted-foreground">
          {weekday}
        </span>
        <span
          aria-hidden="true"
          className="text-[1.25rem] text-foreground leading-none tabular-nums"
        >
          {day}
        </span>
        {today ? (
          <StatusBadge tone="neutral" className="cal-today h-5">
            Today
          </StatusBadge>
        ) : null}
      </Tag>
    </div>
  );
}

/** A holiday or clock-change note: seen here, heard in the day's summary. */
function Note({ text, strong }: { text: string; strong?: boolean }) {
  return (
    <div className="cal-fit">
      <p
        aria-hidden="true"
        data-day-note=""
        className={cn("m-0 text-caption", strong ? "text-foreground" : "text-muted-foreground")}
      >
        <Words text={text} />
      </p>
    </div>
  );
}

const holidayNote = (name: string) => `${name} · Closed`;

function clockNote(shift: number): string {
  const size = Math.abs(shift) === 60 ? "1 hour" : `${Math.abs(shift)} minutes`;
  return `Clocks go ${shift > 0 ? "forward" : "back"} ${size}`;
}

const buttonClass =
  "cal-fit w-full content-center rounded-[7px] border border-border bg-surface py-0.5 text-start font-[560] text-caption text-foreground hover:border-neutral-8 min-h-6 pointer-coarse:min-h-11 data-popup-open:border-neutral-8";

function Label({ text, agent, locale }: { text: string; agent?: string; locale: string }) {
  return (
    <span className="min-w-0">
      {agent === undefined ? null : (
        <>
          <Avatar
            name={agent}
            locale={locale}
            size="sm"
            className="size-4 align-top text-[0.5rem]"
          />{" "}
        </>
      )}
      <Words text={text} />
    </span>
  );
}

/** "2 changes" (any number of time off and extra hours in one day). */
const manyLabel = (n: number, locale: string) => `${n.toLocaleString(locale)} changes`;

function ExceptionButton({
  brand,
  spec,
  day,
  exceptions,
  everyone,
  onOpen,
  initiallyOpen,
}: {
  brand: OrvixBrand;
  spec: CalendarSpec;
  day: CalendarDay;
  exceptions: readonly DayException[];
  /** "All agents": the agent's monogram says whose it is. */
  everyone: boolean;
  onOpen: (id: string) => void;
  initiallyOpen?: boolean;
}) {
  const [first] = exceptions;
  if (first === undefined) return null;
  const when = dayHeading(spec.locale, day.date);
  if (exceptions.length === 1) {
    return (
      <button
        type="button"
        data-open-exception={first.exception.id}
        onClick={() => onOpen(first.exception.id)}
        className={buttonClass}
      >
        {/* The name goes on from the visible words (WCAG 2.5.3). */}
        <span className="min-w-0">
          <Label
            text={kindLabel(first.exception.kind)}
            agent={everyone ? first.agent.name : undefined}
            locale={brand.locale}
          />
          <span className="sr-only">
            , {exceptionDetails(spec, first)}, {when}
          </span>
        </span>
      </button>
    );
  }
  const label = manyLabel(exceptions.length, spec.locale);
  return (
    <Popover defaultOpen={initiallyOpen}>
      <PopoverTrigger
        data-day-exceptions={day.date}
        data-holds-exceptions={exceptions.map((e) => e.exception.id).join(" ")}
        className={buttonClass}
      >
        <span className="min-w-0">
          <Label text={label} locale={brand.locale} />
          <span className="sr-only"> to the hours, {when}</span>
        </span>
      </PopoverTrigger>
      <PopoverContent className="grid w-72 gap-2" data-slot="day-exceptions">
        <PopoverTitle className="m-0 font-[600] text-small">
          {label} on {when}
        </PopoverTitle>
        <ul className="m-0 grid list-none gap-1 p-0">
          {exceptions.map((item) => (
            <li key={item.exception.id}>
              <button
                type="button"
                data-open-exception={item.exception.id}
                onClick={() => onOpen(item.exception.id)}
                className="grid min-h-11 w-full grid-cols-[auto_1fr] items-center gap-x-2.5 rounded-[8px] px-2 py-1 text-start hover:bg-neutral-3"
              >
                <Avatar name={item.agent.name} locale={brand.locale} size="sm" />
                <span className="grid min-w-0">
                  <span className="text-small">
                    <span className="font-[600]">{kindLabel(item.exception.kind)}</span>{" "}
                    <bdi className="tabular-nums">{spanText(spec, item.span)}</bdi>
                  </span>
                  <span
                    dir="auto"
                    className="align-with-page truncate text-caption text-muted-foreground"
                  >
                    {item.agent.name}
                    {item.exception.note ? ` · ${item.exception.note}` : ""}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}

const headClass = "cal-head grid content-start gap-0.5 py-1.5";

export function DayHeader({
  brand,
  spec,
  day,
  exceptions,
  everyone,
  headingId,
  summary,
  onOpen,
  initiallyOpen,
}: {
  brand: OrvixBrand;
  spec: CalendarSpec;
  day: CalendarDay;
  exceptions: readonly DayException[];
  everyone: boolean;
  headingId: string;
  summary: string;
  onOpen: (id: string) => void;
  /** State pages: the day's list open. */
  initiallyOpen?: boolean;
}) {
  const { weekday, day: number } = dayShort(spec.locale, day.date);
  return (
    <header
      data-day-header=""
      className={cn("row-start-1 border-hairline border-b", day.holiday !== null && "cal-holiday")}
    >
      <div className={headClass}>
        <Heading
          id={headingId}
          name={dayHeading(spec.locale, day.date)}
          weekday={weekday}
          day={number}
          today={day.today}
        />
        {day.holiday === null ? null : <Note text={holidayNote(day.holiday)} strong />}
        {day.clockShift === 0 ? null : <Note text={clockNote(day.clockShift)} />}
        <p className="sr-only">{summary}</p>
        {exceptions.length === 0 ? null : (
          <div className="cal-fit cal-fit-tight">
            <ExceptionButton
              brand={brand}
              spec={spec}
              day={day}
              exceptions={exceptions}
              everyone={everyone}
              onOpen={onOpen}
              initiallyOpen={initiallyOpen}
            />
          </div>
        )}
      </div>
    </header>
  );
}

/** Every version of one part in the same cell: the cell is as tall as the tallest. */
const Stack = ({ children }: { children: ReactNode }) => (
  <div className="cal-stack">{children}</div>
);

/**
 * The worst case of every part of a header, invisible, in the first day's place. The taller of the
 * holiday line and the clock-change note counts, and their sum only when one of the vertical's
 * holidays can fall on a day the clocks change.
 */
export function HeaderRuler({ brand, spec }: { brand: OrvixBrand; spec: CalendarSpec }) {
  const holidays = spec.holidays.map(holidayNote);
  const clocks = [60, -60].map(clockNote);
  // 1 to 7 January 2024: every weekday, each with a date of two digits' width.
  const week = Array.from({ length: 7 }, (_, i) => dayShort(spec.locale, `2024-01-0${i + 1}`));
  const notes = (texts: readonly string[], strong?: boolean) => (
    <Stack>
      {texts.map((text) => (
        <Note key={text} text={text} strong={strong} />
      ))}
    </Stack>
  );
  const labels: [string, string | undefined][] = [
    ["Time off", "W W"],
    ["Extra hours", "W W"],
    [manyLabel(88, spec.locale), undefined],
  ];
  return (
    <div
      aria-hidden="true"
      inert
      data-header-ruler=""
      className="invisible col-start-2 row-start-1 border-b"
    >
      <div className={headClass}>
        <Stack>
          {week.map(({ weekday }) => (
            <Heading
              key={weekday}
              weekday={weekday}
              day={dayShort(spec.locale, "2024-01-28").day}
              today
            />
          ))}
        </Stack>
        {spec.holidayOnClockChange ? (
          <>
            {notes(holidays, true)}
            {notes(clocks)}
          </>
        ) : (
          notes([...holidays, ...clocks])
        )}
        <Stack>
          {labels.map(([text, agent]) => (
            <div key={text} className="cal-fit cal-fit-tight">
              <span className={buttonClass}>
                <Label text={text} agent={agent} locale={brand.locale} />
              </span>
            </div>
          ))}
        </Stack>
      </div>
    </div>
  );
}
