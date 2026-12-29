import type {
  EvalRunSummary,
  EvalRunsResponse,
  InsightsDay,
  InsightsPeriod,
  InsightsScope,
  InsightsSummary,
  InsightsWindow,
} from "@orvix-ai-crm/contracts";
import { INSIGHTS_MIN_COUNT, TOOL_NAMES } from "@orvix-ai-crm/contracts/values";
import {
  addDays,
  dayBoundsMs,
  localDateOf,
  localTimeOf,
  percentileDisc,
  uuidV5,
  zonedTimeToEpochMs,
} from "@orvix-ai-crm/core";
import { MOCK_GIT_SHA } from "./chat-stream";
import { SAMPLE_MODELS, type Sample, type SampleReply, sampleOf } from "./insights-sample";
import type { MockStore } from "./store";

/**
 * `insights.get` and `evals.runs` for the mocks (ADR-0022, ADR-0015 "Revision 1.12"): counted from
 * the generated sample by the definitions 3.11's SQL will follow. The page says "Sample numbers".
 */

/** Rows are kept this long (ADR-0022 §6). */
const KEPT_DAYS = 62;
const WINDOW_DAYS: Readonly<Record<InsightsWindow, number>> = { "7d": 7, "30d": 30 };

/**
 * `?insights=<scenario>` (dev and preview builds): `empty` has never had a conversation; `quiet` had
 * its last one 12 days ago; `first-days` began counting 4 days ago; `few` has too few replies to say
 * how fast.
 */
export const INSIGHTS_SCENARIOS = ["empty", "quiet", "first-days", "few"] as const;
export type InsightsScenario = (typeof INSIGHTS_SCENARIOS)[number];

export function sampleFor(now: number, zone: string, scenario: InsightsScenario | null): Sample {
  const base = { now, zone, days: KEPT_DAYS };
  switch (scenario) {
    case "empty":
      return { replies: [], bookings: [] };
    case "quiet":
      return sampleOf({ ...base, open: (_, back) => back >= 12 });
    case "first-days":
      return sampleOf({ ...base, days: 5 });
    case "few":
      return sampleOf({ ...base, busy: 0.1, open: (_, back) => [1, 2, 4].includes(back % 7) });
    default:
      return sampleOf(base);
  }
}

type Row = { at: number; conversation: string };

/** The first live reply of every conversation: it's what makes one count, and on which day. */
function firstLiveReplies(replies: readonly SampleReply[]): Map<string, number> {
  const first = new Map<string, number>();
  for (const { mode, conversation, at } of replies) {
    if (mode !== "live") continue;
    first.set(conversation, Math.min(at, first.get(conversation) ?? at));
  }
  return first;
}

function periodOf(sample: Sample, from: number, to: number): InsightsPeriod {
  const inside = <T extends { at: number }>(rows: readonly T[]) =>
    rows.filter((row) => row.at >= from && row.at < to);
  const first = firstLiveReplies(sample.replies);
  const began = new Set([...first].filter(([, at]) => at >= from && at < to).map(([key]) => key));
  const replayOnly = new Set(
    inside(sample.replies)
      .filter((row) => row.mode === "replay" && !first.has(row.conversation))
      .map((row) => row.conversation),
  );
  const live = inside(sample.replies).filter((row) => row.mode === "live");
  const finished = live.filter((row) => row.outcome === "finished");
  // Only a booking that came out of a live conversation counts.
  const bookings = inside(sample.bookings).filter((row: Row) => first.has(row.conversation));
  const tokens = new Map<string, number>();
  for (const row of sample.replies) {
    if (row.mode !== "live" || row.at >= to || !began.has(row.conversation)) continue;
    tokens.set(row.conversation, (tokens.get(row.conversation) ?? 0) + row.tokens);
  }
  return {
    conversations: began.size,
    replayConversations: replayOnly.size,
    bookings: {
      byAssistant: bookings.filter((row) => row.how === "byAssistant").length,
      picked: bookings.filter((row) => row.how === "picked").length,
    },
    replies: {
      finished: finished.length,
      stopped: live.filter((row) => row.outcome === "stopped").length,
      failed: live.filter((row) => row.outcome === "failed").length,
    },
    replyMs: percentilesOf(finished.map((row) => row.replyMs)),
    firstWordsMs: percentilesOf(finished.map((row) => row.firstWordsMs)),
    tokensPerConversation: percentilesOf([...tokens.values()]),
  };
}

const percentilesOf = (values: readonly number[]) => ({
  p50: percentileDisc(values, 0.5, INSIGHTS_MIN_COUNT.typical),
  p95: percentileDisc(values, 0.95, INSIGHTS_MIN_COUNT.slowest),
});

export function summarize(
  sample: Sample,
  {
    window,
    now,
    zone,
    scope,
  }: { window: InsightsWindow; now: number; zone: string; scope: InsightsScope },
): InsightsSummary {
  const length = WINDOW_DAYS[window];
  const to = localDateOf(now, zone);
  const from = addDays(to, 1 - length);
  const start = (day: string) => dayBoundsMs(day, zone)[0];
  const starts = [...firstLiveReplies(sample.replies).values()];
  const countingSince = starts.length ? localDateOf(Math.min(...starts), zone) : null;
  const beforeFrom = addDays(from, -length);
  // The same time of day, that many days earlier: today isn't over, so neither is its counterpart.
  const beforeTo = zonedTimeToEpochMs(addDays(to, -length), localTimeOf(now, zone), zone);
  const [begin, end] = [start(from), now + 1];
  const days: InsightsDay[] = Array.from({ length }, (_, i) => {
    const day = addDays(from, i);
    const one = periodOf(sample, start(day), Math.min(end, start(addDays(day, 1))));
    const counted = countingSince !== null && day >= countingSince;
    return {
      day,
      conversations: counted ? one.conversations : null,
      bookings: counted ? one.bookings.byAssistant + one.bookings.picked : null,
      replies: one.replies.finished,
      replyMs: one.replyMs,
    };
  });
  const live = sample.replies.filter((r) => r.mode === "live" && r.at >= begin && r.at < end);
  const finished = live.filter((r) => r.outcome === "finished");
  const calls = live.flatMap((r) => r.tools);
  return {
    window,
    scope,
    timeZone: zone,
    from,
    to,
    generatedAt: new Date(now).toISOString(),
    countingSince,
    lastConversationOn: starts.length ? localDateOf(Math.max(...starts), zone) : null,
    current: periodOf(sample, begin, end),
    previous:
      countingSince !== null && countingSince <= beforeFrom
        ? periodOf(sample, start(beforeFrom), beforeTo + 60_000)
        : null,
    days,
    models: SAMPLE_MODELS.map((model, i) => ({
      ...model,
      replies: finished.filter((r) => r.model === i).length,
    })).filter((model) => model.replies > 0),
    actions: TOOL_NAMES.map((tool) => {
      const count = (outcome: string) =>
        calls.filter((c) => c.tool === tool && c.outcome === outcome).length;
      return {
        tool,
        worked: count("worked"),
        failed: count("failed"),
        declined: count("declined"),
      };
    }).filter((a) => a.worked + a.failed + a.declined > 0),
  };
}

export function mockInsights(store: MockStore, window: InsightsWindow): InsightsSummary {
  const [now, zone] = [store.now(), store.config.booking.timezone];
  // Whose numbers they are follows the vertical's `site` (ADR-0023), as in 3.11.
  const scope = store.config.site;
  return summarize(sampleFor(now, zone, store.insights), { window, now, zone, scope });
}

/** `eval_runs` as the runner writes it: smoke runs and broken-off ones are in it too. */
interface EvalRow extends EvalRunSummary {
  suite: "full" | "partial";
}

/** The suite growing from 10 cases (3.10) to 28 (4.1), oldest first: cases, passed, every try. */
const LIVE_RUNS = [
  [10, 8, 7],
  [10, 9, 8],
  [10, 10, 9],
  [16, 13, 12],
  [16, 15, 13],
  [16, 15, 14],
  [22, 19, 17],
  [22, 20, 19],
  [28, 24, 22],
  [28, 26, 23],
  [28, 26, 24],
  [28, 27, 25],
] as const;

const URL_NAMESPACE = "6ba7b811-9dad-11d1-80b4-00c04fd430c8";
const HOUR = 3_600_000;

function evalRows(now: number): EvalRow[] {
  const midnight = Date.parse(`${new Date(now).toISOString().slice(0, 10)}T00:00:00Z`);
  const row = (
    mode: "live" | "replay",
    suite: "full" | "partial",
    at: number,
    [cases, passedFirst, passedEvery]: readonly [number, number, number],
  ): EvalRow => ({
    id: uuidV5(URL_NAMESPACE, `orvix sample eval ${mode} ${suite} ${new Date(at).toISOString()}`),
    gitSha: MOCK_GIT_SHA,
    mode,
    suite,
    provider: mode === "live" ? "Gemini" : "Replay",
    model: mode === "live" ? "sample: first choice" : "sample: recorded",
    k: 3,
    cases,
    passedFirst,
    passedEvery,
    p50Ms: 2_100 + cases * 9,
    p95Ms: 4_300 + cases * 21,
    tokens: cases * 2_900,
    startedAt: new Date(at).toISOString(),
  });
  // The nightly run starts at 03:00 UTC, which is the evening before in the Americas.
  const night = (back: number) => midnight + 3 * HOUR - back * 24 * HOUR;
  const latest = night(0) <= now ? 0 : 1;
  return [
    ...LIVE_RUNS.map((run, i) =>
      row("live", "full", night(latest + LIVE_RUNS.length - 1 - i), run),
    ),
    // Started by hand with `--cases=smoke`: never on the page.
    row("live", "partial", night(latest) - 9 * HOUR, [4, 2, 1]),
    row("replay", "full", night(latest) - 5 * HOUR, [28, 28, 28]),
  ];
}

export function mockEvalRuns(store: MockStore): EvalRunsResponse {
  const full = evalRows(store.now())
    .filter((run) => run.suite === "full")
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
    .map(({ suite: _, ...run }) => run);
  return {
    timeZone: store.config.booking.timezone,
    live: full.filter((run) => run.mode === "live").slice(0, 30),
    replay: full.filter((run) => run.mode === "replay").slice(0, 10),
  };
}
