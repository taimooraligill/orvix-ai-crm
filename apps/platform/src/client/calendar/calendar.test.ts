import type { AvailabilityException, Booking, Resource } from "@orvix-ai-crm/contracts";
import { zonedTimeToEpochMs } from "@orvix-ai-crm/core";
import realEstate from "@orvix-ai-crm/vertical-real-estate";
import fc from "fast-check";
import { afterEach, describe, expect, it, vi } from "vitest";
import { invalidationFor, REALTIME_KEYS } from "../realtime/events";
import { DelayedDeletes, type DeleteToasts } from "../shell/delayed-delete";
import {
  clockHour,
  clockRange,
  clockTime,
  dayHeading,
  hoursSummary,
  officeTime,
  officeTimeParts,
  viewerLine,
  weekLabel,
  zoneLine,
} from "./format";
import { parseCalendarSearch } from "./search";
import { settledWidthOf } from "./settled";
import { calendarSpecOf, firstDayOf, hourCycleOf } from "./spec";
import {
  agentDay,
  anyoneOpen,
  complementSpans,
  dayExceptions,
  hoursRange,
  packDay,
  spanOn,
  subtractSpans,
  unionSpans,
  visibleBookings,
  weekDays,
  widenTo,
} from "./week";

/**
 * The calendar's pure parts (ADR-0021 §11, §15, §22; design-system §11 "Calendar"): the search
 * params, the spec built at build time, the week's geometry in office time across clock changes,
 * the cropped hours (U2), the lanes and "+N", the words and times, the delayed cancel's failure
 * toast (D5), and booking events reaching the calendar (D4).
 */

const NY = "America/New_York";
const spec = calendarSpecOf(realEstate);
const H = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));

function resource(key: string, hours?: Resource["weeklyHours"]): Resource {
  const config = realEstate.booking.resources.find((r) => r.key === key);
  if (!config) throw new Error(key);
  return {
    id: `00000000-0000-4000-8000-0000000000${key.length.toString().padStart(2, "0")}`,
    key,
    name: config.name,
    kind: config.kind,
    roleTitle: config.roleTitle ?? null,
    avatarUrl: null,
    origin: "inherited",
    services: [...config.services],
    weeklyHours: hours ?? config.weeklyHours ?? realEstate.booking.weeklyHours,
  };
}

describe("search params (ADR-0021 §22)", () => {
  it("keeps valid values and drops the rest", () => {
    expect(
      parseCalendarSearch({
        view: "agenda",
        week: "2026-12-20",
        agent: "maya-chen",
        booking: "74FA5569-2755-51EC-81D8-48E8E9C85A13",
      }),
    ).toEqual({
      view: "agenda",
      week: "2026-12-20",
      agent: "maya-chen",
      booking: "74fa5569-2755-51ec-81d8-48e8e9c85a13",
    });
    expect(
      parseCalendarSearch({ view: "month", week: "2026-02-30", agent: "Maya Chen", booking: "x" }),
    ).toEqual({});
    expect(parseCalendarSearch({ week: 20261220, agent: ["maya-chen"] })).toEqual({});
  });

  it("opens an agent's hours, a new exception or a saved one, and one sheet at a time (1.11b)", () => {
    const id = "74fa5569-2755-51ec-81d8-48e8e9c85a13";
    expect(parseCalendarSearch({ hours: "priya-raman" })).toEqual({ hours: "priya-raman" });
    expect(parseCalendarSearch({ exception: "new" })).toEqual({ exception: "new" });
    expect(parseCalendarSearch({ exception: id.toUpperCase() })).toEqual({ exception: id });
    for (const bad of ["New", "", "x", 1, null, "new "]) {
      expect(parseCalendarSearch({ exception: bad })).toEqual({});
    }
    expect(parseCalendarSearch({ hours: "Priya Raman" })).toEqual({});
    expect(parseCalendarSearch({ booking: id, hours: "priya-raman", exception: "new" })).toEqual({
      booking: id,
    });
    expect(parseCalendarSearch({ hours: "priya-raman", exception: "new" })).toEqual({
      hours: "priya-raman",
    });
  });
});

describe("the calendar spec, built at build time (§15)", () => {
  it("reads the locale's first day of the week and hour cycle", () => {
    expect(firstDayOf("en-US")).toBe(7);
    expect(firstDayOf("en-GB")).toBe(1);
    expect(firstDayOf("de-DE")).toBe(1);
    expect(hourCycleOf("en-US")).toBe("h12");
    expect(hourCycleOf("en-GB")).toBe("h23");
  });

  it("takes the zone, step, lead time, horizon and opening range from config", () => {
    expect(spec).toEqual({
      timeZone: NY,
      locale: "en-US",
      firstDay: 7,
      hourCycle: "h12",
      slotStepMin: 15,
      leadTimeHours: 2,
      horizonDays: 21,
      openMinutes: [H("09:00"), H("18:00")],
      holidays: [
        "New Year's Day",
        "Independence Day",
        "Christmas Day",
        "Memorial Day",
        "Labor Day",
        "Thanksgiving Day",
      ],
      holidayOnClockChange: false,
    });
  });
});

describe("the week in office time (§11)", () => {
  it("starts on the locale's first day and marks today, the past, holidays and clock changes", () => {
    const days = weekDays("2027-03-14", NY, "2027-03-16", [
      { date: "2027-03-17", name: "St Patrick's Day" },
    ]);
    expect(days.map((d) => d.date)).toEqual([
      "2027-03-14",
      "2027-03-15",
      "2027-03-16",
      "2027-03-17",
      "2027-03-18",
      "2027-03-19",
      "2027-03-20",
    ]);
    expect(days[0]?.clockShift).toBe(60);
    expect(days[1]?.clockShift).toBe(0);
    expect(days.map((d) => d.today)).toEqual([false, false, true, false, false, false, false]);
    expect(days.filter((d) => d.past).map((d) => d.date)).toEqual(["2027-03-14", "2027-03-15"]);
    expect(days[3]?.holiday).toBe("St Patrick's Day");
    expect(weekDays("2027-11-07", NY, "2027-11-01")[0]?.clockShift).toBe(-60);
  });

  it("places a 9 AM showing at 9 AM before, on and after a clock change", () => {
    for (const date of ["2027-03-13", "2027-03-14", "2027-03-15"]) {
      const [day] = weekDays(date, NY, date);
      if (!day) throw new Error("day");
      const start = zonedTimeToEpochMs(date, "09:00", NY);
      expect(spanOn(day, start, start + 30 * 60_000, NY)).toEqual({ from: 540, to: 570 });
    }
  });

  it("cuts a multi-day block per day, keeping each day's own length", () => {
    const days = weekDays("2027-03-13", NY, "2027-03-13");
    const start = zonedTimeToEpochMs("2027-03-13", "18:00", NY);
    const end = zonedTimeToEpochMs("2027-03-15", "11:00", NY);
    const spans = days.slice(0, 3).map((day) => spanOn(day, start, end, NY));
    expect(spans).toEqual([
      { from: H("18:00"), to: 1440 },
      { from: 0, to: 1440 },
      { from: 0, to: H("11:00") },
    ]);
  });

  it("keeps a block's length inside the repeated hour of a fall-back day", () => {
    const [day] = weekDays("2027-11-07", NY, "2027-11-07");
    if (!day) throw new Error("day");
    const start = zonedTimeToEpochMs("2027-11-07", "01:30", NY); // 01:30 EDT
    const span = spanOn(day, start, start + 30 * 60_000, NY); // ends 01:00 EST
    expect(span?.from).toBe(90);
    expect(span?.to).toBe(120);
  });

  it("spans join, subtract and complement without gaps or overlaps (property)", () => {
    const span = fc
      .tuple(fc.integer({ min: 0, max: 1439 }), fc.integer({ min: 1, max: 600 }))
      .map(([from, len]) => ({ from, to: Math.min(1440, from + len) }));
    const inside = (m: number, s: readonly { from: number; to: number }[]) =>
      s.some((x) => m >= x.from && m < x.to);
    fc.assert(
      fc.property(fc.array(span, { maxLength: 8 }), fc.array(span, { maxLength: 6 }), (a, b) => {
        const union = unionSpans(a);
        const cut = subtractSpans(a, b);
        const rest = complementSpans(a, { from: 0, to: 1440 });
        // Every minute of the day with plain comparisons, and one assertion per run naming the first
        // wrong minute, so a failure is a shrunk counterexample, never a slow run of expects.
        let wrong: string | null = null;
        for (let i = 1; i < union.length && wrong === null; i++) {
          if ((union[i]?.from ?? 0) <= (union[i - 1]?.to ?? 0))
            wrong = `joined spans ${i - 1} and ${i} touch`;
        }
        for (let m = 0; m < 1440 && wrong === null; m++) {
          const inA = inside(m, a);
          if (inside(m, union) !== inA) wrong = `minute ${m}: join ${!inA}, spans ${inA}`;
          else if (inside(m, cut) !== (inA && !inside(m, b))) wrong = `minute ${m}: subtract`;
          else if (inside(m, rest) !== !inA) wrong = `minute ${m}: complement`;
        }
        expect(wrong).toBeNull();
      }),
      { numRuns: 300 },
    );
  }, 30_000);

  it("closes the weekly hours on a holiday, while an extra opening still opens (D3)", () => {
    const maya = resource("maya-chen");
    const [christmas] = weekDays("2026-12-25", NY, "2026-12-20", [
      { date: "2026-12-25", name: "Christmas Day" },
    ]);
    if (!christmas) throw new Error("day");
    const extra: AvailabilityException = {
      id: "10000000-0000-4000-8000-000000000001",
      resourceId: maya.id,
      kind: "extra",
      start: new Date(zonedTimeToEpochMs("2026-12-25", "12:00", NY)).toISOString(),
      end: new Date(zonedTimeToEpochMs("2026-12-25", "14:00", NY)).toISOString(),
      note: "Open house",
    };
    const day = agentDay(maya, christmas, [extra], NY);
    expect(day.hours).toEqual([]);
    expect(day.open).toEqual([{ from: H("12:00"), to: H("14:00") }]);
  });

  it("shades only the times when no agent is open and not on time off", () => {
    const maya = resource("maya-chen");
    const priya = resource("priya-raman");
    const [tuesday] = weekDays("2026-12-15", NY, "2026-12-15");
    if (!tuesday) throw new Error("day");
    const off: AvailabilityException = {
      id: "10000000-0000-4000-8000-000000000002",
      resourceId: maya.id,
      kind: "blackout",
      start: new Date(zonedTimeToEpochMs("2026-12-15", "09:00", NY)).toISOString(),
      end: new Date(zonedTimeToEpochMs("2026-12-15", "17:30", NY)).toISOString(),
      note: null,
    };
    const open = anyoneOpen([
      agentDay(maya, tuesday, [off], NY),
      agentDay(priya, tuesday, [off], NY),
    ]);
    expect(open).toEqual([
      { from: H("10:00"), to: H("13:00") },
      { from: H("14:00"), to: H("18:00") },
    ]);
  });

  it("lists a day's changes earliest first, whoever they belong to and whatever kind (1.11b)", () => {
    const maya = resource("maya-chen");
    const priya = resource("priya-raman");
    const [tuesday] = weekDays("2026-12-15", NY, "2026-12-15");
    if (!tuesday) throw new Error("day");
    const change = (
      id: number,
      resourceId: string,
      kind: "blackout" | "extra",
      from: string,
      to: string,
    ): AvailabilityException => ({
      id: `10000000-0000-4000-8000-00000000001${id}`,
      resourceId,
      kind,
      start: new Date(zonedTimeToEpochMs("2026-12-15", from, NY)).toISOString(),
      end: new Date(zonedTimeToEpochMs("2026-12-15", to, NY)).toISOString(),
      note: null,
    });
    // As the store may send them; the agents come in config's order, Maya before Priya.
    const sent = [
      change(1, maya.id, "extra", "18:00", "20:00"),
      change(2, priya.id, "blackout", "12:00", "13:30"),
      change(3, maya.id, "blackout", "12:00", "13:00"),
      change(4, priya.id, "extra", "07:00", "08:00"),
    ];
    const listed = dayExceptions([maya, priya].map((r) => agentDay(r, tuesday, sent, NY)));
    expect(listed.map((x) => [x.agent.key, x.exception.kind, x.span.from])).toEqual([
      ["priya-raman", "extra", H("07:00")],
      ["maya-chen", "blackout", H("12:00")],
      ["priya-raman", "blackout", H("12:00")],
      ["maya-chen", "extra", H("18:00")],
    ]);
  });

  it("crops the hours to an hour either side of the opening range, widened for outliers (U2)", () => {
    const agents = realEstate.booking.resources.map((r) => resource(r.key));
    expect(hoursRange(agents, [], spec.openMinutes)).toEqual({ from: H("08:00"), to: H("19:00") });
    expect(hoursRange(agents, [{ from: H("19:30"), to: H("20:15") }], spec.openMinutes)).toEqual({
      from: H("08:00"),
      to: H("21:00"),
    });
    expect(hoursRange([], [], [H("09:00"), H("18:00")])).toEqual({ from: 480, to: 1140 });
  });

  it("widens a held range for a showing outside it, in whole hours, and never narrows it (B9)", () => {
    const held = { from: H("08:00"), to: H("19:00") };
    expect(widenTo(held, [{ from: H("10:00"), to: H("10:30") }])).toBe(held);
    expect(widenTo(held, [])).toBe(held);
    expect(widenTo(held, [{ from: H("05:15"), to: H("05:45") }])).toEqual({
      from: H("05:00"),
      to: H("19:00"),
    });
    expect(widenTo(held, [{ from: H("18:45"), to: H("19:15") }])).toEqual({
      from: H("08:00"),
      to: H("20:00"),
    });
  });

  it("hides cancelled showings and pending cancels (D10, D5)", () => {
    const base = { status: "confirmed", resource: { id: "r1" } } as unknown as Booking;
    const rows = [
      { ...base, id: "a" },
      { ...base, id: "b", status: "cancelled" },
      { ...base, id: "c" },
      { ...base, id: "d", resource: { id: "r2" } },
    ] as Booking[];
    expect(visibleBookings(rows, null, (id) => id === "c").map((b) => b.id)).toEqual(["a", "d"]);
    expect(visibleBookings(rows, "r2", () => false).map((b) => b.id)).toEqual(["d"]);
  });
});

describe("lanes for overlapping showings and “+N” (§11, note 2)", () => {
  const block = fc
    .tuple(fc.integer({ min: 0, max: 800 }), fc.integer({ min: 24, max: 120 }))
    .map(([top, height]) => ({ top, height }));

  it("never overlaps two blocks in one lane, and accounts for every block (property)", () => {
    fc.assert(
      fc.property(
        fc.array(block, { maxLength: 12 }),
        fc.integer({ min: 1, max: 6 }),
        (raw, maxLanes) => {
          const blocks = raw.map((b, i) => ({ item: i, ...b }));
          const { placed, overflow } = packDay(blocks, maxLanes);
          const seen = [...placed.map((p) => p.item), ...overflow.flatMap((o) => o.hidden)];
          expect(seen.sort((a, b) => a - b)).toEqual(blocks.map((b) => b.item));
          for (const p of placed) {
            expect(p.columns).toBeLessThanOrEqual(maxLanes);
            expect(p.lane).toBeLessThan(p.columns);
            for (const q of placed) {
              if (p === q || p.lane !== q.lane) continue;
              const overlap = p.top < q.top + q.height && q.top < p.top + p.height;
              expect(overlap).toBe(false);
            }
          }
          for (const o of overflow) expect(o.hidden.length).toBeGreaterThan(0);
        },
      ),
      { numRuns: 300 },
    );
  });

  it("shows maxLanes − 1 lanes and a “+N” column, or one button when only one lane fits", () => {
    const three = [0, 1, 2].map((item) => ({ item, top: 100, height: 36 }));
    const two = packDay(three, 2);
    expect(two.placed.map((p) => [p.item, p.lane, p.columns])).toEqual([[0, 0, 2]]);
    expect(two.overflow).toEqual([{ top: 100, height: 36, lane: 1, columns: 2, hidden: [1, 2] }]);
    const one = packDay(three, 1);
    expect(one.placed).toEqual([]);
    expect(one.overflow[0]?.hidden).toEqual([0, 1, 2]);
    expect(one.overflow[0]?.columns).toBe(1);
    expect(packDay(three, 4).placed.map((p) => p.columns)).toEqual([3, 3, 3]);
  });

  it("grows short showings, and the “+N” beside them, down to the next one (1.11c, C3)", () => {
    const short = (item: string, top: number) => ({ item, top, height: 24 });
    const grow = { wanted: 36, floor: 400 };
    const heights = (blocks: ReturnType<typeof short>[], lanes: number) => {
      const { placed, overflow } = packDay(blocks, lanes, grow);
      return [placed.map((p) => p.height), overflow.map((o) => o.height)];
    };
    const three = [short("a", 100), short("b", 100), short("c", 100)];
    // Free below: 36 px, one button for the group and “+2” included.
    expect(heights(three, 1)).toEqual([[], [36]]);
    expect(heights(three, 2)).toEqual([[36], [36]]);
    expect(heights(three, 3)).toEqual([[36, 36, 36], []]);
    // The next one right after (24 px on), or 6 px later; the last one has the room.
    expect(heights([...three, short("d", 124)], 1)).toEqual([[36], [24]]);
    expect(heights([short("a", 100), short("b", 130)], 1)).toEqual([[30, 36], []]);
    // In a group, only its own lane counts; nothing passes the end of the grid.
    expect(heights([short("a", 100), short("b", 112), short("c", 124)], 2)).toEqual([
      [24, 36, 36],
      [],
    ]);
    expect(heights([short("a", 370)], 1)).toEqual([[30], []]);
  });

  it("growing changes no lane and hides no one, and nothing it draws overlaps (property)", () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            top: fc.integer({ min: 0, max: 90 }).map((n) => n * 6),
            height: fc.integer({ min: 24, max: 90 }),
          }),
          { minLength: 1, maxLength: 14 },
        ),
        fc.integer({ min: 1, max: 4 }),
        fc.integer({ min: 0, max: 60 }),
        (raw, lanes, below) => {
          const blocks = raw.map((b, item) => ({ item, ...b }));
          const floor = Math.max(...blocks.map((b) => b.top + b.height)) + below;
          const was = packDay(blocks, lanes);
          const now = packDay(blocks, lanes, { wanted: 36, floor });
          const still = <P extends { height: number }>(list: P[]) =>
            JSON.stringify(list.map((p) => ({ ...p, height: 0 })));
          const drawn = [...now.placed, ...now.overflow];
          const before = [...was.placed, ...was.overflow];
          const problems = [
            still(now.placed) !== still(was.placed) || still(now.overflow) !== still(was.overflow),
            drawn.some((p, i) => {
              const old = before[i]?.height ?? 0;
              return p.height < old || p.height > Math.max(old, 36) || p.top + p.height > floor;
            }),
            // Side by side is fine: only the same strip of the column at the same height isn't.
            drawn.some((p, i) =>
              drawn.some((q, j) => {
                if (i >= j || p.top >= q.top + q.height || q.top >= p.top + p.height) return false;
                return (
                  p.lane / p.columns < (q.lane + 1) / q.columns - 1e-9 &&
                  q.lane / q.columns < (p.lane + 1) / p.columns - 1e-9
                );
              }),
            ),
            // One that stayed short has something right under it.
            drawn.some((p) => {
              if (p.height >= 36) return false;
              const end = p.top + p.height;
              return end !== floor && !drawn.some((q) => q !== p && q.top === end);
            }),
          ];
          expect(problems).toEqual([false, false, false, false]);
        },
      ),
      { numRuns: 500 },
    );
  });
});

describe("words and times (D8; design-system §12)", () => {
  it("writes office times in the locale's clock", () => {
    expect(clockTime(spec, H("09:00"))).toBe("9:00 AM");
    expect(clockTime(spec, 1440)).toBe("12:00 AM");
    expect(clockHour(spec, H("17:00"))).toBe("5 PM");
    expect(clockRange(spec, H("14:00"), H("18:00"))).toMatch(/^2:00\s?–\s?6:00\sPM$/);
    const gb = { locale: "en-GB", hourCycle: "h23" as const };
    expect(clockTime(gb, H("17:30"))).toBe("17:30");
    expect(clockHour(gb, H("09:00"))).toBe("09");
  });

  it("takes a time apart, so AM and PM can give way (1.11c, C1)", () => {
    const at = zonedTimeToEpochMs("2026-12-30", "10:30", NY);
    const parts = (locale: string, hourCycle: "h12" | "h23") =>
      officeTimeParts({ locale, hourCycle }, NY, at);
    expect(parts("en-US", "h12")).toEqual({
      clock: "10:30",
      period: "AM",
      otherPeriod: "PM",
      periodFirst: false,
    });
    expect(parts("es-MX", "h12")).toMatchObject({ clock: "10:30", periodFirst: false });
    // Korean and Traditional Chinese write it first; a 24-hour clock has none.
    expect(parts("ko-KR", "h12")).toEqual({
      clock: "10:30",
      period: "오전",
      otherPeriod: "오후",
      periodFirst: true,
    });
    expect(parts("zh-TW", "h12")).toMatchObject({ clock: "10:30", periodFirst: true });
    expect(parts("en-GB", "h23")).toEqual({
      clock: "10:30",
      period: null,
      otherPeriod: null,
      periodFirst: false,
    });
    expect(parts("fr-CA", "h23")).toMatchObject({ period: null });
    expect(parts("fr-CA", "h23").clock).toMatch(/^10\sh\s30$/);
  });

  it("names days, weeks and the office's zone", () => {
    expect(dayHeading("en-US", "2026-12-15")).toBe("Tuesday, December 15");
    expect(weekLabel("en-US", "2026-12-20")).toMatch(/^Dec 20\s?–\s?26, 2026$/);
    expect(weekLabel("en-US", "2026-12-27")).toMatch(/^Dec 27, 2026\s?–\s?Jan 2, 2027$/);
    expect(zoneLine("en-US", NY, Date.UTC(2026, 11, 10))).toBe(
      "Times in Eastern Time (ET), the office's time zone.",
    );
  });

  it("adds the viewer's own time only when their zone differs at that moment", () => {
    const at = zonedTimeToEpochMs("2026-12-11", "10:00", NY);
    expect(viewerLine(spec, NY, NY, at)).toBeNull();
    expect(viewerLine(spec, NY, "America/Detroit", at)).toBeNull();
    expect(viewerLine(spec, NY, "Asia/Karachi", at)).toBe(
      "Fri, Dec 11 · 8:00 PM your time (Pakistan Standard Time)",
    );
  });

  it("sums up an agent's week from the locale's first day", () => {
    expect(hoursSummary(spec, 7, realEstate.booking.weeklyHours)).toMatch(
      /^Sun closed · Mon–Fri 9:00\s?AM\s?–\s?5:30\s?PM · Sat 10:00\s?AM\s?–\s?2:00\s?PM$/,
    );
    const priya = resource("priya-raman").weeklyHours;
    expect(hoursSummary(spec, 7, priya)).toMatch(
      /^Sun–Mon closed · Tue–Fri 10:00\sAM\s–\s1:00\sPM, 2:00\s–\s6:00\sPM · Sat/,
    );
    expect(hoursSummary({ locale: "en-GB", hourCycle: "h23" }, 1, priya)).toMatch(
      /^Mon closed · Tue–Fri/,
    );
  });
});

describe("the delayed cancel's failure toast (D5)", () => {
  function fakeToasts() {
    const open = new Map<
      string,
      { title: string; onRemove?: () => void; action?: { children: string; onClick: () => void } }
    >();
    let n = 0;
    const toasts: DeleteToasts = {
      add: (o) => {
        const id = `t${++n}`;
        open.set(id, { title: o.title, onRemove: o.onRemove, action: o.actionProps });
        return id;
      },
      close: (id) => {
        const t = id ? open.get(id) : undefined;
        if (!id || !t) return;
        open.delete(id);
        t.onRemove?.();
      },
    };
    return { toasts, open };
  }

  it("a changed showing comes back with “Open showing”, not Retry", async () => {
    const deletes = new DelayedDeletes();
    const { toasts, open } = fakeToasts();
    let opened = 0;
    deletes.start(
      {
        id: "s1",
        deleted: "Cancelled the showing for Nadia Brooks",
        failed: "Couldn't cancel the showing for Nadia Brooks",
        failedDescription: "It's back on the calendar. Try again in a moment.",
        send: async () => {
          throw Object.assign(new Error("stale"), { code: "STALE_VERSION" });
        },
        settle: async () => undefined,
        failure: (error) =>
          (error as { code?: string }).code === "STALE_VERSION"
            ? {
                title: "This showing changed since you opened it",
                description: "It's back on the calendar.",
                action: { label: "Open showing", run: () => (opened += 1) },
              }
            : undefined,
      },
      toasts,
    );
    await deletes.flush("s1");
    expect(deletes.isHidden("s1")).toBe(false);
    const toast = [...open.values()].find((t) => t.title.startsWith("This showing changed"));
    expect(toast?.action?.children).toBe("Open showing");
    toast?.action?.onClick();
    expect(opened).toBe(1);
    expect([...open.values()].some((t) => t.action?.children === "Retry")).toBe(false);
  });

  it("says every time a row is hidden: the delete, and each Retry (1.11b, B9)", async () => {
    const deletes = new DelayedDeletes();
    const { toasts, open } = fakeToasts();
    let starts = 0;
    deletes.start(
      {
        id: "s3",
        deleted: "Deleted time off for Priya Raman",
        failed: "Couldn't delete time off for Priya Raman",
        send: async () => {
          throw new Error("offline");
        },
        settle: async () => undefined,
        onStart: () => {
          starts += 1;
          expect(deletes.isHidden("s3")).toBe(true);
        },
      },
      toasts,
    );
    expect(starts).toBe(1);
    await deletes.flush("s3");
    expect(starts).toBe(1);
    [...open.values()].find((t) => t.action?.children === "Retry")?.action?.onClick();
    expect(starts).toBe(2);
  });

  it("a delete sends a waiting cancel first: one pending write, so Undo means the latest", async () => {
    const deletes = new DelayedDeletes();
    const { toasts, open } = fakeToasts();
    const sent: string[] = [];
    const request = (id: string, deleted: string) => ({
      id,
      deleted,
      failed: "",
      send: async () => sent.push(id),
      settle: async () => undefined,
    });
    deletes.start(request("showing", "Cancelled the showing for Nadia Brooks"), toasts);
    deletes.start(request("exception", "Deleted time off for Priya Raman"), toasts);
    await Promise.resolve();
    expect(sent).toEqual(["showing"]);
    expect([...open.values()].map((t) => t.title)).toEqual(["Deleted time off for Priya Raman"]);
    deletes.undo("exception");
    expect(sent).toEqual(["showing"]);
    expect(deletes.isHidden("exception")).toBe(false);
  });

  it("any other failure keeps the default toast, with its own description and Retry", async () => {
    const deletes = new DelayedDeletes();
    const { toasts, open } = fakeToasts();
    deletes.start(
      {
        id: "s2",
        deleted: "Cancelled",
        failed: "Couldn't cancel the showing for Nadia Brooks",
        send: async () => {
          throw new Error("offline");
        },
        settle: async () => undefined,
        failure: () => undefined,
      },
      toasts,
    );
    await deletes.flush("s2");
    const toast = [...open.values()].find((t) => t.title.startsWith("Couldn't cancel"));
    expect(toast?.action?.children).toBe("Retry");
  });
});

describe("booking events reach the calendar (D4; ADR-0011 'Revision 1.11')", () => {
  it("refreshes ['calendar'] on every booking event", () => {
    for (const type of ["booking.created", "booking.updated", "booking.cancelled"] as const) {
      const plan = invalidationFor({ type, id: "10000000-0000-4000-8000-000000000003" });
      expect(plan.all).toBe(false);
      if (!plan.all) expect(plan.keys).toContainEqual(REALTIME_KEYS.calendar);
    }
    const lead = invalidationFor({
      type: "lead.upserted",
      id: "10000000-0000-4000-8000-000000000003",
    });
    if (!lead.all) expect(lead.keys).not.toContainEqual(REALTIME_KEYS.calendar);
  });

  it("refreshes the calendar and the free times when hours or exceptions change (1.11b)", () => {
    const plan = invalidationFor({
      type: "availability.changed",
      id: "10000000-0000-4000-8000-000000000004",
    });
    expect(plan).toEqual({
      all: false,
      keys: [REALTIME_KEYS.calendar, REALTIME_KEYS.availability],
    });
  });
});

describe("an offer that expired (1.11b, B7)", () => {
  it("is worded for both of its causes, in the sheet and the state pages; the strip keeps its reason", () => {
    const sources = import.meta.glob(
      [
        "./*.ts",
        "./*.tsx",
        "!./*.test.ts",
        "../preview/calendar/*.ts",
        "../preview/calendar/*.tsx",
      ],
      { query: "?raw", import: "default", eager: true },
    ) as Record<string, string>;
    const using = (words: string) =>
      Object.keys(sources).filter((file) => sources[file]?.includes(words));
    expect(using("The times shown were out of date. These are the times free now.")).toEqual([
      "./booking-sheet.tsx",
    ]);
    expect(using("too soon to book now")).toEqual([]);
    expect(using('"Too soon"')).toEqual(["./booking-sheet.tsx"]);
  });
});

describe("the settled width (1.11b, B3)", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("is the one at the end of everything that moves, a panel's margin included (1.11c)", () => {
    class Transition {
      playState = "running";
      currentTime = 100;
      effect = { getComputedTiming: () => ({ endTime: 465 }) };
      constructor(
        readonly transitionProperty: string,
        readonly size: number,
      ) {}
      /** How much of its size it takes from the page by now. */
      get taken() {
        return (this.size * this.currentTime) / 465;
      }
    }
    const width = new Transition("width", 384);
    const margin = new Transition("margin-left", 12);
    const fade = new Transition("opacity", 0);
    vi.stubGlobal("CSSTransition", Transition);
    vi.stubGlobal("document", { getAnimations: () => [width, margin, fade] });
    const read: number[] = [];
    const page = {
      getBoundingClientRect: () => {
        read.push(fade.currentTime);
        return { width: 1000 - width.taken - margin.taken };
      },
    } as unknown as HTMLElement;
    expect(settledWidthOf(page)).toBeCloseTo(1000 - 384 - 12, 1);
    // The clocks are back before anything paints, and what changes no size was left alone.
    expect([width.currentTime, margin.currentTime, fade.currentTime]).toEqual([100, 100, 100]);
    expect(read).toEqual([100]);
  });
});

describe("the state registry (§24)", () => {
  it("has 80 states with unique kebab-case IDs, each loading its week through the mock routes", async () => {
    const { CALENDAR_STATES, previewCalendarApi, previewStore } = await import(
      "../preview/calendar/states"
    );
    const { addDays, localDateOf, weekStartOf } = await import("@orvix-ai-crm/core");
    expect(CALENDAR_STATES).toHaveLength(80);
    const ids = CALENDAR_STATES.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const state of CALENDAR_STATES) {
      expect(state.id, state.id).toMatch(/^[a-z]+(?:-[a-z]+)*$/);
      const view = state.build();
      if (view.api?.week) continue;
      const api = previewCalendarApi(previewStore(view), view);
      const start = weekStartOf(view.search.week ?? localDateOf(view.now, NY), spec.firstDay);
      const week = await api.week(start, addDays(start, 6));
      expect(week.timeZone, state.id).toBe(NY);
      if (view.search.booking && !view.api?.booking && state.id !== "booking-not-found") {
        const booking = await api.booking(view.search.booking);
        expect(booking.id, state.id).toBe(view.search.booking);
      }
      // An exception's sheet finds it in the week its page shows (B1).
      const wanted = view.search.exception;
      if (wanted !== undefined && wanted !== "new" && state.id !== "exception-not-found") {
        expect(
          week.exceptions.map((e) => e.id),
          state.id,
        ).toContain(wanted);
      }
      if (view.search.hours !== undefined) {
        expect(
          week.resources.map((r) => r.key),
          state.id,
        ).toContain(view.search.hours);
      }
    }
  }, 30_000);

  it("the states with showings at once really have them (1.11c)", async () => {
    const { calendarState, previewCalendarApi, previewStore } = await import(
      "../preview/calendar/states"
    );
    const friday = async (id: string) => {
      const view = calendarState(id)?.build();
      if (!view) return id;
      const { bookings } = await previewCalendarApi(previewStore(view), view).week(
        "2026-12-06",
        "2026-12-12",
      );
      return bookings
        .filter((b) => b.start.startsWith("2026-12-11"))
        .map((b) => officeTime(spec, NY, Date.parse(b.start)))
        .sort();
    };
    const [one, twenty, three, late] = ["1:00 PM", "1:20 PM", "3:00 PM", "3:20 PM"];
    expect(await friday("week-overlap")).toEqual(["10:00 AM", "10:00 AM", "10:15 AM"]);
    expect(await friday("week-overlap-list")).toEqual(await friday("week-overlap"));
    expect(await friday("week-overlap-two")).toEqual(["10:00 AM", "10:00 AM"]);
    expect(await friday("week-overlap-short")).toEqual(
      ["10:00 AM", one, one, one, three, three, three, late, late, late].sort(),
    );
    expect(await friday("week-back-to-back")).toEqual(["10:00 AM", one, twenty, "1:40 PM"].sort());
  });

  it("prepares one seed per instant: that was 97% of the test above (1.11c, C9)", async () => {
    const { CALENDAR_STATES, previewStore } = await import("../preview/calendar/states");
    const seeds = new Map<number, Set<object>>();
    for (const state of CALENDAR_STATES) {
      const view = state.build();
      seeds.set(view.now, (seeds.get(view.now) ?? new Set()).add(previewStore(view).seed));
    }
    expect([...seeds.values()].map((s) => s.size)).toEqual([...seeds].map(() => 1));
  });
});
