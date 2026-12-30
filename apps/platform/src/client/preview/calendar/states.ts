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
import { CALENDAR, type CalendarId } from "../gallery/calendar";
import { withBuilders } from "../gallery/types";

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
  /** A save that fails, then someone else's change to the same hours. */
  | { kind: "fail-then-change"; change: (store: MockStore) => void }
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

const BUILDERS: Readonly<Record<CalendarId, CalendarState["build"]>> = {
  // ── The week view ──
  week: () => A({ view: "week" }),
  "week-next": () => A({ view: "week", week: "2026-12-13" }),
  "week-agent": () => A({ view: "week", week: "2026-12-20", agent: "maya-chen" }),
  "week-agent-split": () => A({ view: "week", week: "2026-12-13", agent: "priya-raman" }),
  "week-holiday": () => A({ view: "week", week: "2026-12-20" }),
  "week-dst-spring": () => ({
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
  "week-dst-fall": () => ({ now: NOW_FALL, search: { view: "week", week: "2027-11-07" } }),
  "week-overlap": () => A({ view: "week" }, { setup: besideNadia(2) }),
  "week-overlap-two": () => A({ view: "week" }, { setup: besideNadia(1) }),
  "week-overlap-list": () =>
    A({ view: "week" }, { setup: besideNadia(2), width: 660, after: { kind: "more" } }),
  "week-overlap-short": () =>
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
  "week-back-to-back": () =>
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
  "week-past": () => A({ view: "week", week: "2026-11-22" }),
  "week-empty": () => A({ view: "week", week: "2027-01-10" }),
  "week-loading": () => A({ view: "week" }, { api: { week: "pending" } }),
  "week-error": () => A({ view: "week" }, { api: { week: "error" } }),
  "week-arrival": () =>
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
  "week-moved-elsewhere": () =>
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
  "week-other-zone": () => A({ view: "week" }, { viewerZone: "Asia/Karachi" }),
  // ── The agenda ──
  agenda: () => A({ view: "agenda" }),
  "agenda-agent": () => A({ view: "agenda", week: "2026-12-13", agent: "priya-raman" }),
  "agenda-holiday": () => A({ view: "agenda", week: "2026-12-20" }),
  "agenda-empty": () => A({ view: "agenda", week: "2027-01-10" }),
  "agenda-loading": () => A({ view: "agenda" }, { api: { week: "pending" } }),
  "agenda-error": () => A({ view: "agenda" }, { api: { week: "error" } }),
  "agenda-arrival": () =>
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
  // ── The booking sheet ──
  booking: () => A({ view: "week", booking: NADIA }),
  "booking-no-property": () => A({ view: "week", week: "2026-12-13", booking: MARCUS }),
  "booking-past": () => A({ view: "week", week: "2026-11-22", booking: OMAR }),
  "booking-cancelled": () => A({ view: "week", week: "2026-12-13", booking: GRACE }),
  "booking-loading": () => A({ view: "week", booking: OMAR }, { api: { booking: "pending" } }),
  "booking-not-found": () => A({ view: "week", booking: MISSING }),
  "booking-your-time": () => A({ view: "week", booking: NADIA }, { viewerZone: "Asia/Karachi" }),
  "booking-cancel-confirm": () =>
    A({ view: "week", booking: NADIA }, { sheet: { cancelConfirm: true } }),
  "booking-cancel-undo": () => A({ view: "week", booking: NADIA }, { after: { kind: "cancel" } }),
  "booking-cancel-failed": () =>
    A(
      { view: "week", booking: NADIA },
      { api: { cancel: "error" }, after: { kind: "cancel", flush: true } },
    ),
  "booking-cancel-stale": () =>
    A(
      { view: "week", booking: NADIA },
      { api: { cancel: "stale" }, after: { kind: "cancel", flush: true } },
    ),
  "booking-reschedule-days": () => A({ view: "week", booking: NADIA }, { sheet: { mode: "days" } }),
  "booking-reschedule-times": () =>
    A({ view: "week", booking: NADIA }, { sheet: { mode: "times", day: "2026-12-14" } }),
  "booking-reschedule-confirm": () =>
    A({ view: "week", booking: NADIA }, { sheet: { mode: "confirm", day: "2026-12-14", slot: 2 } }),
  "booking-reschedule-taken": () =>
    A(
      { view: "week", booking: NADIA },
      { sheet: { mode: "times", day: "2026-12-14", error: "taken" } },
    ),
  "booking-reschedule-taken-none": () =>
    A(
      { view: "week", booking: NADIA },
      { sheet: { mode: "times", day: "2026-12-14", error: "taken-none" } },
    ),
  "booking-reschedule-stale": () =>
    A(
      { view: "week", booking: NADIA },
      { sheet: { mode: "confirm", day: "2026-12-14", slot: 2, error: "stale" } },
    ),
  "booking-reschedule-failed": () =>
    A(
      { view: "week", booking: NADIA },
      { sheet: { mode: "confirm", day: "2026-12-14", slot: 2, error: "failed" } },
    ),
  "booking-reschedule-expired": () =>
    A(
      { view: "week", booking: NADIA },
      { sheet: { mode: "times", day: "2026-12-14", error: "expired" } },
    ),
  "booking-rescheduled": () =>
    A(
      { view: "week", booking: NADIA },
      { sheet: { mode: "confirm", day: "2026-12-14", slot: 2 }, after: { kind: "move" } },
    ),
  // ── Time off and extra hours on the page (1.11b) ──
  "week-changes": () => A({ view: "week", week: "2026-12-13" }, { setup: twoOnWednesday }),
  "week-changes-list": () =>
    A({ view: "week", week: "2026-12-13" }, { setup: twoOnWednesday, openDay: "2026-12-16" }),
  "week-agent-changes": () => A({ view: "week", week: "2026-12-13", agent: "priya-raman" }),
  "week-holiday-extra": () =>
    A({ view: "week", week: "2026-12-20", agent: "maya-chen" }, { setup: onChristmas }),
  "week-headers-full": () =>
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
  "edit-hours-agents": () => A({ view: "week" }, { openAgents: true }),
  "agenda-changes": () => A({ view: "agenda", week: "2026-12-13" }, { setup: twoOnWednesday }),
  "agent-line-held": () =>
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
  // ── The hours editor (1.11b) ──
  hours: () => H(),
  "hours-closed-day": () => H({ draft: (d) => ({ ...d, tue: { ...d.tue, open: false } }) }),
  "hours-four-ranges": () =>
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
  "hours-time": () => ({
    ...H(),
    after: { kind: "type" as const, into: "field-hours-tue-0-from", text: "2" },
  }),
  "hours-off-step": () => ({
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
  "hours-copy": () => ({
    ...H(),
    after: { kind: "copy" as const, day: "tue" as const, tick: [2, 3] },
  }),
  "hours-invalid": () =>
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
  "hours-unsaved": () =>
    H({ prompt: true, draft: (d) => ({ ...d, tue: { ...d.tue, open: false } }) }),
  "hours-changed": () => H({ openedWith: (hours) => ({ ...hours, sat: [["09:00", "12:00"]] }) }),
  "hours-failed": () =>
    H({ failure: true, draft: (d) => ({ ...d, tue: { ...d.tue, open: false } }) }),
  "hours-failed-changed": () => ({
    ...H({ draft: (d) => ({ ...d, tue: { ...d.tue, open: false } }) }),
    api: { setHours: "error" },
    after: {
      kind: "fail-then-change",
      change: (store) => {
        const priya = [...store.resources.values()].find((r) => r.key === "priya-raman");
        if (!priya) return;
        const weeklyHours = { ...priya.weeklyHours, sat: [["09:00", "12:00"]] };
        store.resources.set(priya.id, { ...priya, origin: "own", weeklyHours } as typeof priya);
      },
    },
  }),
  "hours-saved": () => ({
    ...H({ saved: true }),
    setup: (store: MockStore) => {
      const priya = [...store.resources.values()].find((r) => r.key === "priya-raman");
      if (priya) store.resources.set(priya.id, { ...priya, origin: "own" });
    },
  }),
  // ── A new exception (1.11b) ──
  "exception-new": () => X({}, { agent: "priya-raman" }),
  "exception-new-anyone": () => X({}, { week: "2026-12-06" }),
  "exception-all-day": () =>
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
  "exception-extra": () => ({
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
  "exception-invalid": () =>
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
  "exception-warning": () =>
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
  "exception-failed": () =>
    X({ failure: true, draft: { startTime: "09:00", endTime: "10:00" } }, { agent: "priya-raman" }),
  // ── A saved exception (1.11b) ──
  exception: () => V(PRIYA_OFF),
  "exception-booked": () => ({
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
  "exception-ended": () => ({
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
  "exception-delete": () => V(PRIYA_OFF, "2026-12-13", { confirmDelete: true }),
  "exception-deleted": () => ({ ...V(PRIYA_OFF), after: { kind: "delete" as const } }),
  "exception-delete-failed": () => ({
    ...V(PRIYA_OFF),
    api: { deleteException: "error" as const },
    after: { kind: "delete" as const, flush: true },
  }),
  "exception-gone": () => ({
    ...V(MAYA_EXTRA, "2026-12-20"),
    after: {
      kind: "elsewhere" as const,
      change: (store: MockStore) => {
        store.exceptions.delete(MAYA_EXTRA);
      },
    },
  }),
  "exception-not-found": () => V(MISSING),
};

export const CALENDAR_STATES: readonly CalendarState[] = withBuilders<
  (typeof CALENDAR)[number],
  CalendarState["build"]
>(CALENDAR, BUILDERS);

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
