import { EvalRunsResponse, InsightsSummary } from "@orvix-ai-crm/contracts";
import { addDays, dayBoundsMs, localDateOf } from "@orvix-ai-crm/core";
import { describe, expect, it } from "vitest";
import { INSIGHTS_SCENARIOS, mockEvalRuns, mockInsights, sampleFor, summarize } from "./insights";
import { type SampleReply, sampleOf } from "./insights-sample";
import { MockStore } from "./store";

/**
 * The counting behind the Insights mocks, against ADR-0022's definitions: 3.11's SQL is held to the
 * same ones. Small hand-made lists first, where the right answer can be seen; then the generated
 * sample, where every total has to agree with every other.
 */

const NY = "America/New_York";
/** Thursday, December 10, 2026, 10:00 in New York. */
const NOW = Date.parse("2026-12-10T15:00:00Z");
const HOUR = 3_600_000;

const reply = (conversation: string, at: string, over: Partial<SampleReply> = {}): SampleReply => ({
  at: Date.parse(at),
  conversation,
  mode: "live",
  outcome: "finished",
  model: 0,
  firstWordsMs: 500,
  replyMs: 2_000,
  tokens: 100,
  tools: [],
  ...over,
});
const count = (
  replies: SampleReply[],
  bookings: Parameters<typeof summarize>[0]["bookings"] = [],
  window: "7d" | "30d" = "7d",
  now = NOW,
) =>
  InsightsSummary.parse(summarize({ replies, bookings }, { window, now, zone: NY, scope: "demo" }));

describe("what counts (ADR-0022)", () => {
  it("a conversation counts once, on the day of its first message", () => {
    const got = count([
      reply("a", "2026-12-08T04:30:00Z"), // still December 7 in New York
      reply("a", "2026-12-08T15:00:00Z"),
      reply("a", "2026-12-09T15:00:00Z"),
      reply("b", "2026-12-09T15:00:00Z"),
    ]);
    expect(got.current.conversations).toBe(2);
    expect(got.days.filter((d) => d.conversations).map((d) => [d.day, d.conversations])).toEqual([
      ["2026-12-07", 1],
      ["2026-12-09", 1],
    ]);
  });

  it("one that began before the window isn't counted again, though its replies are", () => {
    const got = count([
      reply("a", "2026-12-03T20:00:00Z"),
      reply("a", "2026-12-05T20:00:00Z"),
      reply("b", "2026-12-05T21:00:00Z"),
    ]);
    expect(got.from).toBe("2026-12-04");
    expect([got.current.conversations, got.current.replies.finished]).toEqual([1, 2]);
  });

  it("Replay is on its own line and in no other number; a conversation that went live isn't Replay", () => {
    const got = count(
      [
        reply("a", "2026-12-09T15:00:00Z", { mode: "replay", replyMs: 9_000, tokens: 999 }),
        reply("b", "2026-12-09T15:00:00Z"),
        reply("b", "2026-12-09T15:01:00Z", { mode: "replay" }),
      ],
      [{ at: Date.parse("2026-12-09T16:00:00Z"), conversation: "a", how: "byAssistant" }],
    );
    expect(got.current).toMatchObject({
      conversations: 1,
      replayConversations: 1,
      bookings: { byAssistant: 0, picked: 0 },
      replies: { finished: 1, stopped: 0, failed: 0 },
    });
    expect(got.models.map((m) => m.replies)).toEqual([1]);
  });

  it("a booking without a live conversation never counts (a seed row, an admin's)", () => {
    const at = Date.parse("2026-12-09T16:00:00Z");
    const got = count(
      [reply("a", "2026-12-09T15:00:00Z")],
      [
        { at, conversation: "a", how: "byAssistant" },
        { at, conversation: "a", how: "picked" },
        { at, conversation: "nobody", how: "picked" },
      ],
    );
    expect(got.current.bookings).toEqual({ byAssistant: 1, picked: 1 });
    expect(got.days.reduce((n, d) => n + (d.bookings ?? 0), 0)).toBe(2);
  });

  it("stopped and failed replies are counted, but not timed", () => {
    const day = "2026-12-09T15:0";
    const got = count([
      ...[0, 1, 2, 3, 4].map((i) => reply("a", `${day}${i}:00Z`, { replyMs: 1_000 + i })),
      reply("a", `${day}6:00Z`, { outcome: "stopped", replyMs: 50 }),
      reply("a", `${day}7:00Z`, { outcome: "failed", replyMs: 60_000 }),
    ]);
    expect(got.current.replies).toEqual({ finished: 5, stopped: 1, failed: 1 });
    expect(got.current.replyMs).toEqual({ p50: 1_002, p95: null });
  });

  it("needs 5 replies for the typical one and 20 for the slowest 1 in 20", () => {
    const some = (n: number) =>
      count(
        Array.from({ length: n }, (_, i) =>
          reply("a", new Date(NOW - i * 60_000).toISOString(), { replyMs: 1_000 + i }),
        ),
      ).current.replyMs;
    expect(some(4)).toEqual({ p50: null, p95: null });
    expect(some(5)).toEqual({ p50: 1_002, p95: null });
    expect(some(19).p95).toBeNull();
    expect(some(20).p95).toBe(1_018);
  });

  it("compares with the days before only when all of them were counted, up to the same time of day", () => {
    const before = [
      reply("c", "2026-12-03T14:59:00Z"), // the same time a week ago, a minute earlier
      reply("d", "2026-12-03T15:30:00Z"), // later than "now" was a week ago
      reply("e", "2026-12-04T15:00:00Z"),
    ];
    expect(count(before).previous).toBeNull();
    const longer = count([reply("a", "2026-11-27T12:00:00Z"), ...before]);
    expect(longer.previous?.conversations).toBe(2);
    expect(longer.current.conversations).toBe(1);
    // Counting began a day too late: a part of the week before isn't a week.
    expect(count([reply("a", "2026-11-28T12:00:00Z"), ...before]).previous).toBeNull();
  });

  it("a day before counting began is null, and a day without anybody is zero", () => {
    const got = count([reply("a", "2026-12-07T15:00:00Z"), reply("b", "2026-12-09T15:00:00Z")]);
    expect(got.countingSince).toBe("2026-12-07");
    expect(got.lastConversationOn).toBe("2026-12-09");
    expect(got.days.map((d) => d.conversations)).toEqual([null, null, null, 1, 0, 1, 0]);
    expect(got.days.map((d) => d.bookings)).toEqual([null, null, null, 0, 0, 0, 0]);
  });

  it("cuts the days in the business's zone across a clock change", () => {
    // Clocks go back on November 1, 2026: that day has 25 hours.
    const got = count(
      [
        reply("a", "2026-11-01T03:30:00Z"), // October 31, 11:30 pm
        reply("b", "2026-11-01T04:30:00Z"), // November 1, 12:30 am
        reply("c", "2026-11-02T04:30:00Z"), // November 1, 11:30 pm
        reply("d", "2026-11-02T05:30:00Z"), // November 2, 12:30 am
      ],
      [],
      "7d",
      Date.parse("2026-11-04T17:00:00Z"),
    );
    expect(got.days.map((d) => [d.day.slice(5), d.conversations])).toEqual([
      ["10-29", null],
      ["10-30", null],
      ["10-31", 1],
      ["11-01", 2],
      ["11-02", 1],
      ["11-03", 0],
      ["11-04", 0],
    ]);
  });

  it("gives no clock time for anything a visitor did", () => {
    const got = count([reply("a", "2026-12-09T15:12:34Z")]);
    const { generatedAt, ...rest } = got;
    expect(generatedAt).toBe(new Date(NOW).toISOString());
    expect(JSON.stringify(rest)).not.toMatch(/\d\d:\d\d/);
  });
});

describe("the generated sample", () => {
  const scenarios = [null, ...INSIGHTS_SCENARIOS];
  it.each(scenarios)(
    "scenario %s: every total agrees with every other, in both windows",
    (scenario) => {
      const sample = sampleFor(NOW, NY, scenario);
      for (const window of ["7d", "30d"] as const) {
        const got = InsightsSummary.parse(
          summarize(sample, { window, now: NOW, zone: NY, scope: "demo" }),
        );
        const total = (key: "conversations" | "bookings" | "replies") =>
          got.days.reduce((n, d) => n + (d[key] ?? 0), 0);
        const { bookings, replies, conversations } = got.current;
        expect(got.days).toHaveLength(window === "7d" ? 7 : 30);
        expect(got.days.at(-1)?.day).toBe(got.to);
        expect(total("conversations")).toBe(conversations);
        expect(total("bookings")).toBe(bookings.byAssistant + bookings.picked);
        expect(total("replies")).toBe(replies.finished);
        expect(got.models.reduce((n, m) => n + m.replies, 0)).toBe(replies.finished);
        const booked = got.actions.find((a) => a.tool === "book_appointment");
        expect(booked?.worked ?? 0).toBe(bookings.byAssistant);
      }
    },
  );

  it("covers what each scenario is for", () => {
    const of = (scenario: (typeof scenarios)[number], window: "7d" | "30d" = "7d") =>
      summarize(sampleFor(NOW, NY, scenario), { window, now: NOW, zone: NY, scope: "demo" });
    expect(of(null).previous).not.toBeNull();
    expect(of(null, "30d").previous).not.toBeNull();
    expect(of("empty").countingSince).toBeNull();
    expect(of("quiet").current.conversations).toBe(0);
    expect(of("quiet").countingSince).not.toBeNull();
    expect(of("quiet", "30d").current.conversations).toBeGreaterThan(0);
    expect(of("first-days").previous).toBeNull();
    expect(of("first-days").days[0]?.conversations).toBeNull();
  });

  it("few: on any date, enough replies for the typical one and too few for the slowest", () => {
    for (let i = 0; i < 60; i++) {
      const now = NOW + i * 24 * HOUR;
      const got = summarize(sampleFor(now, NY, "few"), {
        window: "7d",
        now,
        zone: NY,
        scope: "demo",
      });
      expect(got.current.replyMs.p50, `${i} days on`).not.toBeNull();
      expect(got.current.replyMs.p95, `${i} days on`).toBeNull();
    }
  });

  it("is the same on every load, and a past day doesn't change as the window moves over it", () => {
    expect(sampleOf({ now: NOW, zone: NY, days: 62 })).toEqual(
      sampleOf({ now: NOW, zone: NY, days: 62 }),
    );
    const today = localDateOf(NOW, NY);
    const day = addDays(today, -3);
    const [from, to] = dayBoundsMs(day, NY);
    const onDay = (now: number) =>
      sampleOf({ now, zone: NY, days: 62 }).replies.filter((r) => r.at >= from && r.at < to);
    expect(onDay(NOW)).toEqual(onDay(NOW + 48 * HOUR));
    expect(onDay(NOW).length).toBeGreaterThan(0);
  });

  it("answers for the store's zone and scenario", () => {
    const store = new MockStore({ now: () => NOW });
    expect(mockInsights(store, "7d").current.conversations).toBeGreaterThan(20);
    store.insights = "empty";
    expect(mockInsights(store, "7d").current.conversations).toBe(0);
    store.clearScenarios();
    expect(store.insights).toBeNull();
  });
});

describe("test runs", () => {
  const store = new MockStore({ now: () => NOW });
  const runs = EvalRunsResponse.parse(mockEvalRuns(store));

  it("shows full runs only, one list per mode, newest first, with stable IDs", () => {
    expect(new Set(runs.live.map((r) => r.mode))).toEqual(new Set(["live"]));
    expect(new Set(runs.replay.map((r) => r.mode))).toEqual(new Set(["replay"]));
    // The sample also holds a smoke run of 4 cases, which no list may show.
    expect(Math.min(...runs.live.map((r) => r.cases))).toBeGreaterThanOrEqual(10);
    const at = runs.live.map((r) => r.startedAt);
    expect(at).toEqual([...at].sort().reverse());
    expect(mockEvalRuns(store)).toEqual(runs);
    expect(new Set(runs.live.map((r) => r.id)).size).toBe(runs.live.length);
  });

  it("never passes more than it asked, and every try never more than the first", () => {
    for (const run of [...runs.live, ...runs.replay]) {
      expect(run.passedFirst).toBeLessThanOrEqual(run.cases);
      expect(run.passedEvery).toBeLessThanOrEqual(run.passedFirst);
      expect(Date.parse(run.startedAt)).toBeLessThanOrEqual(NOW);
    }
  });

  it("has a suite that grows, so a run can only be judged against its own cases", () => {
    expect(new Set(runs.live.map((r) => r.cases)).size).toBeGreaterThan(1);
  });
});
