import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { slot } from "./__fixtures__/examples";
import { RangeFilter } from "./catalog";
import { Problem } from "./errors";
import { Email, LlmEmail, MediaUrl, multiLine, singleLine } from "./primitives";
import { daysBetween, Instant, LlmLocalDate, LocalDate } from "./time";
import { ERROR_CODES, ERROR_STATUS, ERROR_TITLE, problemTypePath } from "./values";

/** Property tests for the primitives every contract is built from. */

describe("Instant", () => {
  const date = fc.date({
    min: new Date("1970-01-01T00:00:00Z"),
    max: new Date("9999-12-31T23:59:59Z"),
    noInvalidDate: true,
  });

  it("accepts every Date#toISOString() and round-trips through JSON", () => {
    fc.assert(
      fc.property(date, (d) => {
        const iso = d.toISOString();
        expect(Instant.parse(JSON.parse(JSON.stringify(iso)))).toBe(iso);
        expect(new Date(iso).getTime()).toBe(d.getTime());
      }),
    );
  });

  it("rejects the same instant with an offset or without milliseconds", () => {
    fc.assert(
      fc.property(date, (d) => {
        const iso = d.toISOString();
        expect(Instant.safeParse(iso.replace(".000Z", "Z").replace(/\.\d{3}Z$/, "Z")).success).toBe(
          false,
        );
        expect(Instant.safeParse(iso.replace("Z", "+00:00")).success).toBe(false);
      }),
    );
  });

  it("orders like time when compared as strings (same canonical form)", () => {
    fc.assert(
      fc.property(date, date, (a, b) => {
        expect(a.toISOString() < b.toISOString()).toBe(a.getTime() < b.getTime());
      }),
    );
  });
});

describe("local dates", () => {
  it("LlmLocalDate accepts exactly what LocalDate accepts", () => {
    const candidate = fc
      .tuple(
        fc.integer({ min: 1900, max: 2100 }),
        fc.integer({ min: 0, max: 13 }),
        fc.integer({ min: 0, max: 32 }),
      )
      .map(([y, m, d]) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`);
    fc.assert(
      fc.property(candidate, (value) => {
        expect(LlmLocalDate.safeParse(value).success).toBe(LocalDate.safeParse(value).success);
      }),
      { numRuns: 1000 },
    );
  });

  it("daysBetween counts whole days, across DST and leap days", () => {
    expect(daysBetween("2026-03-07", "2026-03-09")).toBe(2);
    expect(daysBetween("2028-02-28", "2028-03-01")).toBe(2);
    expect(daysBetween("2026-03-10", "2026-03-09")).toBe(-1);
  });
});

describe("MediaUrl", () => {
  const scheme = fc.constantFrom(
    "javascript:",
    "JavaScript:",
    "data:",
    "vbscript:",
    "http://",
    "//",
    "file:",
    " javascript:",
    "\tjavascript:",
  );

  it("never accepts a dangerous or non-https scheme, whatever follows", () => {
    fc.assert(
      fc.property(scheme, fc.string({ maxLength: 60 }), (prefix, rest) => {
        expect(MediaUrl.safeParse(prefix + rest).success).toBe(false);
      }),
      { numRuns: 500 },
    );
  });

  it("accepts any clean root-relative path and never one with a dot segment", () => {
    const segment = fc.stringMatching(/^[A-Za-z0-9_][A-Za-z0-9._~-]{0,15}$/);
    fc.assert(
      fc.property(fc.array(segment, { minLength: 1, maxLength: 6 }), (segments) => {
        expect(MediaUrl.safeParse(`/${segments.join("/")}`).success).toBe(true);
        expect(MediaUrl.safeParse(`/${[...segments, ".."].join("/")}`).success).toBe(false);
        expect(MediaUrl.safeParse(`/${segments.join("//")}/x`).success).toBe(segments.length === 1);
      }),
    );
  });
});

describe("text", () => {
  it("single-line text rejects every control character; multi-line allows only tab and line breaks", () => {
    for (let code = 0; code < 0x20; code++) {
      const char = String.fromCharCode(code);
      expect(singleLine(20).safeParse(`a${char}b`).success).toBe(false);
      expect(multiLine(20).safeParse(`a${char}b`).success).toBe(
        char === "\t" || char === "\n" || char === "\r",
      );
    }
    expect(singleLine(20).safeParse("a\u007Fb").success).toBe(false);
  });

  it("limits count code points (a browser maxlength counts UTF-16 units, so it is stricter)", () => {
    const emoji = "\u{1F3E1}";
    expect(singleLine(3).safeParse(emoji.repeat(3)).success).toBe(true);
    expect(singleLine(3).safeParse(emoji.repeat(4)).success).toBe(false);
    expect(emoji.repeat(3).length).toBe(6);
  });

  it("LlmEmail accepts exactly the addresses Email accepts", () => {
    fc.assert(
      fc.property(fc.oneof(fc.emailAddress(), fc.string({ maxLength: 40 })), (value) => {
        expect(LlmEmail.safeParse(value).success).toBe(Email.safeParse(value).success);
      }),
      { numRuns: 500 },
    );
  });
});

describe("RangeFilter", () => {
  it("accepts a range exactly when it has an end and min ≤ max", () => {
    const end = fc.option(fc.integer({ min: -1000, max: 1000 }), { nil: null });
    fc.assert(
      fc.property(end, end, (min, max) => {
        const valid =
          (min !== null || max !== null) && (min === null || max === null || min <= max);
        expect(RangeFilter.safeParse({ min, max }).success).toBe(valid);
      }),
    );
  });
});

describe("Problem", () => {
  const details = (code: (typeof ERROR_CODES)[number]) => {
    if (code === "VALIDATION_FAILED") return { issues: [{ path: ["x"], message: "bad" }] };
    if (code === "SLOT_TAKEN") return { alternatives: [slot()] };
    if (code === "RATE_LIMITED") return { retryAfterSec: 10 };
    if (code === "UNAVAILABLE") return { retryAfterSec: null };
    return {};
  };

  it("accepts each code only with its own status", () => {
    const statuses = [...new Set(Object.values(ERROR_STATUS))];
    fc.assert(
      fc.property(fc.constantFrom(...ERROR_CODES), fc.constantFrom(...statuses), (code, status) => {
        const problem = {
          type: `https://demo.example.com${problemTypePath(code)}`,
          title: ERROR_TITLE[code],
          status,
          detail: null,
          code,
          ...details(code),
        };
        expect(Problem.safeParse(problem).success).toBe(status === ERROR_STATUS[code]);
      }),
      { numRuns: 300 },
    );
  });
});
