import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { percentileDisc } from "./index";

/** PostgreSQL's own words: "the first value within the ordered set … whose position in the
 * ordering equals or exceeds the specified fraction". Written out, not as the code does it. */
function byDefinition(values: readonly number[], fraction: number): number | undefined {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.find((_, i) => (i + 1) / sorted.length >= fraction);
}

describe("percentileDisc (ADR-0022: the nearest rank, as percentile_disc)", () => {
  it("gives PostgreSQL's answers", () => {
    expect(percentileDisc([10, 20, 30, 40], 0.5)).toBe(20);
    expect(percentileDisc([10, 20, 30], 0.5)).toBe(20);
    expect(percentileDisc([40, 10, 30, 20], 1)).toBe(40);
    const twenty = Array.from({ length: 20 }, (_, i) => i + 1);
    // The 19th of 20: one reply in 20 took longer. With 19 it would already be the slowest.
    expect(percentileDisc(twenty, 0.95)).toBe(19);
    expect(percentileDisc(twenty.slice(0, 19), 0.95)).toBe(19);
  });

  it("matches the definition for any values, and never invents one between two", () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 0, max: 60_000 }), { minLength: 1, maxLength: 400 }),
        fc.constantFrom(0.05, 0.5, 0.9, 0.95, 0.99, 1),
        (values, fraction) => {
          const got = percentileDisc(values, fraction);
          expect(got).toBe(byDefinition(values, fraction));
          expect(values).toContain(got);
        },
      ),
    );
  });

  it("says nothing with too few values, and leaves the list as it was", () => {
    expect(percentileDisc([], 0.5)).toBeNull();
    expect(percentileDisc([1, 2, 3, 4], 0.5, 5)).toBeNull();
    expect(percentileDisc([1, 2, 3, 4, 5], 0.5, 5)).toBe(3);
    const values = [3, 1, 2];
    percentileDisc(values, 0.5);
    expect(values).toEqual([3, 1, 2]);
  });

  it("refuses a fraction outside 0 to 1", () => {
    for (const fraction of [0, -0.1, 1.1, 95, Number.NaN]) {
      expect(() => percentileDisc([1], fraction)).toThrow(/fraction/);
    }
  });
});
