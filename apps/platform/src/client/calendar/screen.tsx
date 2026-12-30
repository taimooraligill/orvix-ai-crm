import type { AvailabilityException, Booking, Resource } from "@orvix-ai-crm/contracts";
import { addDays, localDateOf, weekStartOf } from "@orvix-ai-crm/core";
import {
  Avatar,
  Button,
  cn,
  Field,
  FieldLabel,
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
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
import CalendarOff from "lucide-react/icons/calendar-off";
import CalendarPlus from "lucide-react/icons/calendar-plus";
import ChevronLeft from "lucide-react/icons/chevron-left";
import ChevronRight from "lucide-react/icons/chevron-right";
import CircleAlert from "lucide-react/icons/circle-alert";
import Clock from "lucide-react/icons/clock";
import ListIcon from "lucide-react/icons/list";
import {
  Fragment,
  lazy,
  type ReactNode,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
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
import type { ExceptionKind } from "./exception";
import type { ExceptionPreview } from "./exception-sheet";
import { clientName, exceptionWhen, hoursSummary, kindLabel, weekLabel, zoneLine } from "./format";
import type { HoursPreview } from "./hours-editor";
import { refreshAfterAvailability, refreshAfterWrite, weekQuery, writeException } from "./queries";
import type { CalendarSearch } from "./search";
import { useTextScale } from "./settled";
import type { CalendarSpec } from "./spec";
import {
  configRange,
  hoursRange,
  laterDay,
  type Span,
  visibleBookings,
  weekDays,
  weekExtents,
  widenTo,
} from "./week";
import { HOUR_PX, WeekSkeleton, WeekView } from "./week-view";

/**
 * The calendar page body (ADR-0021; design-system §11 "Calendar"), router-agnostic so the state
 * pages render it too: the view switcher (into the header's actions), the week bar (Previous week,
 * Today, Next week, the range, the agent Select), the zone line with its three quiet actions, the
 * agent's hours, the week grid or the agenda, and one sheet at a time: a booking, an agent's hours
 * or an exception, each loaded on intent. A cancel or a delete is sent later with Undo (D5).
 *
 * The hour range and the agent's hours line are held between inputs (1.11b, B9): both sit above or
 * around everything else, so a change nobody here made (another tab, a late answer) would move the
 * whole page. They catch up at the next input, and a showing outside the range widens it at once.
 */

const BookingSheet = lazy(() => import("./booking-sheet"));
export const prefetchBookingSheet = (): void => void import("./booking-sheet");
const HoursEditor = lazy(() => import("./hours-editor"));
const prefetchHours = (): void => void import("./hours-editor");
const ExceptionSheet = lazy(() => import("./exception-sheet"));
const prefetchException = (): void => void import("./exception-sheet");

/** The one sheet to open: a booking, an agent's hours, or an exception (`new`, or its ID). */
export type SheetTarget = { booking: string } | { hours: string } | { exception: string };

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
  /** Opens a sheet (one history entry, or none with `replace`), and with `week` shows that week. */
  onOpenSheet: (sheet: SheetTarget, options?: { week?: string; replace?: boolean }) => void;
  onCloseSheet: () => void;
  onOpenClient: (id: string) => void;
  onOpenProperty: (id: string) => void;
  header: (actions: ReactNode) => ReactNode;
  /** State pages: a sheet in a fixed state, a list open, a fixed pointer kind. */
  sheetPreview?: SheetPreview;
  hoursPreview?: HoursPreview;
  exceptionPreview?: ExceptionPreview;
  /** What `?exception=new` adds on a state page. */
  newKind?: ExceptionKind;
  openDay?: string;
  openAgents?: boolean;
  coarse?: boolean;
  /** State pages: showings shown tinted from the start (a live change, frozen for screenshots). */
  staticHighlight?: ReadonlySet<string>;
}

export function CalendarScreen({
  brand,
  spec,
  search,
  onPatch,
  onOpenSheet,
  onCloseSheet,
  onOpenClient,
  onOpenProperty,
  header,
  sheetPreview,
  hoursPreview,
  exceptionPreview,
  newKind: newKindProp,
  openDay,
  openAgents,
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
  // An exception being deleted leaves at once, like a cancelled showing.
  const exceptions = (data?.exceptions ?? []).filter((e) => !deletes.isHidden(e.id));

  // ── The held layout (B9): the hour range and the agent's hours line ──
  const [inputs, setInputs] = useState(0);
  /** An input of the calendar's own: the layout may follow the data now. */
  const catchUp = useCallback(() => setInputs((n) => n + 1), []);
  const sheet = search.booking
    ? "booking"
    : search.hours
      ? "hours"
      : search.exception
        ? "exception"
        : null;
  const openSheet = useRef(sheet);
  useLayoutEffect(() => {
    // A sheet closed, or gave way to another one (a saved exception following its new ID didn't).
    if (openSheet.current !== null && openSheet.current !== sheet) catchUp();
    openSheet.current = sheet;
  }, [sheet, catchUp]);
  const held = useRef<{ key: string; range: Span; line: AgentLine | null } | null>(null);
  const holdKey = `${shownStart}|${agent?.id ?? "all"}|${view}|${inputs}`;
  if (data) {
    if (held.current?.key !== holdKey) {
      held.current = {
        key: holdKey,
        // The hours come from every agent, so switching agents never changes the grid's height.
        range: hoursRange(
          resources,
          weekExtents(
            days,
            [...confirmed, ...exceptions.filter((e) => e.kind === "extra")],
            data.timeZone,
          ),
          spec.openMinutes,
        ),
        line: agent && {
          name: agent.name,
          hours: hoursSummary(spec, spec.firstDay, agent.weeklyHours),
          inherited: agent.origin === "inherited",
        },
      };
    } else {
      // A showing is never hidden: one that wouldn't fit makes room at once.
      const room = widenTo(held.current.range, weekExtents(days, confirmed, data.timeZone));
      if (room !== held.current.range) held.current = { ...held.current, range: room };
    }
  }
  const range = held.current?.range ?? configRange(spec.openMinutes);
  const agentLine = held.current?.line ?? null;

  const layoutKey = `${shownStart}|${agent?.id ?? "all"}|${view}`;
  const highlightOf = (id: string): "live" | "static" | undefined =>
    realtime.live.has(id) ? "live" : staticHighlight?.has(id) ? "static" : undefined;

  // ── The sheets: loaded on intent, kept mounted while they animate out ──
  const [sheetId, setSheetId] = useState<string | undefined>(search.booking);
  useEffect(() => {
    if (search.booking) setSheetId(search.booking);
  }, [search.booking]);
  // The booking sheet's code arrives when the page is idle, so the first open doesn't wait for it.
  useEffect(() => {
    const timer = window.setTimeout(prefetchBookingSheet, 1500);
    return () => window.clearTimeout(timer);
  }, []);
  const hours = useEditor(search.hours);
  const exception = useEditor(search.exception);
  const [kind, setKind] = useState<ExceptionKind>(newKindProp ?? "blackout");
  const onOpenBooking = useCallback((id: string) => onOpenSheet({ booking: id }), [onOpenSheet]);
  // The week goes into the URL with it: an exception is looked up in the week shown (B1).
  const onOpenException = (id: string) => onOpenSheet({ exception: id }, { week: shownStart });
  const onNew = (next: ExceptionKind) => {
    setKind(next);
    onOpenSheet({ exception: "new" });
  };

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
      onCloseSheet();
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
          onStart: catchUp,
          onUndo: () => {
            catchUp();
            requestAnimationFrame(() =>
              document
                .querySelector<HTMLElement>(`[data-open-booking="${CSS.escape(booking.id)}"]`)
                ?.focus(),
            );
          },
        },
        toast,
      );
    },
    [
      brand.locale,
      catchUp,
      client,
      clientNoun,
      deletes,
      env.api,
      noun,
      onCloseSheet,
      onOpenBooking,
      toast,
    ],
  );

  // ── Hours and exceptions (1.11b) ──
  const lower = (text: string) => text.toLocaleLowerCase(brand.locale);
  /** Where focus goes when an editor closes: what opened it, or after a delete the next one. */
  const afterDelete = useRef<string | null>(null);
  const focusException = () => {
    const next = afterDelete.current;
    afterDelete.current = null;
    if (next !== null) return exceptionOpener(next);
    return search.exception === "new" || exception.id === "new"
      ? document.querySelector<HTMLElement>(`[data-add="${kind}"]`)
      : exceptionOpener(exception.id ?? "");
  };
  const saveException = (saved: AvailabilityException, owner: Resource) => {
    const inWeek =
      data !== undefined &&
      Date.parse(saved.start) < (days.at(-1)?.end ?? 0) &&
      Date.parse(saved.end) > (days[0]?.start ?? 0);
    if (inWeek) writeException(client, saved, { from, to });
    void refreshAfterAvailability(client);
    toast.add({
      title: `Added ${lower(kindLabel(saved.kind))} for ${owner.name}`,
      description: exceptionWhen(spec, zone, saved, env.now()),
      type: "success",
    });
    // The sheet follows it, showing the week it starts in if that's another one.
    onOpenSheet(
      { exception: saved.id },
      {
        replace: true,
        week: inWeek
          ? shownStart
          : weekStartOf(localDateOf(Date.parse(saved.start), zone), spec.firstDay),
      },
    );
  };
  const deleteException = (gone: AvailabilityException, owner: Resource) => {
    const what = `${lower(kindLabel(gone.kind))} for ${owner.name}`;
    const openers = [...document.querySelectorAll<HTMLElement>(EXCEPTION_OPENERS)].map(
      (el) => el.dataset.openException ?? (el.dataset.holdsExceptions as string),
    );
    const at = openers.findIndex((ids) => ids.split(" ").includes(gone.id));
    const others = openers.map((ids) => ids.split(" ").filter((id) => id !== gone.id));
    const next = [others[at], ...others.slice(at + 1), ...others.slice(0, at).reverse()].find(
      (ids) => ids !== undefined && ids.length > 0,
    );
    afterDelete.current = next?.[0] ?? "";
    onCloseSheet();
    deletes.start(
      {
        id: gone.id,
        deleted: `Deleted ${what}`,
        failed: `Couldn't delete ${what}`,
        failedDescription: "It's back on the calendar. Try again in a moment.",
        send: ({ keepalive }) => env.api.deleteException(gone.id, { keepalive }),
        settle: () => refreshAfterAvailability(client),
        onStart: catchUp,
        onUndo: () => {
          catchUp();
          requestAnimationFrame(() => exceptionOpener(gone.id)?.focus());
        },
      },
      toast,
    );
  };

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

  const hourPx = (coarse ? HOUR_PX.coarse : HOUR_PX.fine) * useTextScale();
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
        {/* Fixed words and buttons: the line is there from the first paint and never changes size. */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <p className="m-0 text-muted-foreground text-small">{zoneLine(spec.locale, zone, now)}</p>
          <div className="flex flex-wrap items-center gap-x-4 md:ms-auto">
            <EditHours
              brand={brand}
              agent={agent}
              agents={resources}
              onOpen={(agentKey) => onOpenSheet({ hours: agentKey })}
              initiallyOpen={openAgents}
            />
            {(["blackout", "extra"] as const).map((next) => (
              <Button
                key={next}
                variant="link"
                size="sm"
                className="px-0"
                data-add={next}
                onPointerEnter={prefetchException}
                onFocus={prefetchException}
                onClick={() => onNew(next)}
              >
                {next === "blackout" ? (
                  <CalendarOff aria-hidden="true" />
                ) : (
                  <CalendarPlus aria-hidden="true" />
                )}
                Add {lower(kindLabel(next))}
              </Button>
            ))}
          </div>
        </div>
        {agentLine ? (
          <p
            data-agent-line=""
            className="m-0 flex flex-wrap items-center gap-2 text-foreground text-small"
          >
            <Avatar name={agentLine.name} locale={brand.locale} size="sm" />
            <span className="font-[560]">{agentLine.name}</span>
            <span className="text-muted-foreground">
              {agentLine.hours.split(" · ").map((run, i, all) => (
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
            {agentLine.inherited ? <StatusBadge tone="demo">From demo</StatusBadge> : null}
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
              brand={brand}
              spec={spec}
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
            exceptions={exceptions}
            range={range}
            coarse={coarse}
            now={now}
            busy={busy}
            highlightOf={highlightOf}
            layoutKey={layoutKey}
            onOpen={onOpenBooking}
            onOpenException={onOpenException}
            openDay={openDay}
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
            exceptions={exceptions}
            busy={busy}
            highlightOf={highlightOf}
            onOpen={onOpenBooking}
            onOpenException={onOpenException}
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
            onClose={onCloseSheet}
            onCancel={cancel}
            onOpenClient={onOpenClient}
            onOpenProperty={onOpenProperty}
            preview={sheetPreview}
          />
        </Suspense>
      ) : null}
      {hours.id ? (
        <Suspense fallback={null}>
          <HoursEditor
            key={hours.opened}
            brand={brand}
            spec={spec}
            zone={zone}
            agentKey={hours.id}
            resources={data?.resources ?? null}
            open={hours.open}
            phone={phone}
            onClose={onCloseSheet}
            onSaved={(saved, wasInherited) =>
              toast.add({
                title: `Saved hours for ${saved.name}`,
                ...(wasInherited
                  ? { description: "This is your own copy. Other visitors still see the demo's." }
                  : {}),
                type: "success",
              })
            }
            onReload={catchUp}
            focusAfterClose={() => document.querySelector<HTMLElement>("[data-edit-hours]")}
            preview={hoursPreview}
          />
        </Suspense>
      ) : null}
      {exception.id ? (
        <Suspense fallback={null}>
          <ExceptionSheet
            key={exception.opened}
            brand={brand}
            spec={spec}
            zone={zone}
            id={exception.id}
            open={exception.open}
            phone={phone}
            resources={data?.resources ?? null}
            week={
              data && !busy
                ? { from, to, bookings: data.bookings, exceptions: data.exceptions }
                : null
            }
            start={{
              kind,
              agentKey: search.agent,
              // The later of today and the shown week's first day (B2).
              date: laterDay(weekStart, today),
            }}
            hidden={(id) => deletes.isHidden(id)}
            onClose={onCloseSheet}
            onSaved={saveException}
            onDelete={deleteException}
            onOpenBooking={onOpenBooking}
            focusAfterClose={focusException}
            preview={exceptionPreview}
          />
        </Suspense>
      ) : null}
    </div>
  );
}

/** The chosen agent's line, as it was at the last input (B9). */
interface AgentLine {
  name: string;
  hours: string;
  inherited: boolean;
}

/** Buttons that open an exception, or a list holding some. */
const EXCEPTION_OPENERS = "[data-open-exception], [data-holds-exceptions]";

/** The button that opens an exception: its own, or the one whose list holds it. */
function exceptionOpener(id: string): HTMLElement | null {
  if (id === "") return null;
  const one = CSS.escape(id);
  return (
    document.querySelector<HTMLElement>(`[data-open-exception="${one}"]`) ??
    document.querySelector<HTMLElement>(`[data-holds-exceptions~="${one}"]`)
  );
}

/**
 * An editor opened by a search param. It keeps showing what it showed while it animates out, and
 * counts its openings: a new one starts from a fresh form, while a saved exception following its new
 * ID stays the same sheet.
 */
function useEditor(param: string | undefined): {
  id: string | undefined;
  open: boolean;
  opened: number;
} {
  const [state, setState] = useState({ id: param, open: param !== undefined, opened: 0 });
  const open = param !== undefined;
  if (open !== state.open || (open && param !== state.id)) {
    const next = {
      id: param ?? state.id,
      open,
      opened: open && !state.open ? state.opened + 1 : state.opened,
    };
    setState(next);
    return next;
  }
  return state;
}

/** "Edit hours": the chosen agent's, or a list of the agents first under "All agents" (B2). */
function EditHours({
  brand,
  agent,
  agents,
  onOpen,
  initiallyOpen,
}: {
  brand: OrvixBrand;
  agent: Resource | null;
  agents: readonly Resource[];
  onOpen: (agentKey: string) => void;
  initiallyOpen?: boolean;
}) {
  const [open, setOpen] = useState(initiallyOpen ?? false);
  const content = (
    <>
      <Clock aria-hidden="true" />
      Edit hours
    </>
  );
  if (agent) {
    return (
      <Button
        variant="link"
        size="sm"
        className="px-0"
        data-edit-hours=""
        onPointerEnter={prefetchHours}
        onFocus={prefetchHours}
        onClick={() => onOpen(agent.key)}
      >
        {content}
      </Button>
    );
  }
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        data-edit-hours=""
        render={<Button variant="link" size="sm" className="px-0" />}
      >
        {content}
      </PopoverTrigger>
      <PopoverContent align="end" className="grid w-64 gap-2" data-slot="edit-hours">
        <PopoverTitle className="m-0 font-[600] text-small">Whose hours?</PopoverTitle>
        <ul className="m-0 grid list-none gap-1 p-0">
          {agents.map((each) => (
            <li key={each.id}>
              <button
                type="button"
                data-edit-hours-of={each.key}
                onPointerEnter={prefetchHours}
                onFocus={prefetchHours}
                onClick={() => {
                  setOpen(false);
                  onOpen(each.key);
                }}
                className="flex min-h-11 w-full items-center gap-2.5 rounded-[8px] px-2 text-start text-ui hover:bg-neutral-3"
              >
                <Avatar name={each.name} locale={brand.locale} size="sm" />
                <span className="min-w-0 truncate">{each.name}</span>
              </button>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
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
