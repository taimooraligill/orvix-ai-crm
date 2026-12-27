import type { Booking } from "@orvix-ai-crm/contracts";
import { addDays, localDateOf, weekStartOf } from "@orvix-ai-crm/core";
import {
  Avatar,
  Button,
  cn,
  Field,
  FieldLabel,
  Segmented,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  StatusBadge,
  useToast,
} from "@orvix-ai-crm/ui";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import CalendarDays from "lucide-react/icons/calendar-days";
import ChevronLeft from "lucide-react/icons/chevron-left";
import ChevronRight from "lucide-react/icons/chevron-right";
import CircleAlert from "lucide-react/icons/circle-alert";
import ListIcon from "lucide-react/icons/list";
import {
  Fragment,
  lazy,
  type ReactNode,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { ApiError } from "../api/client";
import { useRealtime } from "../realtime/context";
import { localWrites } from "../realtime/local-writes";
import type { OrvixBrand } from "../shell/brand-types";
import { term } from "../shell/brands";
import { useDelayedDeletes } from "../shell/delayed-delete";
import { useMediaQuery } from "../shell/hooks";
import { Agenda, AgendaSkeleton } from "./agenda";
import { useCalendarEnv } from "./api";
import type { SheetPreview } from "./booking-sheet";
import { clientName, hoursSummary, weekLabel, zoneLine } from "./format";
import { refreshAfterWrite, weekQuery } from "./queries";
import type { CalendarSearch } from "./search";
import type { CalendarSpec } from "./spec";
import { configRange, hoursRange, visibleBookings, weekDays, weekExtents } from "./week";
import { HOUR_PX, WeekSkeleton, WeekView } from "./week-view";

/**
 * The calendar page body (ADR-0021; design-system §11 "Calendar"), router-agnostic so the state
 * pages render it too: the view switcher and the agent Select (into the header's actions), the
 * week bar (Previous week, Today, Next week, the range, the zone line, the agent's hours), the week
 * grid or the agenda, and the booking sheet (loaded on intent, kept mounted while it animates out).
 * A cancel is sent later with Undo (D5).
 */

const BookingSheet = lazy(() => import("./booking-sheet"));
export const prefetchBookingSheet = (): void => void import("./booking-sheet");

export interface CalendarPatch {
  view?: "week" | "agenda" | undefined;
  week?: string | undefined;
  agent?: string | undefined;
}

export interface CalendarScreenProps {
  brand: OrvixBrand;
  spec: CalendarSpec;
  search: CalendarSearch;
  /** Replaces the URL's week, view or agent (no history entry, no scroll reset). */
  onPatch: (patch: CalendarPatch) => void;
  /** Opens `?booking=<id>` (one history entry). */
  onOpenBooking: (id: string) => void;
  onCloseBooking: () => void;
  onOpenClient: (id: string) => void;
  onOpenProperty: (id: string) => void;
  header: (actions: ReactNode) => ReactNode;
  /** State pages: the sheet in a fixed state, a fixed pointer kind. */
  sheetPreview?: SheetPreview;
  coarse?: boolean;
  /** State pages: showings shown tinted from the start (a live change, frozen for screenshots). */
  staticHighlight?: ReadonlySet<string>;
}

export function CalendarScreen({
  brand,
  spec,
  search,
  onPatch,
  onOpenBooking,
  onCloseBooking,
  onOpenClient,
  onOpenProperty,
  header,
  sheetPreview,
  coarse: coarseProp,
  staticHighlight,
}: CalendarScreenProps) {
  const env = useCalendarEnv();
  const client = useQueryClient();
  const toast = useToast();
  const deletes = useDelayedDeletes();
  const realtime = useRealtime();
  const phone = !useMediaQuery("(min-width: 768px)");
  const coarseQuery = useMediaQuery("(pointer: coarse)");
  const coarse = coarseProp ?? coarseQuery;
  const now = env.now();
  const zone = spec.timeZone;
  const today = localDateOf(now, zone);
  const weekStart = weekStartOf(search.week ?? today, spec.firstDay);
  const from = weekStart;
  const to = addDays(weekStart, 6);
  const view: "week" | "agenda" = phone ? "agenda" : (search.view ?? (coarse ? "agenda" : "week"));

  const week = useQuery(weekQuery(env, from, to));
  // While the next week loads, the previous one stays (dimmed) at the same height (note 5).
  const settled = useRef<{ start: string } | null>(null);
  if (week.data && !week.isPlaceholderData) settled.current = { start: weekStart };
  const shownStart = week.isPlaceholderData && settled.current ? settled.current.start : weekStart;
  const busy = week.isPlaceholderData;
  const data = week.data;

  const resources = data?.resources ?? [];
  const agent = resources.find((r) => r.key === search.agent) ?? null;
  const days = weekDays(shownStart, data?.timeZone ?? zone, today, data?.holidays ?? []);
  const confirmed = data ? visibleBookings(data.bookings, null, (id) => deletes.isHidden(id)) : [];
  const shown = agent ? confirmed.filter((b) => b.resource.id === agent.id) : confirmed;
  // The hours come from every agent, so switching agents never changes the grid's height.
  const range = data
    ? hoursRange(
        resources,
        weekExtents(
          days,
          [...confirmed, ...data.exceptions.filter((e) => e.kind === "extra")],
          data.timeZone,
        ),
        spec.openMinutes,
      )
    : configRange(spec.openMinutes);
  const layoutKey = `${shownStart}|${agent?.id ?? "all"}|${view}`;
  const highlightOf = (id: string): "live" | "static" | undefined =>
    realtime.live.has(id) ? "live" : staticHighlight?.has(id) ? "static" : undefined;

  // ── The booking sheet: loaded on intent, kept mounted while it animates out ──
  const [sheetId, setSheetId] = useState<string | undefined>(search.booking);
  useEffect(() => {
    if (search.booking) setSheetId(search.booking);
  }, [search.booking]);
  // The sheet's code arrives when the page is idle, so the first open doesn't wait for it.
  useEffect(() => {
    const timer = window.setTimeout(prefetchBookingSheet, 1500);
    return () => window.clearTimeout(timer);
  }, []);

  const label = weekLabel(spec.locale, weekStart);
  const [announce, setAnnounce] = useState("");
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    setAnnounce(`Week of ${label}`);
  }, [label]);

  const clientNoun = term(brand, "lead", 1);
  const noun = term(brand, "booking", 1).toLocaleLowerCase(brand.locale);
  /** The showing to focus once the sheet has closed after a cancel (the next one in time order). */
  const focusNext = useRef<string | null>(null);

  // ── Cancel (D5): the sheet closes, the showing leaves, the request goes once the toast has gone ──
  const cancel = useCallback(
    (booking: Booking) => {
      const who = clientName(booking, clientNoun, brand.locale);
      // Focus moves to the next showing in time order (or the week's heading) once it's gone.
      const ids = [...document.querySelectorAll<HTMLElement>("[data-open-booking]")].map(
        (el) => el.dataset.openBooking as string,
      );
      const at = ids.indexOf(booking.id);
      const next =
        at === -1 ? ids.find((other) => other !== booking.id) : (ids[at + 1] ?? ids[at - 1]);
      focusNext.current = next ?? null;
      onCloseBooking();
      deletes.start(
        {
          id: booking.id,
          deleted: `Cancelled the ${noun} for ${who}`,
          failed: `Couldn't cancel the ${noun} for ${who}`,
          failedDescription: "It's back on the calendar. Try again in a moment.",
          send: ({ keepalive }) => {
            localWrites.add("tab", [booking.id, booking.lead?.id ?? ""]);
            return env.api.cancel(booking.id, { version: booking.version }, { keepalive });
          },
          settle: () => refreshAfterWrite(client, booking),
          failure: (error) =>
            error instanceof ApiError && error.code === "STALE_VERSION"
              ? {
                  title: `This ${noun} changed since you opened it`,
                  description: "It's back on the calendar.",
                  action: { label: `Open ${noun}`, run: () => onOpenBooking(booking.id) },
                }
              : undefined,
          onUndo: () =>
            requestAnimationFrame(() =>
              document
                .querySelector<HTMLElement>(`[data-open-booking="${CSS.escape(booking.id)}"]`)
                ?.focus(),
            ),
        },
        toast,
      );
    },
    [
      brand.locale,
      client,
      clientNoun,
      deletes,
      env.api,
      noun,
      onCloseBooking,
      onOpenBooking,
      toast,
    ],
  );

  // The header's actions: only the view switch, from 768 px (the agent Select sits in the week bar,
  // owner 1.11a round 2, so the header keeps the other admin pages' rhythm).
  const actions = phone ? null : (
    <Segmented<"week" | "agenda">
      label="View"
      size="sm"
      value={view}
      onValueChange={(next) => onPatch({ view: next })}
      options={[
        {
          value: "week",
          label: (
            <span className="inline-flex items-center gap-1.5">
              <CalendarDays aria-hidden="true" className="size-3.5" />
              Week
            </span>
          ),
        },
        {
          value: "agenda",
          label: (
            <span className="inline-flex items-center gap-1.5">
              <ListIcon aria-hidden="true" className="size-3.5" />
              Agenda
            </span>
          ),
        },
      ]}
    />
  );

  const hourPx = coarse ? HOUR_PX.coarse : HOUR_PX.fine;
  // The screen owns its spacing, as the catalog's and the knowledge base's do (owner, 1.11a round 2):
  // the same 20 px under the header on the live page and on the state pages, whatever wraps it.
  return (
    <div data-calendar="" className="grid gap-5">
      {header(actions)}
      <section aria-labelledby="calendar-week-label" className="grid gap-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="icon"
              aria-label="Previous week"
              onClick={() => onPatch({ week: addDays(weekStart, -7) })}
            >
              <ChevronLeft aria-hidden="true" className="size-4 rtl:-scale-x-100" />
            </Button>
            <Button variant="smoked" size="sm" onClick={() => onPatch({ week: undefined })}>
              Today
            </Button>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Next week"
              onClick={() => onPatch({ week: addDays(weekStart, 7) })}
            >
              <ChevronRight aria-hidden="true" className="size-4 rtl:-scale-x-100" />
            </Button>
          </div>
          <h2
            id="calendar-week-label"
            data-week-heading=""
            tabIndex={-1}
            // On phones the range has a line of its own, so a longer one never moves the page.
            className="m-0 font-[620] text-[1.0625rem] text-foreground outline-none max-sm:basis-full"
          >
            {label}
          </h2>
          <p className="sr-only" aria-live="polite">
            {announce}
          </p>
          {/* At the bar's end from 768 px; its own line below, so a longer range never moves it. */}
          <AgentSelect
            brand={brand}
            agents={resources.map((r) => ({ key: r.key, name: r.name }))}
            value={agent?.key}
            onChange={(key) => onPatch({ agent: key })}
            className="max-md:basis-full md:ms-auto"
          />
        </div>
        <p className="m-0 text-muted-foreground text-small">{zoneLine(spec.locale, zone, now)}</p>
        {agent ? (
          <p className="m-0 flex flex-wrap items-center gap-2 text-foreground text-small">
            <Avatar name={agent.name} locale={brand.locale} size="sm" />
            <span className="font-[560]">{agent.name}</span>
            <span className="text-muted-foreground">
              {hoursSummary(spec, spec.firstDay, agent.weeklyHours)
                .split(" · ")
                .map((run, i, all) => (
                  // Each time range stays on one line; a day's ranges may wrap after a comma.
                  <span key={run}>
                    {run.split(", ").map((part, j, parts) => (
                      <Fragment key={part}>
                        <span className="whitespace-nowrap">
                          {part}
                          {j < parts.length - 1 ? "," : ""}
                        </span>
                        {j < parts.length - 1 ? " " : ""}
                      </Fragment>
                    ))}
                    {i < all.length - 1 ? " · " : ""}
                  </span>
                ))}
            </span>
            {agent.origin === "inherited" ? <StatusBadge tone="demo">From demo</StatusBadge> : null}
          </p>
        ) : null}
        {week.isError && !data ? (
          <div role="alert" className="card grid justify-items-start gap-3 p-6">
            <p className="m-0 flex items-center gap-2 font-[560] text-foreground">
              <CircleAlert aria-hidden="true" className="size-4 text-danger-text" />
              Couldn't load the calendar
            </p>
            <p className="m-0 text-muted-foreground text-small">
              Check your connection and try again.
            </p>
            <Button onClick={() => void week.refetch()}>Try again</Button>
          </div>
        ) : !data ? (
          view === "week" ? (
            <WeekSkeleton
              height={
                (configRange(spec.openMinutes).to - configRange(spec.openMinutes).from) *
                (hourPx / 60)
              }
            />
          ) : (
            <AgendaSkeleton />
          )
        ) : view === "week" ? (
          <WeekView
            brand={brand}
            spec={spec}
            zone={data.timeZone}
            days={days}
            resources={resources}
            agent={agent}
            bookings={shown}
            exceptions={data.exceptions}
            range={range}
            coarse={coarse}
            now={now}
            busy={busy}
            highlightOf={highlightOf}
            layoutKey={layoutKey}
            onOpen={onOpenBooking}
          />
        ) : (
          <Agenda
            brand={brand}
            spec={spec}
            zone={data.timeZone}
            days={days}
            resources={resources}
            agent={agent}
            bookings={shown}
            exceptions={data.exceptions}
            busy={busy}
            highlightOf={highlightOf}
            onOpen={onOpenBooking}
          />
        )}
      </section>
      {sheetId ? (
        <Suspense fallback={null}>
          <BookingSheet
            brand={brand}
            spec={spec}
            id={sheetId}
            open={search.booking === sheetId}
            phone={phone}
            resources={resources}
            holidays={data?.holidays ?? []}
            focusAfterClose={() => {
              const target = focusNext.current;
              focusNext.current = null;
              return target
                ? document.querySelector<HTMLElement>(`[data-open-booking="${CSS.escape(target)}"]`)
                : null;
            }}
            onClose={onCloseBooking}
            onCancel={cancel}
            onOpenClient={onOpenClient}
            onOpenProperty={onOpenProperty}
            preview={sheetPreview}
          />
        </Suspense>
      ) : null}
    </div>
  );
}

const ALL = "__all";

function AgentSelect({
  brand,
  agents,
  value,
  onChange,
  className,
}: {
  brand: OrvixBrand;
  agents: readonly { key: string; name: string }[];
  value: string | undefined;
  onChange: (key: string | undefined) => void;
  className?: string;
}) {
  const label = term(brand, "resource", 1);
  const items: Record<string, string> = {
    [ALL]: `All ${term(brand, "resource").toLocaleLowerCase(brand.locale)}`,
    ...Object.fromEntries(agents.map((a) => [a.key, a.name])),
  };
  // The label sits beside the control, so the bar stays one control high.
  return (
    <Field className={cn("flex items-center gap-2", className)}>
      <FieldLabel className="text-small">{label}</FieldLabel>
      <Select
        value={value ?? ALL}
        items={items}
        onValueChange={(next) =>
          onChange(next === ALL || next === null ? undefined : (next as string))
        }
      >
        <SelectTrigger data-filter="agent" className="w-44">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {Object.entries(items).map(([key, text]) => (
            // Each agent with their monogram (design-system §11); typeahead reads the name alone.
            <SelectItem key={key} value={key} label={text}>
              {key === ALL ? (
                text
              ) : (
                <span className="flex min-w-0 items-center gap-2">
                  <Avatar name={text} locale={brand.locale} size="sm" className="size-5" />
                  <span className="truncate">{text}</span>
                </span>
              )}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  );
}
