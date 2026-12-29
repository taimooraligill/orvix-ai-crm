import * as z from "zod";
import { EvalMode, InsightsScope, InsightsWindow, ToolName } from "./enums";
import { GitSha, singleLine, Uuid } from "./primitives";
import { Instant, LocalDate, TimeZone } from "./time";

/**
 * Insights contracts (PLAN 1.12, 3.11; ADR-0014 "Revision 1.12"): totals counted from `agent_events`
 * and `eval_runs`. **ADR-0022 defines every number**; 3.5, 3.10 and 3.11 measure the same. Anything a
 * visitor did is dated by day, in `timeZone`, and never by a clock time.
 */

const Count = z.int().min(0);
const Ms = z.int().min(0).max(600_000);
/** Each percentile is `null` on its own when there are too few (`INSIGHTS_MIN_COUNT`). */
const MsPercentiles = z.strictObject({ p50: Ms.nullable(), p95: Ms.nullable() });
const TokenPercentiles = z.strictObject({ p50: Count.nullable(), p95: Count.nullable() });

export const InsightsQuery = z.strictObject({ window: InsightsWindow });
export type InsightsQuery = z.infer<typeof InsightsQuery>;

/** One window's numbers. Live conversations are the base of all but `replayConversations`. */
export const InsightsPeriod = z.strictObject({
  conversations: Count,
  /** Answered by Replay only; in no other number, and always labelled (ADR-0006). */
  replayConversations: Count,
  /** Made from a live conversation: by the assistant, or by a click on a time it offered. */
  bookings: z.strictObject({ byAssistant: Count, picked: Count }),
  /** The times below are measured on the finished ones only. */
  replies: z.strictObject({ finished: Count, stopped: Count, failed: Count }),
  replyMs: MsPercentiles,
  firstWordsMs: MsPercentiles,
  tokensPerConversation: TokenPercentiles,
});
export type InsightsPeriod = z.infer<typeof InsightsPeriod>;

/** One day of the window. The two counts are `null` before counting began: a gap, not a zero. */
export const InsightsDay = z.strictObject({
  day: LocalDate,
  conversations: Count.nullable(),
  bookings: Count.nullable(),
  /** Finished replies, so a missing time can say why. */
  replies: Count,
  replyMs: MsPercentiles,
});
export type InsightsDay = z.infer<typeof InsightsDay>;

/** `GET /api/insights`. Every number states its unit in its name; counts come instead of rates. */
export const InsightsSummary = z.strictObject({
  window: InsightsWindow,
  /** `demo`: every conversation with this demo's assistant. `business`: the tenant's own. */
  scope: InsightsScope,
  timeZone: TimeZone,
  from: LocalDate,
  /** Today: the last day is still running. */
  to: LocalDate,
  generatedAt: Instant,
  /** The day of the first live conversation ever; `null` when there was none. */
  countingSince: LocalDate.nullable(),
  /** `null` when the kept rows (62 days) hold no live conversation. */
  lastConversationOn: LocalDate.nullable(),
  current: InsightsPeriod,
  /** The same days before, cut off at the same time of day; `null` when they weren't all counted. */
  previous: InsightsPeriod.nullable(),
  days: z.array(InsightsDay).min(1).max(31),
  models: z
    .array(z.strictObject({ provider: singleLine(40), model: singleLine(80), replies: Count }))
    .max(12),
  actions: z
    .array(z.strictObject({ tool: ToolName, worked: Count, failed: Count, declined: Count }))
    .max(12),
});
export type InsightsSummary = z.infer<typeof InsightsSummary>;

/** One full test run (`eval_runs`, `suite = full`); Replay runs are labelled as such (ADR-0006). */
export const EvalRunSummary = z.strictObject({
  id: Uuid,
  gitSha: GitSha,
  mode: EvalMode,
  provider: singleLine(40),
  model: singleLine(80),
  /** How often each case was asked. */
  k: z.int().min(1).max(10),
  /** The suite grows (10 cases in 3.10, 28 in 4.1): a run is only ever judged against its own. */
  cases: z.int().min(1).max(500),
  /** Passed at the first try (pass@1). */
  passedFirst: Count,
  /** Passed every one of the `k` tries (pass^k). */
  passedEvery: Count,
  p50Ms: Ms,
  p95Ms: Ms,
  tokens: Count,
  startedAt: Instant,
});
export type EvalRunSummary = z.infer<typeof EvalRunSummary>;

/** `GET /api/evals/runs`: newest first, one list per mode so Replay can't push live runs out. */
export const EvalRunsResponse = z.strictObject({
  /** Runs are dated in it. Here too, because the page's two requests can each fail alone. */
  timeZone: TimeZone,
  live: z.array(EvalRunSummary).max(30),
  replay: z.array(EvalRunSummary).max(10),
});
export type EvalRunsResponse = z.infer<typeof EvalRunsResponse>;
