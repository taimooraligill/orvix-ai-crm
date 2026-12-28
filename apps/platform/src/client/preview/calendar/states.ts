import { fixtureId, type MaterializedSeed } from "@orvix-ai-crm/config";
import {
  type AvailabilityException,
  type Booking,
  ENDPOINTS,
  type EndpointId,
  type Problem,
} from "@orvix-ai-crm/contracts";
import { formatTimeRangeLabel, type WeekdayKey, zonedTimeToEpochMs } from "@orvix-ai-crm/core";
import realEstate from "@orvix-ai-crm/vertical-real-estate";
import { ApiError } from "../../api/client";
import type { CalendarApi } from "../../calendar/api";
import type { SheetPreview } from "../../calendar/booking-sheet";
import { type ExceptionKind, partsOf } from "../../calendar/exception";
import type { ExceptionPreview } from "../../calendar/exception-sheet";
import { emptyRange } from "../../calendar/hours";
import type { HoursPreview } from "../../calendar/hours-editor";
import type { CalendarSearch } from "../../calendar/search";
import { MOCK_ROUTES, type RouteContext } from "../../mocks/routes";
import { MockStore, prepareSeed } from "../../mocks/store";
import { PREVIEW_NOW } from "../chat/fixtures";

/**
 * The calendar state registry (1.11a to 1.11c; ADR-0021 §24; design-system §15): one entry per week,
 * agenda, booking-sheet, hours-editor and exception state, each at `/__preview/calendar/<id>`. The data comes from the
 * real-estate seed through the mock store's own routes at fixed instants, so every page renders the
 * same on every run (1.13 gallery, 1.14 baselines):
 *
 * - the 1.8a instant, Thu 10 Dec 2026 10:00 in Atlanta: its week holds Nadia Brooks's, Tyler
 *   Nguyen's and James Whitfield's showings and the current-time line; the next week Priya Raman's
 *   time off; the one after Maya Chen's extra hours and Christmas;
 * - Thu 11 Mar 2027 10:00 EST, viewing the week of Sun 14 Mar (clocks go forward), with a time-off
 *   block across the switch;
 * - Thu 4 Nov 2027 10:00 EDT, viewing the week of Sun 7 Nov (clocks go back).
 *
 * Sample data, labelled Demo; the extra showings some states add are synthetic.
 */

const NY = realEstate.booking.timezone;
export const NOW_A = PREVIEW_NOW;
export const NOW_SPRING = zonedTimeToEpochMs("2027-03-11", "10:00", NY);
export const NOW_FALL = zonedTimeToEpochMs("2027-11-04", "10:00", NY);
/** The viewer's zone on the state pages: the office's, so no "your time" line unless a state asks. */
export const OFFICE_ZONE = NY;

const id = (kind: "booking" | "resource" | "exception", key: string) =>
  fixtureId(realEstate.key, kind, key);
export const NADIA = id("booking", "nadia-craftsman-showing");
export const MARCUS = id("booking", "marcus-consultation");
export const OMAR = id("booking", "omar-ranch-showing");
export const GRACE = id("booking", "grace-cancelled-showing");
const ARRIVAL = "9b1d3c5e-7f2a-4b6c-8d0e-1f2a3b4c5d6e";
const MISSING = "c3e4a5b6-7d8e-4f9a-8b1c-2d3e4f5a6b7c";
/** The seed's exceptions: Priya Raman's closing appointment and Maya Chen's open house. */
export const PRIYA_OFF = id("exception", "priya-closing");
export const MAYA_EXTRA = id("exception", "maya-open-house");
const WEEKEND_OFF = "d4f5a6b7-8e9f-4a0b-9c1d-2e3f4a5b6c7d";
const EXTRA_1 = "e5a6b7c8-9f0a-4b1c-8d2e-3f4a5b6c7d8e";
const EXTRA_2 = "f6b7c8d9-0a1b-4c2d-9e3f-4a5b6c7d8e9f";

/** What a state page does right after it renders. */
export type StateAction =
  | { kind: "cancel"; flush?: boolean }
  | { kind: "move" }
  | { kind: "delete"; flush?: boolean }
  /** Typed into a field of the open sheet, as a person would. */
  | { kind: "type"; into: string; text: string }
  /** "Copy to other days…" opened on a day, with these boxes ticked (by place in the list). */
  | { kind: "copy"; day: WeekdayKey; tick: readonly number[] }
  /** Someone else's change, after the page has shown the data before it. */
  | { kind: "elsewhere"; change: (store: MockStore) => void }
  /** The list behind "3 showings" or "+2" opened. */
  | { kind: "more" };

export interface CalendarStateView {
  now: number;
  search: CalendarSearch;
  viewerZone?: string;
  setup?: (store: MockStore) => void;
  /** API calls that hang or fail on purpose. */
  api?: Partial<Record<keyof CalendarApi, "pending" | "error" | "stale">>;
  sheet?: SheetPreview;
  hours?: HoursPreview;
  exception?: ExceptionPreview;
  /** What `?exception=new` adds. */
  newKind?: ExceptionKind;
  /** The day whose list of changes is open, and the list under "Edit hours". */
  openDay?: string;
  openAgents?: boolean;
  highlight?: readonly string[];
  /** The page's width at most, in px: the narrow columns an open side panel leaves. */
  width?: number;
  after?: StateAction;
}

export interface CalendarState {
  id: string;
  title: string;
  description: string;
  build: () => CalendarStateView;
}

/** A synthetic showing (the overlap and arrival states), shaped like the store's own. */
function addShowing(
  store: MockStore,
  bookingId: string,
  options: { resource: string; service: string; date: string; time: string; client: string },
): void {
  const resource = [...store.resources.values()].find((r) => r.key === options.resource);
  const service = store.config.services.find((s) => s.key === options.service);
  if (!resource || !service) return;
  const start = zonedTimeToEpochMs(options.date, options.time, NY);
  const end = start + service.durationMin * 60_000;
  const lead = [...store.leads.values()].find(
    (l) => l.source === "seed" && l.stage === "qualified",
  );
  const booking: Booking = {
    id: bookingId,
    refCode: `CR-${bookingId.slice(0, 6).toUpperCase()}`,
    status: "confirmed",
    start: new Date(start).toISOString(),
    end: new Date(end).toISOString(),
    label: formatTimeRangeLabel(start, end, NY, store.config.locale),
    timeZone: NY,
    service: { key: service.key, name: service.name, durationMin: service.durationMin },
    resource: {
      id: resource.id,
      key: resource.key,
      name: resource.name,
      kind: resource.kind,
      roleTitle: resource.roleTitle,
      avatarUrl: resource.avatarUrl,
    },
    lead: { id: lead?.id ?? bookingId, name: options.client },
    catalogItem: null,
    channel: "widget",
    version: 1,
    createdAt: new Date(NOW_A - 3_600_000).toISOString(),
    updatedAt: new Date(NOW_A - 3_600_000).toISOString(),
  };
  store.bookings.set(booking.id, booking);
}

type Row = [time: string, resource: string, service: string, client: string];
const IN_PERSON = "in-person-showing";
const VIRTUAL = "virtual-showing";

/** Several synthetic showings on one day. */
function addShowings(store: MockStore, date: string, rows: readonly Row[]): void {
  for (const [n, [time, resource, service, client]] of rows.entries()) {
    const bookingId = `00000000-0000-4000-8000-${date.replaceAll("-", "")}${String(n).padStart(4, "0")}`;
    addShowing(store, bookingId, { resource, service, date, time, client });
  }
}

/** Nadia Brooks's showing on Friday at 10:00 with one or two beside it, by other agents. */
const besideNadia = (rows: number) => (store: MockStore) =>
  addShowings(
    store,
    "2026-12-11",
    (
      [
        ["10:00", "daniel-ortiz", IN_PERSON, "Ruth Calloway"],
        ["10:15", "priya-raman", VIRTUAL, "Ben Okonkwo"],
      ] satisfies Row[]
    ).slice(0, rows),
  );

/** Time off or extra hours, as the store holds them (office time, `YYYY-MM-DD HH:MM`). */
function addException(
  store: MockStore,
  exceptionId: string,
  options: { resource: string; kind: ExceptionKind; from: string; to: string; note?: string },
): void {
  const resource = [...store.resources.values()].find((r) => r.key === options.resource);
  if (!resource) return;
  const at = (text: string) =>
    new Date(zonedTimeToEpochMs(text.slice(0, 10), text.slice(11), NY)).toISOString();
  const exception: AvailabilityException = {
    id: exceptionId,
    resourceId: resource.id,
    kind: options.kind,
    start: at(options.from),
    end: at(options.to),
    note: options.note ?? null,
  };
  store.exceptions.set(exception.id, exception);
}

const A = (search: CalendarSearch = {}, rest: Partial<CalendarStateView> = {}) => ({
  now: NOW_A,
  search,
  ...rest,
});

/** Two agents' changes on one Wednesday (All agents: one button for both). */
function twoOnWednesday(store: MockStore): void {
  addException(store, EXTRA_1, {
    resource: "maya-chen",
    kind: "blackout",
    from: "2026-12-16 09:00",
    to: "2026-12-16 11:00",
    note: "Dentist",
  });
  addException(store, EXTRA_2, {
    resource: "daniel-ortiz",
    kind: "extra",
    from: "2026-12-16 18:00",
    to: "2026-12-16 20:00",
    note: "Evening open house",
  });
}

/** Maya Chen opens on Christmas Day (D3: an extra opening on a holiday opens that time). */
function onChristmas(store: MockStore): void {
  addException(store, EXTRA_1, {
    resource: "maya-chen",
    kind: "extra",
    from: "2026-12-25 12:00",
    to: "2026-12-25 15:00",
    note: "Holiday open house",
  });
}

/** The hours editor on Priya Raman's hours. */
const H = (hours: HoursPreview = {}): CalendarStateView =>
  A({ view: "week", week: "2026-12-13", hours: "priya-raman" }, { hours });

/** A new exception, from next week. */
const X = (exception: ExceptionPreview = {}, search: CalendarSearch = {}): CalendarStateView =>
  A({ view: "week", week: "2026-12-13", ...search, exception: "new" }, { exception });

/** A saved exception's sheet, over the week it's in. */
const V = (
  exceptionId: string,
  week = "2026-12-13",
  exception: ExceptionPreview = {},
): CalendarStateView => A({ view: "week", week, exception: exceptionId }, { exception });

export const CALENDAR_STATES: readonly CalendarState[] = [
  // ── The week view ──
  {
    id: "week",
    title: "Week",
    description:
      "This week under All agents: the current-time line on Thursday, three showings, closed hours shaded where no agent is open.",
    build: () => A({ view: "week" }),
  },
  {
    id: "week-next",
    title: "Next week",
    description:
      "Four showings; Priya Raman's time off under Tuesday's heading, as a button with their monogram.",
    build: () => A({ view: "week", week: "2026-12-13" }),
  },
  {
    id: "week-agent",
    title: "One agent: extra hours",
    description:
      "Maya Chen chosen: the hours shaded, the Sunday open house drawn as a dashed extra-hours band, Christmas closed, and the hours summary with From demo.",
    build: () => A({ view: "week", week: "2026-12-20", agent: "maya-chen" }),
  },
  {
    id: "week-agent-split",
    title: "One agent: lunch break and time off",
    description:
      "Priya Raman chosen: closed Sunday and Monday, a lunch break each weekday, and the closing appointment as hatched time off.",
    build: () => A({ view: "week", week: "2026-12-13", agent: "priya-raman" }),
  },
  {
    id: "week-holiday",
    title: "Holiday week",
    description:
      "Christmas Day closed for everyone; Maya Chen's Sunday extra hours as a button under that day's heading.",
    build: () => A({ view: "week", week: "2026-12-20" }),
  },
  {
    id: "week-dst-spring",
    title: "Clocks go forward",
    description:
      "The week of Sun 14 Mar 2027 (a 23-hour Sunday): Maya Chen's weekend time off runs across the switch, cut per day; showings sit at their wall-clock times. Sunday's header holds the clock note and the time-off button.",
    build: () => ({
      now: NOW_SPRING,
      search: { view: "week", week: "2027-03-14", agent: "maya-chen" },
      setup: (store) => {
        addException(store, WEEKEND_OFF, {
          resource: "maya-chen",
          kind: "blackout",
          from: "2027-03-13 18:00",
          to: "2027-03-15 11:00",
          note: "Family weekend",
        });
      },
    }),
  },
  {
    id: "week-dst-fall",
    title: "Clocks go back",
    description: "The week of Sun 7 Nov 2027 (a 25-hour Sunday) under All agents.",
    build: () => ({ now: NOW_FALL, search: { view: "week", week: "2027-11-07" } }),
  },
  {
    id: "week-overlap",
    title: "Three showings at once",
    description:
      "Three agents' showings at the same time on Friday share lanes. In narrower columns the ones that don't fit become “+2”, and where only one lane fits, one button names all three. Each showing leaves out what its lane can't hold.",
    build: () => A({ view: "week" }, { setup: besideNadia(2) }),
  },
  {
    id: "week-overlap-two",
    title: "Two showings at once",
    description: "Two agents' showings at the same time on Friday, side by side from 96 px a day.",
    build: () => A({ view: "week" }, { setup: besideNadia(1) }),
  },
  {
    id: "week-overlap-list",
    title: "Showings at once: the list open",
    description:
      "A narrow calendar, as beside the assistant: one button for the three showings, with its list open. Where the columns are too narrow for “3 showings”, it shows the number and a chevron.",
    build: () =>
      A({ view: "week" }, { setup: besideNadia(2), width: 660, after: { kind: "more" } }),
  },
  {
    id: "week-overlap-short",
    title: "Short showings at once",
    description:
      "20-minute showings at the same time on Friday: at 1:00 PM they grow into the free time after them, buttons included. At 3:00 PM the next three start as they end, so the first row has one line.",
    build: () =>
      A(
        { view: "week" },
        {
          setup: (store) =>
            addShowings(store, "2026-12-11", [
              ["13:00", "maya-chen", VIRTUAL, "Ruth Calloway"],
              ["13:00", "daniel-ortiz", VIRTUAL, "Ben Okonkwo"],
              ["13:00", "priya-raman", VIRTUAL, "Tom Whitaker"],
              ["15:00", "maya-chen", VIRTUAL, "Ada Park"],
              ["15:00", "daniel-ortiz", VIRTUAL, "Lee Moss"],
              ["15:00", "priya-raman", VIRTUAL, "Ines Duarte"],
              ["15:20", "maya-chen", VIRTUAL, "Sam Porter"],
              ["15:20", "daniel-ortiz", VIRTUAL, "Kofi Mensah"],
              ["15:20", "priya-raman", VIRTUAL, "Lena Fischer"],
            ]),
        },
      ),
  },
  {
    id: "week-back-to-back",
    title: "Back to back, no room to grow",
    description:
      "Three 20-minute showings one right after another on Friday. The first two have one line: the client and the agent's initials, and the time only where all three fit.",
    build: () =>
      A(
        { view: "week" },
        {
          setup: (store) =>
            addShowings(store, "2026-12-11", [
              ["13:00", "maya-chen", VIRTUAL, "Ruth Calloway"],
              ["13:20", "daniel-ortiz", VIRTUAL, "Ben Okonkwo"],
              ["13:40", "priya-raman", VIRTUAL, "Tom Whitaker"],
            ]),
        },
      ),
  },
  {
    id: "week-past",
    title: "A past week",
    description: "Omar Haddad's showing two weeks ago; no current-time line.",
    build: () => A({ view: "week", week: "2026-11-22" }),
  },
  {
    id: "week-empty",
    title: "A week with no showings",
    description: "Past the booking horizon: the hours, nothing booked.",
    build: () => A({ view: "week", week: "2027-01-10" }),
  },
  {
    id: "week-loading",
    title: "Loading",
    description: "Until the week arrives, a skeleton with the grid's own height (no shift).",
    build: () => A({ view: "week" }, { api: { week: "pending" } }),
  },
  {
    id: "week-error",
    title: "Couldn't load",
    description: "The week didn't load: the reason and Try again.",
    build: () => A({ view: "week" }, { api: { week: "error" } }),
  },
  {
    id: "week-arrival",
    title: "Booked elsewhere",
    description:
      "A showing booked elsewhere, tinted (frozen at the start of its 1.6 s fade); the toast follows on the live page.",
    build: () =>
      A(
        { view: "week" },
        {
          highlight: [ARRIVAL],
          setup: (store) =>
            addShowing(store, ARRIVAL, {
              resource: "daniel-ortiz",
              service: "in-person-showing",
              date: "2026-12-10",
              time: "15:00",
              client: "Jordan Okafor",
            }),
        },
      ),
  },
  {
    id: "week-moved-elsewhere",
    title: "Moved elsewhere",
    description: "Nadia Brooks's showing moved elsewhere to 1:00 PM, tinted at its new place.",
    build: () =>
      A(
        { view: "week" },
        {
          highlight: [NADIA],
          setup: (store) => {
            const booking = store.bookings.get(NADIA);
            if (!booking) return;
            const start = zonedTimeToEpochMs("2026-12-11", "13:00", NY);
            const end = start + 30 * 60_000;
            store.bookings.set(NADIA, {
              ...booking,
              start: new Date(start).toISOString(),
              end: new Date(end).toISOString(),
              label: formatTimeRangeLabel(start, end, NY, store.config.locale),
              version: booking.version + 1,
            });
          },
        },
      ),
  },
  {
    id: "week-other-zone",
    title: "Viewed from another zone",
    description:
      "The same week for a viewer in Pakistan: every time stays in office time (Eastern), as the zone line says.",
    build: () => A({ view: "week" }, { viewerZone: "Asia/Karachi" }),
  },

  // ── The agenda ──
  {
    id: "agenda",
    title: "Agenda",
    description:
      "This week as a list: each day, “Today”, closed days in one line, showings as 44 px rows.",
    build: () => A({ view: "agenda" }),
  },
  {
    id: "agenda-agent",
    title: "Agenda: one agent",
    description: "Priya Raman's week: the hours each day, the time off, the showings.",
    build: () => A({ view: "agenda", week: "2026-12-13", agent: "priya-raman" }),
  },
  {
    id: "agenda-holiday",
    title: "Agenda: holiday week",
    description: "Christmas Day closed; Maya Chen's Sunday extra hours as a line.",
    build: () => A({ view: "agenda", week: "2026-12-20" }),
  },
  {
    id: "agenda-empty",
    title: "Agenda: no showings",
    description: "Every open day says “No showings”; closed days stay one line.",
    build: () => A({ view: "agenda", week: "2027-01-10" }),
  },
  {
    id: "agenda-loading",
    title: "Agenda: loading",
    description: "Until the week arrives, a skeleton.",
    build: () => A({ view: "agenda" }, { api: { week: "pending" } }),
  },
  {
    id: "agenda-error",
    title: "Agenda: couldn't load",
    description: "The week didn't load: the reason and Try again.",
    build: () => A({ view: "agenda" }, { api: { week: "error" } }),
  },
  {
    id: "agenda-arrival",
    title: "Agenda: booked elsewhere",
    description: "A showing booked elsewhere, tinted in its row.",
    build: () =>
      A(
        { view: "agenda" },
        {
          highlight: [ARRIVAL],
          setup: (store) =>
            addShowing(store, ARRIVAL, {
              resource: "daniel-ortiz",
              service: "in-person-showing",
              date: "2026-12-10",
              time: "15:00",
              client: "Jordan Okafor",
            }),
        },
      ),
  },

  // ── The booking sheet ──
  {
    id: "booking",
    title: "Booking sheet",
    description:
      "Nadia Brooks's showing: when (office time), agent, client and property links, how it was booked, Change time and Cancel showing.",
    build: () => A({ view: "week", booking: NADIA }),
  },
  {
    id: "booking-no-property",
    title: "Booking sheet: no property",
    description: "Marcus Hill's buyer consultation: no property section.",
    build: () => A({ view: "week", week: "2026-12-13", booking: MARCUS }),
  },
  {
    id: "booking-past",
    title: "Booking sheet: passed",
    description: "Omar Haddad's showing two weeks ago: read only, no actions.",
    build: () => A({ view: "week", week: "2026-11-22", booking: OMAR }),
  },
  {
    id: "booking-cancelled",
    title: "Booking sheet: cancelled",
    description:
      "Grace Holloway's cancelled showing, opened by its link (it isn't drawn in the grid): read only.",
    build: () => A({ view: "week", week: "2026-12-13", booking: GRACE }),
  },
  {
    id: "booking-loading",
    title: "Booking sheet: loading",
    description: "A showing from another week, still loading: the title's place kept.",
    build: () => A({ view: "week", booking: OMAR }, { api: { booking: "pending" } }),
  },
  {
    id: "booking-not-found",
    title: "Booking sheet: not found",
    description: "A link to a showing that doesn't exist.",
    build: () => A({ view: "week", booking: MISSING }),
  },
  {
    id: "booking-your-time",
    title: "Booking sheet: your own time",
    description:
      "For a viewer in Pakistan, a second line with their own time under the office time (D8).",
    build: () => A({ view: "week", booking: NADIA }, { viewerZone: "Asia/Karachi" }),
  },
  {
    id: "booking-cancel-confirm",
    title: "Cancel: confirm in place",
    description:
      "A press on Cancel showing swaps it for “Cancel the showing for Nadia Brooks?” with Keep showing and Cancel showing.",
    build: () => A({ view: "week", booking: NADIA }, { sheet: { cancelConfirm: true } }),
  },
  {
    id: "booking-cancel-undo",
    title: "Cancelled, with Undo",
    description:
      "The sheet closed, the showing left the grid, and the toast offers Undo for 10 s (the request goes once it has gone).",
    build: () => A({ view: "week", booking: NADIA }, { after: { kind: "cancel" } }),
  },
  {
    id: "booking-cancel-failed",
    title: "Cancel failed",
    description: "The cancel didn't go through: the showing is back, with Retry.",
    build: () =>
      A(
        { view: "week", booking: NADIA },
        { api: { cancel: "error" }, after: { kind: "cancel", flush: true } },
      ),
  },
  {
    id: "booking-cancel-stale",
    title: "Cancel: changed meanwhile",
    description:
      "The showing changed before the cancel went: it's back, with “Open showing” instead of Retry.",
    build: () =>
      A(
        { view: "week", booking: NADIA },
        { api: { cancel: "stale" }, after: { kind: "cancel", flush: true } },
      ),
  },
  {
    id: "booking-reschedule-days",
    title: "Change time: days",
    description:
      "The 7-day strip: days too soon, past the horizon or closed say why and can't be picked.",
    build: () => A({ view: "week", booking: NADIA }, { sheet: { mode: "days" } }),
  },
  {
    id: "booking-reschedule-times",
    title: "Change time: times",
    description: "Monday's free times for Maya Chen, as the chat's slot chips.",
    build: () =>
      A({ view: "week", booking: NADIA }, { sheet: { mode: "times", day: "2026-12-14" } }),
  },
  {
    id: "booking-reschedule-confirm",
    title: "Change time: confirm",
    description: "“Move to <the server's label>?” with Back and Move showing (the action last).",
    build: () =>
      A(
        { view: "week", booking: NADIA },
        { sheet: { mode: "confirm", day: "2026-12-14", slot: 2 } },
      ),
  },
  {
    id: "booking-reschedule-taken",
    title: "Change time: taken",
    description: "That time was just taken: the nearest free times instead.",
    build: () =>
      A(
        { view: "week", booking: NADIA },
        { sheet: { mode: "times", day: "2026-12-14", error: "taken" } },
      ),
  },
  {
    id: "booking-reschedule-taken-none",
    title: "Change time: taken, none near",
    description:
      "That time was just taken and no alternatives came back: “Pick another time” over the day's other times.",
    build: () =>
      A(
        { view: "week", booking: NADIA },
        { sheet: { mode: "times", day: "2026-12-14", error: "taken-none" } },
      ),
  },
  {
    id: "booking-reschedule-stale",
    title: "Change time: changed meanwhile",
    description:
      "The showing changed since the sheet opened: the notice with Reload takes the confirm step's place, nothing retried.",
    build: () =>
      A(
        { view: "week", booking: NADIA },
        { sheet: { mode: "confirm", day: "2026-12-14", slot: 2, error: "stale" } },
      ),
  },
  {
    id: "booking-reschedule-failed",
    title: "Change time: couldn't move",
    description:
      "Any other failure keeps the confirm step, with the notice under its buttons; Move showing is the retry.",
    build: () =>
      A(
        { view: "week", booking: NADIA },
        { sheet: { mode: "confirm", day: "2026-12-14", slot: 2, error: "failed" } },
      ),
  },
  {
    id: "booking-reschedule-expired",
    title: "Change time: times out of date",
    description:
      "The offer had expired (inside the lead time, or left open too long): the day's times reloaded, with a sentence.",
    build: () =>
      A(
        { view: "week", booking: NADIA },
        { sheet: { mode: "times", day: "2026-12-14", error: "expired" } },
      ),
  },
  {
    id: "booking-rescheduled",
    title: "Moved",
    description:
      "After Move showing: the toast with the new time; the sheet shows it, focus on the title.",
    build: () =>
      A(
        { view: "week", booking: NADIA },
        { sheet: { mode: "confirm", day: "2026-12-14", slot: 2 }, after: { kind: "move" } },
      ),
  },
  // ── Time off and extra hours on the page (1.11b) ──
  {
    id: "week-changes",
    title: "One button per day",
    description:
      "All agents: Tuesday has Priya Raman's time off (one button with their monogram), Wednesday two agents' changes (one button for both).",
    build: () => A({ view: "week", week: "2026-12-13" }, { setup: twoOnWednesday }),
  },
  {
    id: "week-changes-list",
    title: "A day's changes",
    description: "“2 changes” opens the list: whose, when and the note; each opens its sheet.",
    build: () =>
      A({ view: "week", week: "2026-12-13" }, { setup: twoOnWednesday, openDay: "2026-12-16" }),
  },
  {
    id: "week-agent-changes",
    title: "One agent: the day's button",
    description:
      "Priya Raman chosen: the header's button says what it is, and the hatched band in the grid shows when.",
    build: () => A({ view: "week", week: "2026-12-13", agent: "priya-raman" }),
  },
  {
    id: "week-holiday-extra",
    title: "Extra hours on a holiday",
    description:
      "Christmas Day is closed for everyone, and Maya Chen opens 12:00 – 3:00 PM (D3): the note and the button share the header, and only that time is open.",
    build: () =>
      A({ view: "week", week: "2026-12-20", agent: "maya-chen" }, { setup: onChristmas }),
  },
  {
    id: "week-headers-full",
    title: "The fullest header",
    description:
      "All agents on Christmas Day, with two agents' extra hours: the holiday's note and “2 changes”. Nothing is cut off, and quiet days have the same height.",
    build: () =>
      A(
        { view: "week", week: "2026-12-20" },
        {
          setup: (store) => {
            onChristmas(store);
            addException(store, EXTRA_2, {
              resource: "daniel-ortiz",
              kind: "extra",
              from: "2026-12-25 10:00",
              to: "2026-12-25 12:00",
              note: "Holiday cover",
            });
          },
        },
      ),
  },
  {
    id: "edit-hours-agents",
    title: "Edit hours: whose?",
    description: "Under All agents, Edit hours lists the agents first.",
    build: () => A({ view: "week" }, { openAgents: true }),
  },
  {
    id: "agenda-changes",
    title: "Agenda: time off and extra hours",
    description:
      "Each change is a row of its own with its full line and its band's pattern, above the day's showings.",
    build: () => A({ view: "agenda", week: "2026-12-13" }, { setup: twoOnWednesday }),
  },
  {
    id: "agent-line-held",
    title: "Changed elsewhere: the hours line waits",
    description:
      "Someone else just opened Priya Raman's Tuesday at 7:00 AM and gave them Monday mornings. The grid's shading already shows it; their hours line and the grid's first hour wait for your next click, so nothing on the page jumps.",
    build: () =>
      A(
        { view: "week", week: "2026-12-13", agent: "priya-raman" },
        {
          after: {
            kind: "elsewhere",
            change: (store) => {
              const priya = [...store.resources.values()].find((r) => r.key === "priya-raman");
              if (!priya) return;
              store.resources.set(priya.id, {
                ...priya,
                origin: "own",
                weeklyHours: {
                  ...priya.weeklyHours,
                  mon: [["09:00", "12:00"]],
                  tue: [
                    ["07:00", "13:00"],
                    ["14:00", "18:00"],
                  ],
                },
              });
            },
          },
        },
      ),
  },
  // ── The hours editor (1.11b) ──
  {
    id: "hours",
    title: "Hours: from the demo",
    description:
      "Priya Raman's week from Sunday, with the lunch breaks; the notice says saving makes your own copy.",
    build: () => H(),
  },
  {
    id: "hours-closed-day",
    title: "Hours: a day switched off",
    description: "Tuesday switched off: Closed, its times kept for when it's switched back on.",
    build: () => H({ draft: (d) => ({ ...d, tue: { ...d.tue, open: false } }) }),
  },
  {
    id: "hours-four-ranges",
    title: "Hours: four time ranges",
    description: "The most a day can hold: Add a time range says so and does nothing.",
    build: () =>
      H({
        draft: (d) => ({
          ...d,
          tue: {
            open: true,
            ranges: (
              [
                ["08:00", "10:00"],
                ["10:30", "12:00"],
                ["13:00", "15:00"],
                ["16:00", "18:00"],
              ] as const
            ).map(([from, to]) => ({ ...emptyRange(), from, to })),
          },
        }),
      }),
  },
  {
    id: "hours-time",
    title: "Hours: choosing a time",
    description: "Typing “2” leaves 2:00 to 2:45 PM, then AM; the first match is highlighted.",
    build: () => ({
      ...H(),
      after: { kind: "type" as const, into: "field-hours-tue-0-from", text: "2" },
    }),
  },
  {
    id: "hours-off-step",
    title: "Hours: a stored time between the steps",
    description:
      "Saturday was stored as 10:10 AM – 2:05 PM. Both are choices of their own, nothing counts as changed, and a save keeps them.",
    build: () => ({
      ...H(),
      after: { kind: "type" as const, into: "field-hours-sat-0-from", text: "10" },
      setup: (store: MockStore) => {
        const priya = [...store.resources.values()].find((r) => r.key === "priya-raman");
        if (!priya) return;
        store.resources.set(priya.id, {
          ...priya,
          weeklyHours: { ...priya.weeklyHours, sat: [["10:10", "14:05"]] },
        });
      },
    }),
  },
  {
    id: "hours-copy",
    title: "Hours: copy to other days",
    description: "Tuesday's times to Wednesday and Thursday, then Copy.",
    // Wednesday and Thursday: the list leaves out Tuesday itself.
    build: () => ({ ...H(), after: { kind: "copy" as const, day: "tue" as const, tick: [2, 3] } }),
  },
  {
    id: "hours-invalid",
    title: "Hours: things to fix",
    description:
      "After Save: an error summary that links to each time, and the messages in people's words.",
    build: () =>
      H({
        check: true,
        draft: (d) => ({
          ...d,
          tue: {
            open: true,
            ranges: [{ ...emptyRange(), from: "09:00", to: "09:00" }],
          },
          wed: {
            open: true,
            ranges: [
              { ...emptyRange(), from: "09:00", to: "13:00" },
              { ...emptyRange(), from: "12:00", to: "17:00" },
            ],
          },
        }),
      }),
  },
  {
    id: "hours-unsaved",
    title: "Hours: unsaved changes",
    description: "Every way out asks first; Keep editing has the focus.",
    build: () => H({ prompt: true, draft: (d) => ({ ...d, tue: { ...d.tue, open: false } }) }),
  },
  {
    id: "hours-changed",
    title: "Hours: changed elsewhere",
    description:
      "The hours really are different from the ones this form opened with: the message line says so, with Reload. The form stays as it was.",
    build: () => H({ openedWith: (hours) => ({ ...hours, sat: [["09:00", "12:00"]] }) }),
  },
  {
    id: "hours-failed",
    title: "Hours: not saved",
    description: "A failed save, in the line kept for messages; nothing else moved.",
    build: () => H({ failure: true, draft: (d) => ({ ...d, tue: { ...d.tue, open: false } }) }),
  },
  {
    id: "hours-saved",
    title: "Hours: saved as your copy",
    description:
      "The same sheet after Save as my copy: the notice, the chip and the button changed in place.",
    build: () => ({
      ...H({ saved: true }),
      setup: (store: MockStore) => {
        const priya = [...store.resources.values()].find((r) => r.key === "priya-raman");
        if (priya) store.resources.set(priya.id, { ...priya, origin: "own" });
      },
    }),
  },
  // ── A new exception (1.11b) ──
  {
    id: "exception-new",
    title: "Add time off",
    description:
      "From Priya Raman's week: the agent is chosen already, and the dates start on the shown week's first day.",
    build: () => X({}, { agent: "priya-raman" }),
  },
  {
    id: "exception-new-anyone",
    title: "Add time off: whose?",
    description:
      "Under All agents nobody is chosen: a time off on the wrong calendar costs bookings. This week, so the dates start today.",
    build: () => X({}, { week: "2026-12-06" }),
  },
  {
    id: "exception-all-day",
    title: "Add time off: whole days",
    description: "All day, over three days: no times to choose.",
    build: () =>
      X(
        {
          draft: {
            allDay: true,
            start: partsOf("2026-12-21"),
            end: partsOf("2026-12-23"),
            note: "Out of office",
          },
        },
        { agent: "daniel-ortiz" },
      ),
  },
  {
    id: "exception-extra",
    title: "Add extra hours",
    description: "Extra hours are always timed, and open the agent on a closed day or a holiday.",
    build: () => ({
      ...X(
        {
          draft: {
            start: partsOf("2026-12-20"),
            end: partsOf("2026-12-20"),
            startTime: "12:00",
            endTime: "15:00",
            note: "Open house",
          },
        },
        { agent: "maya-chen" },
      ),
      newKind: "extra" as const,
    }),
  },
  {
    id: "exception-invalid",
    title: "Add time off: things to fix",
    description: "After Save: no agent, a day that has passed, and an end before the start.",
    build: () =>
      X({
        check: true,
        draft: {
          start: partsOf("2026-12-08"),
          startTime: "14:00",
          end: { day: "31", month: "2", year: "2027" },
          endTime: "09:00",
          note: "",
        },
      }),
  },
  {
    id: "exception-warning",
    title: "Add time off: showings booked",
    description:
      "Maya Chen has two showings in it: the warning lists them as text at the form's end, and the line beside Save sums it up. Saving isn't blocked.",
    build: () =>
      X(
        {
          draft: {
            start: partsOf("2026-12-13"),
            startTime: "09:00",
            end: partsOf("2026-12-16"),
            endTime: "18:00",
          },
        },
        { agent: "maya-chen" },
      ),
  },
  {
    id: "exception-failed",
    title: "Add time off: not saved",
    description: "A failed save, in the line kept for messages.",
    build: () =>
      X(
        { failure: true, draft: { startTime: "09:00", endTime: "10:00" } },
        { agent: "priya-raman" },
      ),
  },
  // ── A saved exception (1.11b) ──
  {
    id: "exception",
    title: "Time off",
    description:
      "Read only: whose, when and the note, with Delete. To change it, delete it and add a new one.",
    build: () => V(PRIYA_OFF),
  },
  {
    id: "exception-booked",
    title: "Time off over booked showings",
    description: "Once it's saved, the showings in it are links that open their sheets.",
    build: () => ({
      ...V(EXTRA_1),
      setup: (store: MockStore) =>
        addException(store, EXTRA_1, {
          resource: "maya-chen",
          kind: "blackout",
          from: "2026-12-13 09:00",
          to: "2026-12-16 18:00",
          note: "Conference",
        }),
    }),
  },
  {
    id: "exception-ended",
    title: "Time off that has ended",
    description: "It can't be deleted any more.",
    build: () => ({
      ...V(EXTRA_1, "2026-12-06"),
      setup: (store: MockStore) =>
        addException(store, EXTRA_1, {
          resource: "daniel-ortiz",
          kind: "blackout",
          from: "2026-12-07 13:00",
          to: "2026-12-07 15:00",
          note: "Dentist",
        }),
    }),
  },
  {
    id: "exception-delete",
    title: "Time off: delete?",
    description: "The in-place confirm of hold-to-confirm: Keep has the focus.",
    build: () => V(PRIYA_OFF, "2026-12-13", { confirmDelete: true }),
  },
  {
    id: "exception-deleted",
    title: "Time off deleted, with Undo",
    description: "The sheet closed, its button and band left, and Undo waits for 10 seconds.",
    build: () => ({ ...V(PRIYA_OFF), after: { kind: "delete" as const } }),
  },
  {
    id: "exception-delete-failed",
    title: "Time off: delete failed",
    description: "It's back on the calendar, with Retry in the toast.",
    build: () => ({
      ...V(PRIYA_OFF),
      api: { deleteException: "error" as const },
      after: { kind: "delete" as const, flush: true },
    }),
  },
  {
    id: "exception-gone",
    title: "Extra hours deleted elsewhere",
    description: "The open sheet says so in place of its details.",
    build: () => ({
      ...V(MAYA_EXTRA, "2026-12-20"),
      after: {
        kind: "elsewhere" as const,
        change: (store: MockStore) => {
          store.exceptions.delete(MAYA_EXTRA);
        },
      },
    }),
  },
  {
    id: "exception-not-found",
    title: "Time off not found",
    description: "A link to something deleted, or to another week's.",
    build: () => V(MISSING),
  },
];

export function calendarState(stateId: string): CalendarState | undefined {
  return CALENDAR_STATES.find((s) => s.id === stateId);
}

// ── The preview API: the mock store's own routes ──

async function call(
  store: MockStore,
  endpoint: EndpointId,
  context: { params?: Record<string, string>; body?: unknown; query?: Record<string, unknown> },
): Promise<unknown> {
  const route = MOCK_ROUTES[endpoint] as (
    c: RouteContext<EndpointId>,
  ) => Response | Promise<Response>;
  const response = await route({
    store,
    request: new Request(`http://preview.invalid${ENDPOINTS[endpoint].path}`),
    params: context.params ?? {},
    query: context.query ?? {},
    body: context.body,
    spec: ENDPOINTS[endpoint],
    delayMs: 0,
  } as unknown as RouteContext<EndpointId>);
  if (response.status === 204) return undefined;
  const json = (await response.json()) as Problem;
  if (!response.ok) throw new ApiError(response.status, json.code, json.title, json);
  return json;
}

const never = <T>() => new Promise<T>(() => undefined);
const internal = () => Promise.reject(new ApiError(500, "INTERNAL", "Something went wrong"));

/** One prepared seed per instant, shared by the states (it is frozen, so none can change another's). */
const seedsAt = new Map<number, MaterializedSeed>();
function seedAt(now: number): MaterializedSeed {
  const seed = seedsAt.get(now) ?? prepareSeed(realEstate, now);
  seedsAt.set(now, seed);
  return seed;
}

export function previewStore(view: CalendarStateView): MockStore {
  const store = new MockStore({ now: () => view.now, seed: seedAt(view.now) });
  view.setup?.(store);
  return store;
}

export function previewCalendarApi(store: MockStore, view: CalendarStateView): CalendarApi {
  const mode = (name: keyof CalendarApi) => view.api?.[name];
  const gate = <T>(name: keyof CalendarApi, run: () => Promise<unknown>): Promise<T> =>
    mode(name) === "pending"
      ? never()
      : mode(name) === "error"
        ? internal()
        : mode(name) === "stale"
          ? Promise.reject(new ApiError(409, "STALE_VERSION", "Stale version"))
          : (run() as Promise<T>);
  return {
    week: (from, to) => gate("week", () => call(store, "calendar.get", { query: { from, to } })),
    booking: (bookingId) =>
      gate("booking", () => call(store, "bookings.get", { params: { id: bookingId } })),
    availability: (query) =>
      gate("availability", () => call(store, "availability.list", { query: { ...query } })),
    reschedule: (bookingId, body) =>
      gate("reschedule", () =>
        call(store, "bookings.reschedule", { params: { id: bookingId }, body }),
      ),
    cancel: (bookingId, body) =>
      gate("cancel", () => call(store, "bookings.cancel", { params: { id: bookingId }, body })),
    setHours: (agentId, body) =>
      gate("setHours", () => call(store, "resources.setHours", { params: { id: agentId }, body })),
    addException: (body) => gate("addException", () => call(store, "exceptions.create", { body })),
    deleteException: (exceptionId) =>
      gate("deleteException", () =>
        call(store, "exceptions.delete", { params: { id: exceptionId } }),
      ),
  };
}
