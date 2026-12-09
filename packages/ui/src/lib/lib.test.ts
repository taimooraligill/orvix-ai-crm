import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { cn, THEME_COLORS } from "./cn";
import { initials, monogramTone } from "./monogram";

describe("cn()", () => {
  it("keeps a text size and a text colour together", () => {
    expect(cn("text-small text-foreground")).toBe("text-small text-foreground");
    expect(cn("text-ui", "text-muted-foreground")).toBe("text-ui text-muted-foreground");
  });

  it("lets the later utility of the same kind win", () => {
    expect(cn("bg-surface", "bg-primary")).toBe("bg-primary");
    expect(cn("text-small", "text-caption")).toBe("text-caption");
    expect(cn("rounded-control", "rounded-capsule")).toBe("rounded-capsule");
    expect(cn("shadow-card", "shadow-float")).toBe("shadow-float");
    expect(cn("ps-2 pe-3", "ps-4")).toBe("pe-3 ps-4");
    expect(cn("bg-primary-3", "bg-neutral-12")).toBe("bg-neutral-12");
  });

  it("knows every semantic colour and all three 12-step scales", () => {
    expect(THEME_COLORS).toHaveLength(33 + 3 * 13);
    expect(THEME_COLORS).toEqual(
      expect.arrayContaining(["danger-text", "primary-12", "neutral-contrast"]),
    );
  });
});

describe("monogram initials", () => {
  it.each([
    ["Maya Chen", "MC"],
    ["Daniel Ortiz", "DO"],
    ["Priya", "P"],
    ["  maya   van der chen ", "MC"],
    ["Élodie Ågren", "ÉÅ"],
    ["(Demo) Maya Chen", "DC"],
    ["", ""],
    ["— —", ""],
    ["王小明", "王"],
    ["ʻIolani Kealoha", "IK"],
    // Letters that expand when upper-cased keep one grapheme (a fast-check counterexample, 1.9a).
    ["ﬀ 0", "F0"],
    ["ßen Koch", "SK"],
  ])("%j → %j", (name, expected) => {
    expect(initials(name)).toBe(expected);
  });

  it("keeps combining marks with their letter (graphemes, not code units)", () => {
    expect(initials("émilie Noël")).toBe("ÉN");
  });

  it("uses the locale's upper case (Turkish dotted İ)", () => {
    expect(initials("ilker", "tr")).toBe("İ");
  });

  it("returns at most two graphemes, deterministically, for any name", () => {
    const seg = new Intl.Segmenter(undefined, { granularity: "grapheme" });
    fc.assert(
      fc.property(fc.string({ unit: "grapheme", maxLength: 40 }), (name) => {
        const a = initials(name);
        expect(a).toBe(initials(name));
        expect([...seg.segment(a)].length).toBeLessThanOrEqual(2);
      }),
      { numRuns: 300 },
    );
  });
});

describe("monogram tone", () => {
  it("is stable, case- and padding-insensitive, and spreads names across the three scales", () => {
    expect(monogramTone("Maya Chen")).toBe(monogramTone("  maya chen "));
    const names = Array.from({ length: 300 }, (_, i) => `Person ${i}`);
    const counts = { primary: 0, secondary: 0, neutral: 0 };
    for (const n of names) counts[monogramTone(n)]++;
    for (const c of Object.values(counts)) expect(c).toBeGreaterThan(60);
  });
});
