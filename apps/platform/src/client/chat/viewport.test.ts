import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { keyboardInset } from "./viewport";

/** The iOS keyboard fallback's arithmetic (ADR-0018 U4); the hook runs in the gate checker. */
describe("keyboardInset", () => {
  it("is 0 when the layout viewport resizes with the keyboard (Android, desktop)", () => {
    expect(keyboardInset({ innerHeight: 520, height: 520, offsetTop: 0 })).toBe(0);
  });

  it("is the covered height when the keyboard overlays (iOS), panned or not", () => {
    expect(keyboardInset({ innerHeight: 844, height: 508, offsetTop: 0 })).toBe(336);
    expect(keyboardInset({ innerHeight: 844, height: 508, offsetTop: 120 })).toBe(216);
  });

  it("is never negative and never more than the layout height", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 200, max: 2000 }),
        fc.double({ min: 0, max: 2000, noNaN: true }),
        fc.double({ min: 0, max: 2000, noNaN: true }),
        (innerHeight, height, offsetTop) => {
          const inset = keyboardInset({ innerHeight, height, offsetTop });
          expect(inset).toBeGreaterThanOrEqual(0);
          expect(inset).toBeLessThanOrEqual(innerHeight);
        },
      ),
    );
  });
});
