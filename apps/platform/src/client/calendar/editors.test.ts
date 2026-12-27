import {
  AvailabilityExceptionCreateRequest,
  type Booking,
  CalendarQuery,
  type Resource,
  ResourceHoursRequest,
  type WeeklyHours,
} from "@orvix-ai-crm/contracts";
import { addDays, localDateOf, WEEKDAY_KEYS, zonedTimeToEpochMs } from "@orvix-ai-crm/core";
import realEstate from "@orvix-ai-crm/vertical-real-estate";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  blankException,
  checkException,
  dateOrder,
  type ExceptionDraft,
  exceptionRequestProblem,
  NOTE_MAX,
  partsOf,
  rangeOf,
  readDate,
  showingsIn,
  warningWindows,
  withStart,
} from "./exception";
import { exceptionWhen, spanText } from "./format";
import {
  checkHours,
  copyDay,
  draftOfHours,
  emptyRange,
  type HoursDraft,
  hoursChangedSince,
  hoursDirty,
  hoursOf,
  sameHours,
  weekdayOrder,
  weeklyHoursProblem,
} from "./hours";
import { hyphenate } from "./hyphens";
import { calendarSpecOf, holidayMeetsClockChange } from "./spec";
import { pickerTimes } from "./times";

/**
 * The hours editor's and the exception sheet's pure parts (1.11b, ADR-0021 §18–§20, B1–B8): the
 * hand-written checks against the real contracts in both directions, the stricter rules on their
 * own, stored times off the step grid, the comparison behind "changed since you opened them", the
 * stretch the time-off warning asks about, and where long holiday names may break.
 */

const NY = "America/New_York";
const spec = calendarSpecOf(realEstate);
const base = realEstate.booking.weeklyHours as WeeklyHours;
const priya = realEstate.booking.resources.find((r) => r.key === "priya-raman")
  ?.weeklyHours as WeeklyHours;
const AGENT = "10000000-0000-4000-8000-000000000001";
/** Thu 10 Dec 2026, 10:00 in Atlanta. */
const NOW = zonedTimeToEpochMs("2026-12-10", "10:00", NY);
const context = { clock: spec, zone: NY, now: NOW, who: "an agent" };

const time = fc
  .tuple(fc.nat(23), fc.nat(59))
  .map(([h, m]) => `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`);
const almostTime = fc.oneof(
  { weight: 6, arbitrary: time },
  fc.constantFrom("24:00", "9:00", "09:60", "", "09:00:00", "٠٩:٠٠", "09:00 "),
);

const weekOf = <T>(day: fc.Arbitrary<T>) =>
  fc.record(Object.fromEntries(WEEKDAY_KEYS.map((k) => [k, day])));
/**
 * A day as people enter it: its times in order, up to five ranges (four are allowed), now and then
 * an empty range or two that touch. Random pairs are nearly always wrong in several ways at once, so
 * a good week, or one with a single fault, would hardly ever come up.
 */
const hour = fc.nat(23).map((h) => `${String(h).padStart(2, "0")}:00`);
const tidyDay = fc
  .oneof(
    { weight: 5, arbitrary: fc.uniqueArray(hour, { maxLength: 10 }) },
    { weight: 1, arbitrary: fc.array(hour, { maxLength: 8 }) },
  )
  .map((times) => {
    const sorted = [...times].sort();
    return Array.from({ length: Math.floor(sorted.length / 2) }, (_, i): [string, string] => [
      sorted[i * 2] as string,
      sorted[i * 2 + 1] as string,
    ]);
  });

const rowsOf = (ranges: [string, string][]) => ranges.map(([from, to], id) => ({ id, from, to }));

describe("the hours editor's checks and the contract agree", () => {
  it("on any weekly hours, valid or hostile (two-way property)", () => {
    const range = fc.oneof(
      { weight: 8, arbitrary: fc.tuple(almostTime, almostTime) },
      fc.array(almostTime, { maxLength: 3 }),
      fc.anything({ maxDepth: 1 }),
    );
    const day = fc.oneof(
      { weight: 9, arbitrary: fc.array(range, { maxLength: 5 }) },
      fc.anything({ maxDepth: 1 }),
    );
    const week = fc.oneof(
      { weight: 6, arbitrary: weekOf(tidyDay) },
      // A good week but for one day, or with keys it shouldn't have.
      {
        weight: 5,
        arbitrary: fc
          .tuple(weekOf(tidyDay), fc.constantFrom(...WEEKDAY_KEYS), day)
          .map(([w, key, odd]) => ({ ...w, [key]: odd })),
      },
      {
        weight: 2,
        arbitrary: fc
          .tuple(weekOf(tidyDay), fc.dictionary(fc.string(), day, { maxKeys: 2 }))
          .map(([w, extra]) => ({ ...w, ...extra })),
      },
      { weight: 1, arbitrary: weekOf(day) },
      { weight: 1, arbitrary: fc.anything({ maxDepth: 2 }) },
    );
    const valid: number[] = [];
    fc.assert(
      fc.property(week, (weeklyHours) => {
        const parsed = ResourceHoursRequest.safeParse({ weeklyHours });
        if (parsed.success) {
          const days = Object.values(parsed.data.weeklyHours);
          valid.push(Math.max(...days.map((ranges) => ranges.length)));
        }
        expect(weeklyHoursProblem(weeklyHours) === null).toBe(parsed.success);
      }),
      { numRuns: 1500 },
    );
    // Not only on nonsense: good weeks came up often, with days of four ranges among them.
    expect(valid.length).toBeGreaterThan(150);
    expect(valid.filter((longest) => longest === 4).length).toBeGreaterThan(20);
  }, 30_000);

  it("on whatever the form can hold: no message means a request the server takes (property)", () => {
    const pick = fc.option(time, { nil: null, freq: 12 });
    const row = fc.record({ id: fc.nat(), from: pick, to: pick });
    const ranges = fc.oneof(
      { weight: 15, arbitrary: tidyDay.map((d) => d.slice(0, 4)).map(rowsOf) },
      { weight: 1, arbitrary: fc.array(row, { maxLength: 4 }) },
    );
    const draft = weekOf(fc.record({ open: fc.boolean(), ranges }));
    let passed = 0;
    fc.assert(
      fc.property(draft, (raw) => {
        const form = raw as unknown as HoursDraft;
        const issues = checkHours(form, spec);
        const whole = WEEKDAY_KEYS.every(
          (k) =>
            !form[k].open ||
            (form[k].ranges.length > 0 && form[k].ranges.every((r) => r.from && r.to)),
        );
        const sent = ResourceHoursRequest.safeParse({ weeklyHours: hoursOf(form) }).success;
        if (issues.length === 0) passed += 1;
        expect(issues.length === 0).toBe(whole && sent);
      }),
      { numRuns: 1000 },
    );
    expect(passed).toBeGreaterThan(100);
  }, 30_000);
});

describe("the hours form", () => {
  const edit = (
    draft: HoursDraft,
    day: (typeof WEEKDAY_KEYS)[number],
    ranges: [string, string][],
  ) => ({
    ...draft,
    [day]: { open: true, ranges: ranges.map(([from, to]) => ({ ...emptyRange(), from, to })) },
  });

  it("round-trips an agent's hours, and opening them changes nothing", () => {
    for (const hours of [base, priya]) {
      const draft = draftOfHours(hours);
      expect(hoursOf(draft)).toEqual(hours);
      expect(hoursDirty(draft, hours)).toBe(false);
      expect(checkHours(draft, spec)).toEqual([]);
    }
  });

  it("keeps a stored time off the step grid as its own choice until it's changed (B8)", () => {
    const stored: WeeklyHours = { ...base, sat: [["10:10", "14:05"]] };
    const draft = draftOfHours(stored);
    expect(hoursDirty(draft, stored)).toBe(false);
    const times = pickerTimes(spec, ["10:10"]);
    expect(times).toHaveLength(97);
    expect(times.map((t) => t.value).slice(12, 15)).toEqual(["10:00", "10:10", "10:15"]);
    // Another day changes; Saturday is sent as it was stored.
    const saved = hoursOf(edit(draft, "mon", [["09:00", "16:00"]]));
    expect(saved.sat).toEqual([["10:10", "14:05"]]);
    expect(weeklyHoursProblem(saved)).toBeNull();
  });

  it("lists the vertical's own steps, from the opening hours round to them", () => {
    // Every step the contract allows (5 to 60 minutes) fills the day; real estate's is 15.
    for (const [slotStepMin, count] of [
      [5, 288],
      [15, 96],
      [30, 48],
    ] as const) {
      expect(pickerTimes({ ...spec, slotStepMin })).toHaveLength(count);
    }
    expect(pickerTimes(spec)[0]?.value).toBe("07:00");
    // Two hours before 9:30, on an hourly grid; a day that opens at 1:00 starts at midnight.
    const hourly = { locale: "en-GB", hourCycle: "h23", slotStepMin: 60 } as const;
    const times = pickerTimes({ ...hourly, openMinutes: [570, 1080] });
    expect(times[0]).toEqual({ value: "07:00", label: "7:00" });
    expect(times.at(-1)?.value).toBe("06:00");
    expect(pickerTimes({ ...hourly, openMinutes: [60, 600] })[0]?.value).toBe("00:00");
  });

  it("sorts a day's ranges before they're sent, and says what's wrong in people's words", () => {
    const draft = edit(draftOfHours(base), "tue", [
      ["14:00", "18:00"],
      ["10:00", "13:00"],
    ]);
    expect(checkHours(draft, spec)).toEqual([]);
    expect(hoursOf(draft).tue).toEqual([
      ["10:00", "13:00"],
      ["14:00", "18:00"],
    ]);
    const say = (ranges: [string, string][]) =>
      checkHours(edit(draftOfHours(base), "tue", ranges), spec).map((i) => [i.field, i.message]);
    expect(say([["09:00", "09:00"]])).toEqual([
      ["hours-tue-0-to", "End time must be after 9:00 AM"],
    ]);
    expect(
      say([
        ["12:00", "17:00"],
        ["09:00", "13:00"],
      ]),
    ).toEqual([
      ["hours-tue-0-from", "Leave a break between 12:00 PM and 1:00 PM, or join them into one"],
    ]);
    expect(
      say([
        ["09:00", "12:00"],
        ["12:00", "17:00"],
      ]),
    ).toEqual([["hours-tue-1-from", "Leave a break after 12:00 PM, or join them into one"]]);
  });

  it("asks for the times of a day just switched on, in the locale's day order", () => {
    const draft = draftOfHours(base);
    const open = {
      ...draft,
      sun: { open: true, ranges: [emptyRange()] },
      mon: { open: true, ranges: [{ ...emptyRange(), from: "09:00", to: null }] },
    };
    expect(hoursDirty(open, base)).toBe(true);
    expect(checkHours(open, spec, weekdayOrder(7)).map((i) => [i.field, i.message])).toEqual([
      ["hours-sun-0-from", "Enter a start time"],
      ["hours-sun-0-to", "Enter an end time"],
      ["hours-mon-0-to", "Enter an end time"],
    ]);
  });

  it("copies a day's times and whether it's open, and only to the days chosen", () => {
    const draft = draftOfHours(priya);
    const copied = hoursOf(copyDay(draft, "tue", ["mon", "sun", "tue"]));
    expect(copied.mon).toEqual(priya.tue);
    expect(copied.sun).toEqual(priya.tue);
    expect(copied.sat).toEqual(priya.sat);
    expect(hoursOf(copyDay(draft, "mon", ["wed"])).wed).toEqual([]);
  });

  it("says an agent's hours changed only when they or their origin really did (B4)", () => {
    const opened: Pick<Resource, "weeklyHours" | "origin"> = { weeklyHours: priya, origin: "own" };
    // What an exception added elsewhere refetches: the same hours, in new objects.
    expect(hoursChangedSince(opened, structuredClone(opened))).toBe(false);
    const later = { ...structuredClone(opened) };
    later.weeklyHours.tue = [
      ["07:00", "13:00"],
      ["14:00", "18:00"],
    ];
    expect(hoursChangedSince(opened, later)).toBe(true);
    expect(hoursChangedSince(opened, { ...opened, origin: "inherited" })).toBe(true);
    expect(sameHours(priya, base)).toBe(false);
  });
});

describe("the exception form's checks and the contract agree", () => {
  it("on any request, valid or hostile (two-way property)", () => {
    const instant = fc.oneof(
      {
        weight: 6,
        arbitrary: fc.integer({ min: 0, max: 4e12 }).map((ms) => new Date(ms).toISOString()),
      },
      fc.constantFrom("2026-02-30T10:00:00.000Z", "2026-12-10T10:00:00Z", "2026-12-10", "", "x"),
    );
    // Mostly a real stretch, from one that ends as it starts to months.
    const stretch = fc
      .tuple(fc.integer({ min: 0, max: 4e12 }), fc.integer({ min: 0, max: 200 * 86_400_000 }))
      .map(([at, long]) => [new Date(at).toISOString(), new Date(at + long).toISOString()]);
    const ends = fc.oneof({ weight: 5, arbitrary: stretch }, fc.tuple(instant, instant));
    const text = fc.oneof(
      fc.string({ maxLength: 90 }),
      fc.string({ unit: "binary", maxLength: 90 }),
      fc.constantFrom(" ", "\u202eabc", "a\nb", "é".repeat(80), "😀".repeat(80), "😀".repeat(81)),
    );
    const body = fc.record(
      {
        resourceId: fc.oneof(
          { weight: 6, arbitrary: fc.uuid() },
          fc.constantFrom(
            "",
            "00000000-0000-0000-0000-000000000000",
            "maya-chen",
            AGENT.toUpperCase(),
          ),
        ),
        kind: fc.oneof(
          { weight: 9, arbitrary: fc.constantFrom("blackout", "extra") },
          fc.constantFrom("Blackout", null),
        ),
        ends,
        note: fc.oneof({ weight: 2, arbitrary: fc.constant(null) }, text, fc.constant(undefined)),
      },
      { noNullPrototype: true },
    );
    const request = fc
      .tuple(
        body,
        fc.oneof({ weight: 9, arbitrary: fc.constant({}) }, fc.constant({ tenantId: "x" })),
      )
      .map(
        ([
          {
            ends: [start, end],
            ...rest
          },
          extra,
        ]) => ({ ...rest, start, end, ...extra }),
      );
    const any = fc.oneof({ weight: 12, arbitrary: request }, fc.anything({ maxDepth: 1 }));
    let valid = 0;
    fc.assert(
      fc.property(any, (value) => {
        const contract = AvailabilityExceptionCreateRequest.safeParse(value).success;
        if (contract) valid += 1;
        expect(exceptionRequestProblem(value) === null).toBe(contract);
      }),
      { numRuns: 2000 },
    );
    expect(valid).toBeGreaterThan(300);
  }, 30_000);

  it("on whatever the form can hold: no message means a request the server takes (property)", () => {
    const part = (max: number) =>
      fc.oneof(
        { weight: 8, arbitrary: fc.integer({ min: 1, max }).map(String) },
        fc.string({ maxLength: 3 }),
      );
    const parts = fc.record({
      day: part(31),
      month: part(12),
      year: fc.constantFrom("2026", "2027", "2028", "27", ""),
    });
    // Mostly real dates around today, the end on the same day or later.
    const dates = fc.oneof(
      {
        weight: 5,
        arbitrary: fc.tuple(fc.integer({ min: -3, max: 400 }), fc.nat(40)).map(([from, long]) => {
          const first = addDays("2026-12-10", from);
          return [partsOf(first), partsOf(addDays(first, long))] as const;
        }),
      },
      fc.tuple(parts, parts),
    );
    const pick = fc.option(time, { nil: null, freq: 10 });
    const draft: fc.Arbitrary<ExceptionDraft> = fc
      .record({
        kind: fc.constantFrom("blackout" as const, "extra" as const),
        resourceId: fc.option(fc.constant(AGENT), { nil: null, freq: 12 }),
        dates,
        startTime: pick,
        endTime: pick,
        allDay: fc.boolean(),
        note: fc.oneof(fc.string({ maxLength: 90 }), fc.constantFrom("", "\u202eabc", "a\nb")),
      })
      .map(({ dates: [start, end], ...rest }) => ({ ...rest, start, end }));
    let passed = 0;
    fc.assert(
      fc.property(draft, (form) => {
        const result = checkException(form, context);
        if (!result.ok) {
          expect(result.issues.length).toBeGreaterThan(0);
          return;
        }
        passed += 1;
        expect(AvailabilityExceptionCreateRequest.safeParse(result.body).success).toBe(true);
        expect(exceptionRequestProblem(result.body)).toBeNull();
        expect(Date.parse(result.body.end)).toBeGreaterThan(NOW);
      }),
      { numRuns: 3000 },
    );
    expect(passed).toBeGreaterThan(500);
  }, 30_000);
});

describe("the exception form (GOV.UK dates, office time)", () => {
  const draft = (patch: Partial<ExceptionDraft> = {}): ExceptionDraft => ({
    ...blankException("blackout", AGENT, "2026-12-15"),
    startTime: "14:00",
    endTime: "18:00",
    ...patch,
  });
  const messages = (patch: Partial<ExceptionDraft>) => {
    const result = checkException(draft(patch), context);
    return result.ok ? [] : result.issues.map((i) => [i.field, i.message]);
  };

  it("asks for a date's parts in the locale's order", () => {
    expect(dateOrder("en-US")).toEqual(["month", "day", "year"]);
    expect(dateOrder("en-GB")).toEqual(["day", "month", "year"]);
    expect(dateOrder("ja-JP")).toEqual(["year", "month", "day"]);
  });

  it("sends the range in office time, whole days to the next midnight, across a clock change", () => {
    const sent = checkException(draft({ note: "  Closing appointment " }), context);
    expect(sent).toEqual({
      ok: true,
      body: {
        resourceId: AGENT,
        kind: "blackout",
        start: "2026-12-15T19:00:00.000Z",
        end: "2026-12-15T23:00:00.000Z",
        note: "Closing appointment",
      },
    });
    const days = { start: partsOf("2027-03-13"), end: partsOf("2027-03-14"), allDay: true };
    const range = rangeOf(draft({ ...days, startTime: null, endTime: null }), NY);
    expect(range && (range.end - range.start) / 3_600_000).toBe(47);
    // Extra hours are always timed.
    expect(
      rangeOf(draft({ ...days, kind: "extra", startTime: null, endTime: null }), NY),
    ).toBeNull();
  });

  it("words every problem for people", () => {
    expect(messages({ resourceId: null })).toEqual([["agent", "Choose an agent"]]);
    expect(messages({ start: { day: "", month: "", year: "" } })).toEqual([
      ["start-month", "Enter a start date"],
    ]);
    expect(messages({ start: { day: "", month: "12", year: "" } })).toEqual([
      ["start-day", "Start date must include a day and year"],
    ]);
    expect(messages({ end: { day: "31", month: "2", year: "2027" } })).toEqual([
      ["end-day", "End date must be a real date"],
    ]);
    expect(messages({ end: { day: "15", month: "13", year: "2026" } })[0]?.[0]).toBe("end-month");
    expect(messages({ end: partsOf("2026-12-14") })).toEqual([
      ["end-month", "End date must be the same as or after the start date"],
    ]);
    expect(messages({ startTime: null, endTime: null })).toEqual([
      ["start-time", "Enter a start time"],
      ["end-time", "Enter an end time"],
    ]);
    expect(messages({ endTime: "14:00" })).toEqual([
      ["end-time", "End time must be after 2:00 PM"],
    ]);
    expect(messages({ note: "x".repeat(NOTE_MAX + 1) })).toEqual([
      ["note", "Note must be 80 characters or less"],
    ]);
  });

  it("is stricter than the contract: today or later, and not already over (note 3)", () => {
    const past = { start: partsOf("2026-12-09"), end: partsOf("2026-12-16") };
    expect(messages(past)).toEqual([["start-month", "Start date must be today or in the future"]]);
    const today = { start: partsOf("2026-12-10"), end: partsOf("2026-12-10") };
    expect(messages({ ...today, startTime: "08:00", endTime: "09:00" })).toEqual([
      ["end-time", "End time must be in the future"],
    ]);
    expect(messages({ ...today, startTime: "08:00", endTime: "11:00" })).toEqual([]);
    // The contract itself takes both.
    const yesterday = {
      resourceId: AGENT,
      kind: "blackout",
      start: "2026-12-09T19:00:00.000Z",
      end: "2026-12-09T23:00:00.000Z",
      note: null,
    };
    expect(exceptionRequestProblem(yesterday)).toBeNull();
    expect(AvailabilityExceptionCreateRequest.safeParse(yesterday).success).toBe(true);
  });

  it("moves the end date along while it's the same day as the start", () => {
    const moved = withStart(draft(), partsOf("2026-12-18"));
    expect(moved.end).toEqual(partsOf("2026-12-18"));
    const later = withStart(draft({ end: partsOf("2026-12-20") }), partsOf("2026-12-18"));
    expect(later.end).toEqual(partsOf("2026-12-20"));
  });

  it("reads dates typed with leading zeros, spaces or the locale's own digits", () => {
    expect(readDate({ day: "05", month: "01", year: "2027" })).toEqual({ date: "2027-01-05" });
    expect(readDate({ day: " 5", month: "1 ", year: "٢٠٢٧" })).toEqual({ date: "2027-01-05" });
    expect(readDate({ day: "29", month: "2", year: "2027" })).toEqual({ wrong: "day" });
    expect(readDate({ day: "5", month: "1", year: "27" })).toEqual({ wrong: "year" });
  });

  it("says when an exception runs", () => {
    const at = (from: string, to: string) => ({
      start: new Date(zonedTimeToEpochMs(from.slice(0, 10), from.slice(11), NY)).toISOString(),
      end: new Date(zonedTimeToEpochMs(to.slice(0, 10), to.slice(11), NY)).toISOString(),
    });
    const say = (from: string, to: string) => exceptionWhen(spec, NY, at(from, to), NOW);
    expect(say("2026-12-15 14:00", "2026-12-15 18:00")).toMatch(
      /^Tue, Dec 15 · 2:00\s–\s6:00\sPM$/,
    );
    expect(say("2026-12-21 00:00", "2026-12-24 00:00")).toBe("Mon, Dec 21 – Wed, Dec 23 · All day");
    expect(say("2026-12-21 00:00", "2026-12-22 00:00")).toBe("Mon, Dec 21 · All day");
    expect(say("2027-03-13 18:00", "2027-03-15 11:00")).toBe(
      "Sat, Mar 13, 2027, 6:00 PM – Mon, Mar 15, 2027, 11:00 AM",
    );
    expect(spanText(spec, { from: 0, to: 1440 })).toBe("all day");
    expect(spanText(spec, { from: 1080, to: 1440 })).toBe("from 6:00 PM");
    expect(spanText(spec, { from: 0, to: 660 })).toBe("until 11:00 AM");
  });
});

describe("time off over booked showings (D7, B5)", () => {
  const day = (date: string, clock = "00:00") => zonedTimeToEpochMs(date, clock, NY);

  it("asks about now to the horizon only, in pieces the endpoint takes", () => {
    const year = { start: day("2026-12-10"), end: day("2027-12-10") };
    expect(warningWindows(year, NOW, 21, NY)).toEqual([["2026-12-10", "2027-01-01"]]);
    expect(warningWindows(year, NOW, 60, NY)).toEqual([
      ["2026-12-10", "2027-01-21"],
      ["2027-01-22", "2027-02-09"],
    ]);
    const short = { start: day("2026-12-15", "14:00"), end: day("2026-12-15", "18:00") };
    expect(warningWindows(short, NOW, 21, NY)).toEqual([["2026-12-15", "2026-12-15"]]);
    const far = { start: day("2027-06-01"), end: day("2027-06-02") };
    expect(warningWindows(far, NOW, 21, NY)).toEqual([]);
  });

  it("covers every bookable day of the range once, and only allowed queries (property)", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: -40, max: 90 }),
        fc.integer({ min: 1, max: 400 }),
        fc.integer({ min: 1, max: 60 }),
        (from, days, horizon) => {
          const today = localDateOf(NOW, NY);
          const range = { start: day(addDays(today, from)), end: day(addDays(today, from + days)) };
          const asked = warningWindows(range, NOW, horizon, NY).flatMap(([a, b]) => {
            expect(CalendarQuery.safeParse({ from: a, to: b }).success).toBe(true);
            const all: string[] = [];
            for (let d = a; d <= b; d = addDays(d, 1)) all.push(d);
            return all;
          });
          expect(new Set(asked).size).toBe(asked.length);
          for (let i = 0; i <= horizon; i++) {
            const inRange = i >= from && i < from + days;
            if (inRange) expect(asked).toContain(addDays(today, i));
          }
        },
      ),
      { numRuns: 200 },
    );
  });

  it("counts confirmed showings of that agent that can still move, not a cancel on its way", () => {
    const showing = (id: string, date: string, clock: string, patch: Partial<Booking> = {}) =>
      ({
        id,
        status: "confirmed",
        resource: { id: AGENT },
        start: new Date(day(date, clock)).toISOString(),
        end: new Date(day(date, clock) + 30 * 60_000).toISOString(),
        ...patch,
      }) as Booking;
    const rows = [
      showing("later", "2026-12-16", "09:00"),
      showing("in", "2026-12-15", "15:00"),
      showing("edge", "2026-12-15", "13:45"),
      showing("before", "2026-12-15", "13:30"),
      showing("cancelled", "2026-12-15", "16:00", { status: "cancelled" }),
      showing("other", "2026-12-15", "16:00", { resource: { id: "x" } as Booking["resource"] }),
      showing("going", "2026-12-15", "17:00"),
      showing("in", "2026-12-15", "15:00"),
    ];
    const range = { start: day("2026-12-15", "14:00"), end: day("2026-12-17") };
    const found = showingsIn(rows, AGENT, range, NOW, (id) => id === "going");
    expect(found.map((b) => b.id)).toEqual(["edge", "in", "later"]);
    const started = { start: NOW - 3_600_000, end: NOW + 3_600_000 };
    expect(showingsIn([showing("now", "2026-12-10", "09:45")], AGENT, started, NOW)).toEqual([]);
  });
});

describe("where a long word may break in a narrow day header (B3)", () => {
  const shown = (word: string) => hyphenate(word).replaceAll("\u00AD", "|");

  it("breaks holiday names at a syllable, in several languages", () => {
    expect(["Independence", "Thanksgiving", "Christmas", "Memorial"].map(shown)).toEqual([
      "Indepen|dence",
      "Thanks|giving",
      "Christ|mas",
      "Memo|rial",
    ]);
    expect(["Weihnachtsfeiertag", "Allerheiligen", "Karfreitag", "Assomption"].map(shown)).toEqual([
      "Weih|nachts|feier|tag",
      "Aller|heiligen",
      "Kar|freitag",
      "Assomp|tion",
    ]);
  });

  it("leaves short words, other scripts and numbers alone, and never changes the letters (property)", () => {
    expect(["Labor", "Closed", "Day", "الاستقلال", "2027-11-25"].map(shown)).toEqual([
      "Labor",
      "Closed",
      "Day",
      "الاستقلال",
      "2027-11-25",
    ]);
    const letters = fc.stringMatching(/^[a-zäöüéñ]{1,20}$/);
    fc.assert(
      fc.property(letters, (word) => {
        const pieces = hyphenate(word).split("\u00AD");
        expect(pieces.join("")).toBe(word);
        if (pieces.length > 1) for (const p of pieces) expect(p.length).toBeGreaterThanOrEqual(2);
        expect(pieces[0]?.length).toBeGreaterThanOrEqual(Math.min(3, word.length));
      }),
      { numRuns: 500 },
    );
  });

  it("knows whether a holiday can fall on a clock-change day", () => {
    expect(spec.holidays).toEqual(realEstate.booking.holidays.map((h) => h.name));
    expect(spec.holidayOnClockChange).toBe(false);
    // All Saints' Day falls on the first Sunday of November in some years; Easter Sunday 2027 is
    // the day clocks go forward in Europe.
    expect(holidayMeetsClockChange(["11-01"], NY)).toBe(true);
    expect(holidayMeetsClockChange(["2027-03-28"], "Europe/London")).toBe(true);
    expect(holidayMeetsClockChange(["02-29", "12-25"], NY)).toBe(false);
  });
});
