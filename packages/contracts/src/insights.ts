import * as z from "zod";
import { EvalMode, InsightsWindow, ToolName } from "./enums";
import { GitSha, singleLine, Uuid } from "./primitives";
import { Instant, LocalDate } from "./time";

/** Insights contracts (PLAN 1.12, 3.11): read from `agent_events`, `usage_counters` and `eval_runs`. */

const Ms = z.int().min(0).max(600_000);
const Rate = z.number().min(0).max(1);
/** `null` when the window has no data. */
const Percentiles = z.strictObject({ p50: z.number().min(0), p95: z.number().min(0) }).nullable();

export const InsightsQuery = z.strictObject({ window: InsightsWindow });
export type InsightsQuery = z.infer<typeof InsightsQuery>;

/** `GET /api/insights`. Every number states its unit in its name; rates are 0–1. */
export const InsightsSummary = z.strictObject({
  window: InsightsWindow,
  generatedAt: Instant,
  conversations: z.int().min(0),
  latencyMs: Percentiles,
  ttftMs: Percentiles,
  tokensPerConversation: Percentiles,
  providerMix: z
    .array(
      z.strictObject({
        provider: singleLine(40),
        model: singleLine(80),
        requests: z.int().min(0),
        share: Rate,
      }),
    )
    .max(12),
  toolSuccess: z
    .array(z.strictObject({ tool: ToolName, calls: z.int().min(0), successRate: Rate }))
    .max(12),
  daily: z
    .array(
      z.strictObject({
        day: LocalDate,
        conversations: z.int().min(0),
        p95LatencyMs: Ms.nullable(),
      }),
    )
    .max(31),
});
export type InsightsSummary = z.infer<typeof InsightsSummary>;

/** One eval run (`eval_runs`); Replay runs are labelled as such (ADR-0006). */
export const EvalRunSummary = z.strictObject({
  id: Uuid,
  gitSha: GitSha,
  mode: EvalMode,
  provider: singleLine(40),
  model: singleLine(80),
  k: z.int().min(1).max(10),
  /** pass@1. */
  passRate: Rate,
  /** pass^k: the share of cases that passed all k attempts. */
  passAllK: Rate,
  p50Ms: Ms,
  p95Ms: Ms,
  tokens: z.int().min(0),
  startedAt: Instant,
});
export type EvalRunSummary = z.infer<typeof EvalRunSummary>;

/** `GET /api/evals/runs`: newest first. */
export const EvalRunsResponse = z.strictObject({ runs: z.array(EvalRunSummary).max(60) });
export type EvalRunsResponse = z.infer<typeof EvalRunsResponse>;
