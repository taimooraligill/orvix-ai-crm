import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { copyText } from "./primitives";
import { dayHoursProblems } from "./schema";
import {
  copyTextProblems,
  copyVoiceWarnings,
  countGraphemes,
  countWords,
  isCanonicalLocale,
  localeDirection,
  pluralCategories,
} from "./text";

describe("locale helpers", () => {
  it("accepts only canonical tags with a 2–3 letter language", () => {
    for (const tag of ["en-US", "en-GB", "ur-PK", "ar", "zh-Hant-TW", "fil"]) {
      expect(isCanonicalLocale(tag), tag).toBe(true);
    }
    for (const tag of ["en-us", "en_US", "EN", "english", "", "x"]) {
      expect(isCanonicalLocale(tag), tag).toBe(false);
    }
  });

  it("derives direction from the script", () => {
    expect(localeDirection("en-US")).toBe("ltr");
    expect(localeDirection("ur-PK")).toBe("rtl");
    expect(localeDirection("ar")).toBe("rtl");
    expect(localeDirection("he")).toBe("rtl");
    expect(localeDirection("fa-IR")).toBe("rtl");
    expect(localeDirection("ja")).toBe("ltr");
  });

  it("lists the plural forms a locale needs", () => {
    expect([...pluralCategories("en-US")].sort()).toEqual(["one", "other"]);
    expect(pluralCategories("ar")).toHaveLength(6);
    expect(pluralCategories("ja")).toEqual(["other"]);
  });
});

describe("counting", () => {
  it("counts words with the segmenter (hyphenated words count twice)", () => {
    expect(countWords("Book a showing", "en-US")).toBe(3);
    expect(countWords("Book a showing.", "en-US")).toBe(3);
    expect(countWords("AI-native booking", "en-US")).toBe(3);
    expect(countWords("内見を予約する", "ja")).toBeGreaterThan(1);
  });

  it("counts user-perceived characters, not UTF-16 units", () => {
    expect(countGraphemes("café")).toBe(4);
    expect("👍🏽".length).toBe(4);
    expect(countGraphemes("👍🏽")).toBe(1);
    expect(countGraphemes("نیا گھر")).toBe(7);
  });

  it("property: n English words joined by single spaces count as n", () => {
    const word = fc.constantFrom("book", "a", "showing", "today", "homes", "fit", "you");
    fc.assert(
      fc.property(fc.array(word, { minLength: 1, maxLength: 20 }), (words) => {
        expect(countWords(words.join(" "), "en-US")).toBe(words.length);
      }),
    );
  });
});

describe("copy text", () => {
  it("flags hygiene problems", () => {
    expect(copyTextProblems("Book a showing")).toEqual([]);
    expect(copyTextProblems("Café © 2026 ™")).toEqual([]);
    expect(copyTextProblems("")).toContain("must not be empty");
    expect(copyTextProblems("🎉 Book")).toEqual([
      "must not contain emoji (voice rule, design-system §12)",
    ]);
    expect(copyTextProblems("Call 1️⃣")).toHaveLength(1);
    expect(copyTextProblems("Tab\there")).toHaveLength(1);
  });

  it("warns, but doesn't fail, on hype words and exclamation marks", () => {
    expect(copyVoiceWarnings("A seamless, cutting-edge experience!")).toEqual([
      "hype words: seamless, cutting-edge",
      "exclamation mark (voice: calm, plain)",
    ]);
    expect(copyVoiceWarnings("Seamstress services")).toEqual([]);
    expect(copyVoiceWarnings("Calm, plain and specific.")).toEqual([]);
  });

  it("property: a clean string passes the character limit exactly when it fits", () => {
    const glyph = fc.constantFrom("a", "é", "ß", "ب", "日", "Ω");
    const clean = fc
      .array(fc.array(glyph, { minLength: 1, maxLength: 6 }), { minLength: 1, maxLength: 12 })
      .map((words) => words.map((w) => w.join("")).join(" "));
    fc.assert(
      fc.property(clean, fc.integer({ min: 1, max: 80 }), (text, limit) => {
        const passes = copyText(limit).safeParse(text).success;
        expect(passes).toBe(countGraphemes(text) <= limit);
      }),
    );
  });
});

describe("opening hours", () => {
  const minute = (m: number) =>
    `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

  /** Reference model on a minute grid: valid iff non-empty, in order, and separated by a gap. */
  function validByModel(intervals: [number, number][]): boolean {
    let previousEnd = -1;
    for (const [start, end] of intervals) {
      if (start >= end || start <= previousEnd) return false;
      previousEnd = end;
    }
    return true;
  }

  it("property: matches a minute-grid model", () => {
    const interval = fc.tuple(fc.integer({ min: 0, max: 1439 }), fc.integer({ min: 0, max: 1439 }));
    fc.assert(
      fc.property(fc.array(interval, { maxLength: 4 }), (intervals) => {
        const asText = intervals.map(([a, b]) => [minute(a), minute(b)] as const);
        expect(dayHoursProblems(asText).length === 0).toBe(validByModel(intervals));
      }),
      { numRuns: 2000 },
    );
  });
});
