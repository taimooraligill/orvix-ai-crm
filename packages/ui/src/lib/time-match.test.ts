import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { matchTimes, type TimeOption } from "./time-match";

/**
 * The time picker's typing (ADR-0021 B8): hour, minutes and AM or PM in any of the ways people type
 * them, on 12- and 24-hour clocks and with a locale's own digits, only ever offering listed times.
 */

/** Every `step` minutes, listed from `from` round to the time before it, as a locale writes them. */
function times(locale: string, step = 15, from = 7 * 60): TimeOption[] {
  const format = new Intl.DateTimeFormat(locale, {
    timeZone: "UTC",
    hour: "numeric",
    minute: "2-digit",
  });
  return Array.from({ length: 1440 / step }, (_, i) => {
    const m = (from + i * step) % 1440;
    const pad = (n: number) => String(n).padStart(2, "0");
    return {
      value: `${pad(Math.floor(m / 60))}:${pad(m % 60)}`,
      label: format.format(Date.UTC(2000, 0, 1, 0, m)),
    };
  });
}
const us = times("en-US");
const gb = times("en-GB");
const values = (options: readonly TimeOption[]) => options.map((o) => o.value);

describe("typing a time", () => {
  it("narrows by hour, then minutes, then AM or PM, however they're written", () => {
    expect(values(matchTimes(us, "2"))).toEqual([
      ...["14:00", "14:15", "14:30", "14:45"],
      ...["02:00", "02:15", "02:30", "02:45"],
    ]);
    for (const typed of ["2:30 pm", "2:30p", "230p", "2.30 PM", "2:30 P.M.", "14:30", "1430"]) {
      expect(values(matchTimes(us, typed)), typed).toEqual(["14:30"]);
    }
    expect(values(matchTimes(us, "2:3"))).toEqual(["14:30", "02:30"]);
    expect(values(matchTimes(us, "12a"))).toEqual(["00:00", "00:15", "00:30", "00:45"]);
    expect(values(matchTimes(us, "14"))).toEqual(["14:00", "14:15", "14:30", "14:45"]);
    expect(values(matchTimes(us, "02:15"))).toEqual(["02:15"]);
  });

  it("lists the day from its opening hours, so the first match is the likely one", () => {
    expect(matchTimes(us, "9")[0]?.value).toBe("09:00");
    expect(matchTimes(us, "12")[0]?.value).toBe("12:00");
    expect(matchTimes(us, "5")[0]?.value).toBe("17:00");
  });

  it("keeps matching on the way to a time typed without a colon", () => {
    expect(values(matchTimes(us, "123"))).toEqual(["12:30", "00:30"]);
    expect(values(matchTimes(us, "1230"))).toEqual(["12:30", "00:30"]);
    expect(values(matchTimes(us, "930"))).toEqual(["09:30", "21:30"]);
  });

  it("offers nothing off the step grid, and everything for an empty query", () => {
    expect(matchTimes(us, "9:10")).toEqual([]);
    expect(matchTimes(us, "25")).toEqual([]);
    expect(matchTimes(us, "noon")).toEqual([]);
    expect(matchTimes(us, " ")).toEqual(us);
  });

  it("reads a 24-hour clock and a locale's own digits", () => {
    expect(values(matchTimes(gb, "9"))).toEqual(["09:00", "09:15", "09:30", "09:45"]);
    expect(values(matchTimes(gb, "17.3"))).toEqual(["17:30"]);
    expect(values(matchTimes(gb, "14h30"))).toEqual(["14:30"]);
    expect(matchTimes(gb, "2p")).toEqual([]);
    const arabic = times("ar-EG");
    const half = arabic.find((o) => o.value === "14:30") as TimeOption;
    expect(half.label).toMatch(/٢/);
    expect(matchTimes(arabic, half.label)[0]).toBe(half);
    expect(values(matchTimes(arabic, "2:30"))).toEqual(["14:30", "02:30"]);
  });

  it("finds every time by its own label, first, on any step and clock (property)", () => {
    const step = fc.constantFrom(5, 10, 15, 20, 30, 60);
    const locale = fc.constantFrom("en-US", "en-GB", "de-DE", "fr-FR", "es-MX", "da-DK", "ar-EG");
    fc.assert(
      fc.property(step, locale, fc.nat(1439), fc.nat(287), (every, tag, from, pick) => {
        const options = times(tag, every, from - (from % every));
        const option = options[pick % options.length] as TimeOption;
        expect(matchTimes(options, option.label)[0]).toBe(option);
      }),
      { numRuns: 300 },
    );
  });

  it("only ever returns listed times, in their order, whatever is typed (property)", () => {
    const typed = fc.oneof(
      fc.string({ maxLength: 8 }),
      fc.stringMatching(/^[0-9:. apmh]{0,8}$/),
      fc.string({ unit: "binary", maxLength: 6 }),
    );
    fc.assert(
      fc.property(typed, (query) => {
        const at = matchTimes(us, query).map((o) => us.indexOf(o));
        expect(at.every((i, n) => i >= 0 && (n === 0 || i > (at[n - 1] as number)))).toBe(true);
      }),
      { numRuns: 500 },
    );
  });
});
