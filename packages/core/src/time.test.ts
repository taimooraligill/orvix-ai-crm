import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  addDays,
  dayBoundsMs,
  dayLengthMinutes,
  formatTimeRangeLabel,
  localDateOf,
  localTimeOf,
  minutesOfDay,
  timeOfMinutes,
  wallMinutesOf,
  wallTimeOf,
  weekdayOf,
  weekStartOf,
  zonedTimeToEpochMs,
  zoneOffsetMs,
} from "./time";

const NY = "America/New_York";
const iso = (ms: number) => new Date(ms).toISOString();

/** Zones with unusual rules: 30-minute DST (Lord Howe), +12:45 (Chatham), southern DST, none. */
const ZONES = [
  NY,
  "Europe/London",
  "Europe/Berlin",
  "Asia/Kolkata",
  "Australia/Lord_Howe",
  "Pacific/Chatham",
  "America/St_Johns",
  "America/Sao_Paulo",
  "UTC",
] as const;

const instants = fc
  .integer({ min: Date.UTC(2000, 0, 1) / 60_000, max: Date.UTC(2040, 0, 1) / 60_000 })
  .map((minutes) => minutes * 60_000);

describe("zonedTimeToEpochMs", () => {
  it("converts ordinary New York times (EST and EDT)", () => {
    expect(iso(zonedTimeToEpochMs("2026-12-08", "14:00", NY))).toBe("2026-12-08T19:00:00.000Z");
    expect(iso(zonedTimeToEpochMs("2027-06-15", "09:30", NY))).toBe("2027-06-15T13:30:00.000Z");
  });

  it("moves a time skipped by spring-forward later by the gap (2027-03-14)", () => {
    expect(iso(zonedTimeToEpochMs("2027-03-14", "02:30", NY))).toBe("2027-03-14T07:30:00.000Z");
    expect(localTimeOf(zonedTimeToEpochMs("2027-03-14", "02:30", NY), NY)).toBe("03:30");
  });

  it("takes the earlier instant for a time repeated by fall-back (2026-11-01)", () => {
    expect(iso(zonedTimeToEpochMs("2026-11-01", "01:30", NY))).toBe("2026-11-01T05:30:00.000Z");
  });

  it("round-trips every instant's wall time (the earlier one during an overlap)", () => {
    fc.assert(
      fc.property(instants, fc.constantFrom(...ZONES), (ms, zone) => {
        const back = zonedTimeToEpochMs(localDateOf(ms, zone), localTimeOf(ms, zone), zone);
        if (back !== ms) {
          // Only an overlap may map elsewhere: the same wall time, earlier.
          expect(back).toBeLessThan(ms);
          expect(wallTimeOf(back, zone)).toEqual(wallTimeOf(ms, zone));
        }
      }),
      { numRuns: 2000 },
    );
  });

  it("keeps the wall time, or moves it forward by less than the gap", () => {
    const dates = fc
      .date({ min: new Date("2000-01-01T00:00:00Z"), max: new Date("2039-12-31T00:00:00Z") })
      .filter((d) => !Number.isNaN(d.getTime()))
      .map((d) => d.toISOString().slice(0, 10));
    const times = fc.integer({ min: 0, max: 1439 }).map(timeOfMinutes);
    fc.assert(
      fc.property(dates, times, fc.constantFrom(...ZONES), (date, time, zone) => {
        const ms = zonedTimeToEpochMs(date, time, zone);
        const wall = wallTimeOf(ms, zone);
        const shown = Date.UTC(wall.year, wall.month - 1, wall.day, wall.hour, wall.minute);
        const asked = Date.parse(`${date}T${time}:00Z`);
        const shift = shown - asked;
        expect(shift).toBeGreaterThanOrEqual(0);
        // A shift only happens inside a gap, and is at most the gap (≤ 1 h in these zones).
        if (shift > 0) {
          expect(shift).toBeLessThanOrEqual(3_600_000);
          expect(zoneOffsetMs(ms - 86_400_000, zone)).not.toBe(zoneOffsetMs(ms, zone));
        }
      }),
      { numRuns: 2000 },
    );
  });

  it("rejects malformed and impossible input", () => {
    expect(() => zonedTimeToEpochMs("2026-02-30", "10:00", NY)).toThrow(/real calendar date/);
    expect(() => zonedTimeToEpochMs("2026-1-01", "10:00", NY)).toThrow(/YYYY-MM-DD/);
    expect(() => zonedTimeToEpochMs("2026-01-01", "24:00", NY)).toThrow(/HH:MM/);
    expect(() => zonedTimeToEpochMs("2026-01-01", "10:00", "Mars/Base")).toThrow();
  });
});

describe("calendar helpers", () => {
  it("adds days across months, leap days and years", () => {
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2027-03-01", -1)).toBe("2027-02-28");
  });

  it("names ISO weekdays", () => {
    expect(weekdayOf("2026-12-08")).toBe("tue");
    expect(weekdayOf("2026-12-13")).toBe("sun");
    expect(weekdayOf("2027-03-14")).toBe("sun");
  });

  it("converts minutes and HH:MM both ways", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 1439 }), (m) => {
        expect(minutesOfDay(timeOfMinutes(m))).toBe(m);
      }),
    );
    expect(() => timeOfMinutes(1440)).toThrow();
  });

  it("reads the local date near midnight in the zone, not in UTC", () => {
    // 2026-12-09T03:00Z is still Dec 8 in New York.
    expect(localDateOf(Date.UTC(2026, 11, 9, 3), NY)).toBe("2026-12-08");
  });
});

describe("formatTimeRangeLabel", () => {
  it("formats a New York slot with the zone abbreviation", () => {
    const start = zonedTimeToEpochMs("2026-12-08", "14:00", NY);
    const label = formatTimeRangeLabel(start, start + 30 * 60_000, NY, "en-US");
    expect(label.replace(/\s/g, " ")).toBe("Tue, Dec 8 · 2:00 – 2:30 PM EST");
    expect(label.length).toBeLessThanOrEqual(80);
  });
});

describe("calendar day helpers (1.11)", () => {
  const days = fc
    .integer({ min: Date.UTC(2000, 0, 1) / 86_400_000, max: Date.UTC(2040, 0, 1) / 86_400_000 })
    .map((d) => new Date(d * 86_400_000).toISOString().slice(0, 10));

  it("gives New York 23- and 25-hour days at the clock changes", () => {
    expect(dayLengthMinutes("2027-03-14", NY)).toBe(23 * 60);
    expect(dayLengthMinutes("2027-11-07", NY)).toBe(25 * 60);
    expect(dayLengthMinutes("2027-03-15", NY)).toBe(24 * 60);
    expect(dayLengthMinutes("2027-03-14", "Australia/Lord_Howe")).toBe(24 * 60);
    expect(dayLengthMinutes("2027-04-04", "Australia/Lord_Howe")).toBe(24 * 60 + 30);
    const [start, end] = dayBoundsMs("2027-03-14", NY);
    expect(iso(start)).toBe("2027-03-14T05:00:00.000Z");
    expect(iso(end)).toBe("2027-03-15T04:00:00.000Z");
  });

  it("days tile time: each ends where the next starts, and contains its own instants", () => {
    fc.assert(
      fc.property(days, fc.constantFrom(...ZONES), (date, zone) => {
        const [start, end] = dayBoundsMs(date, zone);
        expect(end).toBe(dayBoundsMs(addDays(date, 1), zone)[0]);
        expect(end).toBeGreaterThan(start);
        expect(localDateOf(start, zone)).toBe(date);
        expect(localDateOf(end - 1, zone)).toBe(date);
        const length = dayLengthMinutes(date, zone);
        expect(length).toBeGreaterThanOrEqual(22 * 60);
        expect(length).toBeLessThanOrEqual(26 * 60);
      }),
      { numRuns: 400 },
    );
  });

  it("places instants by the wall clock, the same on either side of a clock change", () => {
    // 9 AM the day before, the day of and the day after spring forward: all at 540 minutes.
    for (const date of ["2027-03-13", "2027-03-14", "2027-03-15", "2027-11-07"]) {
      expect(wallMinutesOf(zonedTimeToEpochMs(date, "09:00", NY), NY)).toBe(540);
    }
    // The repeated hour on fall-back day: both 1:30s sit at 90 minutes.
    const first = zonedTimeToEpochMs("2027-11-07", "01:30", NY);
    expect(wallMinutesOf(first, NY)).toBe(90);
    expect(wallMinutesOf(first + 3_600_000, NY)).toBe(90);
    fc.assert(
      fc.property(instants, fc.constantFrom(...ZONES), (ms, zone) => {
        const minutes = wallMinutesOf(ms, zone);
        expect(minutes).toBeGreaterThanOrEqual(0);
        expect(minutes).toBeLessThan(1440);
        expect(Math.floor(minutes)).toBe(minutesOfDay(localTimeOf(ms, zone)));
      }),
      { numRuns: 400 },
    );
  });

  it("finds the first day of a week for every ISO first day", () => {
    // Thu 10 Dec 2026: Sunday-first (en-US) → Sun 6 Dec; Monday-first → Mon 7 Dec; Saturday → 5 Dec.
    expect(weekStartOf("2026-12-10", 7)).toBe("2026-12-06");
    expect(weekStartOf("2026-12-10", 1)).toBe("2026-12-07");
    expect(weekStartOf("2026-12-10", 6)).toBe("2026-12-05");
    expect(weekStartOf("2026-12-06", 7)).toBe("2026-12-06");
    expect(() => weekStartOf("2026-12-10", 0)).toThrow();
    fc.assert(
      fc.property(days, fc.integer({ min: 1, max: 7 }), (date, firstDay) => {
        const start = weekStartOf(date, firstDay);
        const iso = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"].indexOf(weekdayOf(start)) + 1;
        expect(iso).toBe(firstDay);
        const back = Date.parse(`${date}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`);
        expect(back / 86_400_000).toBeGreaterThanOrEqual(0);
        expect(back / 86_400_000).toBeLessThan(7);
      }),
      { numRuns: 300 },
    );
  });
});
