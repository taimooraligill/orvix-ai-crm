import { EvalRunsResponse, InsightsSummary } from "@orvix-ai-crm/contracts";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { INSIGHTS_STATES, PREVIEW_NOW, previewInsightsApi } from "../preview/insights/states";
import {
  COUNT_STEPS,
  dayPoints,
  linePath,
  MS_STEPS,
  numbersOf,
  plural,
  runPoints,
  stepFor,
} from "./format";
import { insightsKeys } from "./queries";
import { parseInsightsSearch } from "./search";

/** The Insights page's pure parts (ADR-0022 §15–§21): its link, words, dates and geometry. */

describe("the link", () => {
  it("keeps 30 days and drops everything else, the default included", () => {
    expect(parseInsightsSearch({ window: "30d" })).toEqual({ window: "30d" });
    for (const window of ["7d", "24h", "today", "", 30, null, ["30d"], undefined]) {
      expect(parseInsightsSearch({ window })).toEqual({});
    }
    expect(parseInsightsSearch({ window: "30d", panel: "ai", other: 1 })).toEqual({
      window: "30d",
    });
  });
});

describe("numbers in the brand's locale", () => {
  it("groups counts and writes seconds as the locale does", () => {
    const en = numbersOf("en-US");
    expect(en.count(12_345)).toBe("12,345");
    expect(en.seconds(2_480)).toBe("2.5 sec");
    expect(en.seconds(4_000)).toBe("4.0 sec");
    expect(en.secondsLong(2_480)).toBe("2.5 seconds");
    expect(en.secondsShort(2_480)).toBe("2.5s");
    expect(en.secondsAxis(6_000)).toBe("6s");
    expect(en.secondsAxis(1_500)).toBe("1.5s");
    expect(en.percent(0.875)).toBe("88%");
    const de = numbersOf("de-DE");
    expect(de.count(12_345)).toBe("12.345");
    expect(de.seconds(2_480)).toContain("2,5");
    expect(de.percent(0.5).replace(/\s/g, " ")).toBe("50 %");
  });

  it("picks the word for one", () => {
    expect([0, 1, 2].map((n) => plural(n, "reply", "replies"))).toEqual([
      "replies",
      "reply",
      "replies",
    ]);
  });
});

const day = (date: string) => ({
  day: date,
  conversations: 0,
  bookings: 0,
  replies: 0,
  replyMs: { p50: null, p95: null },
});

describe("dates", () => {
  it("names the business's days whatever zone this machine is in; the last one is today", () => {
    const points = dayPoints([day("2026-12-24"), day("2026-12-25")], "en-US");
    expect(points).toEqual([
      { key: "2026-12-24", tick: ["Thu", "24"], name: "Thu, Dec 24", open: false },
      { key: "2026-12-25", tick: ["Today", ""], name: "Fri, Dec 25 (today so far)", open: true },
    ]);
    const month = Array.from({ length: 30 }, (_, i) =>
      day(`2026-11-${String(i + 1).padStart(2, "0")}`),
    );
    expect(dayPoints(month, "en-US")[0]?.tick).toEqual(["Nov 1", ""]);
  });

  const run = (startedAt: string, n = 1) => ({
    id: `3f1b8c2e-9d4a-4f6b-8a2c-00000000000${n}`,
    gitSha: "9313470",
    mode: "live" as const,
    provider: "p",
    model: "m",
    k: 3,
    cases: 10,
    passedFirst: 9,
    passedEvery: 8,
    p50Ms: 1,
    p95Ms: 2,
    tokens: 3,
    startedAt,
  });

  it("dates a test run in the business's zone, like everything else (not in UTC)", () => {
    const [night] = runPoints([run("2026-12-28T03:00:00Z")], "en-US", "America/New_York");
    expect(night).toMatchObject({ name: "Sun, Dec 27", tick: ["Dec 27", ""] });
    expect(runPoints([run("2026-12-28T03:00:00Z")], "en-US", "UTC")[0]?.name).toBe("Mon, Dec 28");
  });

  it("adds the time only when two runs share a date", () => {
    const names = runPoints(
      [
        run("2026-12-26T03:00:00Z", 1),
        run("2026-12-27T22:00:00Z", 2),
        run("2026-12-28T03:00:00Z", 3),
      ],
      "en-US",
      "America/New_York",
    ).map((p) => p.name.replace(/\s/g, " "));
    expect(names).toEqual(["Fri, Dec 25", "Sun, Dec 27, 5:00 PM", "Sun, Dec 27, 10:00 PM"]);
  });
});

describe("geometry", () => {
  it("three steps always reach the peak, with the smallest step that does", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 100_000 }),
        fc.constantFrom(COUNT_STEPS, MS_STEPS),
        (peak, steps) => {
          const step = stepFor(peak, steps);
          expect(step * 3).toBeGreaterThanOrEqual(peak);
          const smaller = steps.filter((s) => s < step).at(-1);
          if (smaller !== undefined) expect(smaller * 3).toBeLessThan(peak);
          expect(Number.isInteger(step)).toBe(true);
        },
      ),
    );
  });

  it("never draws a line across a day with nothing to say", () => {
    expect(linePath([10, null, 20, 30], 40)).toBe("M12.500 75.000M62.500 50.000L87.500 25.000");
    expect(linePath([null, null], 40)).toBe("");
    fc.assert(
      fc.property(fc.array(fc.option(fc.integer({ min: 0, max: 40 }))), (values) => {
        const path = linePath(values, 40);
        const joined = values.filter((v, i) => v !== null && (values[i - 1] ?? null) !== null);
        expect((path.match(/L/g) ?? []).length).toBe(joined.length);
        expect((path.match(/[ML]/g) ?? []).length).toBe(values.filter((v) => v !== null).length);
      }),
    );
  });
});

describe("the cache", () => {
  it("keeps the two windows and the tests apart, all under one key", () => {
    const keys = [insightsKeys.summary("7d"), insightsKeys.summary("30d"), insightsKeys.testRuns()];
    expect(new Set(keys.map((k) => k.join())).size).toBe(3);
    for (const key of keys) expect(key[0]).toBe(insightsKeys.all[0]);
  });
});

describe("the Insights state registry", () => {
  it("has 23 unique states, each with a title and a description", () => {
    const ids = INSIGHTS_STATES.map((state) => state.id);
    expect(ids).toHaveLength(23);
    expect(new Set(ids).size).toBe(ids.length);
    for (const state of INSIGHTS_STATES) {
      expect(state.title.length).toBeGreaterThan(0);
      expect(state.description.length).toBeGreaterThan(0);
      expect(/^[a-z-]+$/.test(state.id)).toBe(true);
    }
  });

  it.each(INSIGHTS_STATES)(
    "$id answers with its contract, or not at all on purpose",
    async (state) => {
      const api = previewInsightsApi(state.view);
      const answers = [
        [state.view.api?.summary, () => api.summary(state.view.window), InsightsSummary],
        [state.view.api?.testRuns, () => api.testRuns(), EvalRunsResponse],
      ] as const;
      for (const [how, ask, contract] of answers) {
        if (how === "error") await expect(ask()).rejects.toThrow("Something went wrong");
        else if (how === undefined) expect(contract.safeParse(await ask()).error).toBeUndefined();
      }
    },
  );

  it("shows what each state is named for", async () => {
    const at = async (id: string) => {
      const state = INSIGHTS_STATES.find((s) => s.id === id);
      if (!state) throw new Error(`no state ${id}`);
      return previewInsightsApi(state.view).summary(state.view.window);
    };
    expect((await at("chart-none")).days.every((d) => d.replyMs.p50 === null)).toBe(true);
    expect((await at("chart-none")).current.replyMs.p50).not.toBeNull();
    expect((await at("busy")).current.conversations).toBeGreaterThan(999);
    expect((await at("first-weeks")).previous).toBeNull();
    expect((await at("first-weeks")).days[0]?.conversations).not.toBeNull();
    expect((await at("quiet-month")).lastConversationOn).toBe("2026-10-30");
    const replayOnly = await at("empty-replay");
    expect(replayOnly.countingSince).toBeNull();
    expect(replayOnly.current.replayConversations).toBeGreaterThan(0);
    expect((await at("week")).generatedAt).toBe(new Date(PREVIEW_NOW).toISOString());
  });
});
