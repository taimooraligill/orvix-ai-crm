import { fixtureId } from "@orvix-ai-crm/config";
import { type Booking, ENDPOINTS, type EndpointId, type Problem } from "@orvix-ai-crm/contracts";
import { formatTimeRangeLabel, zonedTimeToEpochMs } from "@orvix-ai-crm/core";
import realEstate from "@orvix-ai-crm/vertical-real-estate";
import { ApiError } from "../../api/client";
import type { CalendarApi } from "../../calendar/api";
import type { SheetPreview } from "../../calendar/booking-sheet";
import type { CalendarSearch } from "../../calendar/search";
import { MOCK_ROUTES, type RouteContext } from "../../mocks/routes";
import { MockStore } from "../../mocks/store";
import { PREVIEW_NOW } from "../chat/fixtures";

/**
 * The calendar state registry (1.11a; ADR-0021 §24; design-system §15): one entry per week,
 * agenda and booking-sheet state, each at `/__preview/calendar/<id>`. The data comes from the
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

const id = (kind: "booking" | "resource", key: string) => fixtureId(realEstate.key, kind, key);
export const NADIA = id("booking", "nadia-craftsman-showing");
export const MARCUS = id("booking", "marcus-consultation");
export const OMAR = id("booking", "omar-ranch-showing");
export const GRACE = id("booking", "grace-cancelled-showing");
const ARRIVAL = "9b1d3c5e-7f2a-4b6c-8d0e-1f2a3b4c5d6e";
const OVERLAP_1 = "a1c2e3f4-5b6c-4d7e-8f9a-0b1c2d3e4f5a";
const OVERLAP_2 = "b2d3f4a5-6c7d-4e8f-9a0b-1c2d3e4f5a6b";
const MISSING = "c3e4a5b6-7d8e-4f9a-8b1c-2d3e4f5a6b7c";

/** What a state page does right after it renders. */
export type StateAction = { kind: "cancel"; flush?: boolean } | { kind: "move" };

export interface CalendarStateView {
  now: number;
  search: CalendarSearch;
  viewerZone?: string;
  setup?: (store: MockStore) => void;
  /** API calls that hang or fail on purpose. */
  api?: Partial<Record<keyof CalendarApi, "pending" | "error" | "stale">>;
  sheet?: SheetPreview;
  highlight?: readonly string[];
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

const A = (search: CalendarSearch = {}, rest: Partial<CalendarStateView> = {}) => ({
  now: NOW_A,
  search,
  ...rest,
});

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
      "Four showings; Priya Raman's time off listed under Tuesday's heading as plain text (it becomes a button with 1.11b's sheet).",
    build: () => A({ view: "week", week: "2026-12-13" }),
  },
  {
    id: "week-agent",
    title: "One agent: extra hours",
    description:
      "Maya Chen chosen: her hours shaded, the Sunday open house drawn as a dashed extra-hours band, Christmas closed, and her hours summary with From demo.",
    build: () => A({ view: "week", week: "2026-12-20", agent: "maya-chen" }),
  },
  {
    id: "week-agent-split",
    title: "One agent: lunch break and time off",
    description:
      "Priya Raman chosen: closed Sunday and Monday, a lunch break each weekday, and her closing appointment as hatched time off.",
    build: () => A({ view: "week", week: "2026-12-13", agent: "priya-raman" }),
  },
  {
    id: "week-holiday",
    title: "Holiday week",
    description:
      "Christmas Day closed for everyone; Maya Chen's Sunday extra hours under that day's heading.",
    build: () => A({ view: "week", week: "2026-12-20" }),
  },
  {
    id: "week-dst-spring",
    title: "Clocks go forward",
    description:
      "The week of Sun 14 Mar 2027 (a 23-hour Sunday): Maya Chen's weekend time off runs across the switch, cut per day; showings sit at their wall-clock times.",
    build: () => ({
      now: NOW_SPRING,
      search: { view: "week", week: "2027-03-14", agent: "maya-chen" },
      setup: (store) => {
        const maya = [...store.resources.values()].find((r) => r.key === "maya-chen");
        if (!maya) return;
        store.exceptions.set("d4f5a6b7-8e9f-4a0b-9c1d-2e3f4a5b6c7d", {
          id: "d4f5a6b7-8e9f-4a0b-9c1d-2e3f4a5b6c7d",
          resourceId: maya.id,
          kind: "blackout",
          start: new Date(zonedTimeToEpochMs("2027-03-13", "18:00", NY)).toISOString(),
          end: new Date(zonedTimeToEpochMs("2027-03-15", "11:00", NY)).toISOString(),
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
    title: "Overlapping showings",
    description:
      "Three agents' showings at the same time on Friday share lanes; at narrow widths the extra ones collapse into “+N” (44 px wide on touch).",
    build: () =>
      A(
        { view: "week" },
        {
          setup: (store) => {
            addShowing(store, OVERLAP_1, {
              resource: "daniel-ortiz",
              service: "in-person-showing",
              date: "2026-12-11",
              time: "10:00",
              client: "Ruth Calloway",
            });
            addShowing(store, OVERLAP_2, {
              resource: "priya-raman",
              service: "virtual-showing",
              date: "2026-12-11",
              time: "10:15",
              client: "Ben Okonkwo",
            });
          },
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
    description: "Priya Raman's week: her hours each day, her time off, her showings.",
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
    title: "Change time: too soon now",
    description:
      "The picked time fell inside the lead time: the day's times reloaded, with a sentence.",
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

export function previewStore(view: CalendarStateView): MockStore {
  const store = new MockStore({ now: () => view.now });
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
  };
}
