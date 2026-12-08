import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  addDays,
  formatTimeRangeLabel,
  localDateOf,
  localTimeOf,
  minutesOfDay,
  timeOfMinutes,
  wallTimeOf,
  weekdayOf,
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
