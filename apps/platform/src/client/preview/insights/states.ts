import type { EvalRunsResponse, InsightsSummary, InsightsWindow } from "@orvix-ai-crm/contracts";
import { uuidV5 } from "@orvix-ai-crm/core";
import { ApiError } from "../../api/client";
import type { InsightsApi } from "../../insights/api";
import { mockEvalRuns, sampleFor, summarize } from "../../mocks/insights";
import { type Sample, type SampleReply, sampleOf } from "../../mocks/insights-sample";
import { MockStore } from "../../mocks/store";
import { PREVIEW_NOW } from "../chat/fixtures";
import { INSIGHTS, type InsightsId } from "../gallery/insights";

/**
 * The Insights state registry (1.12; ADR-0022 §20, design-system §15): one entry per state, each at
 * `/__preview/insights/<id>`. The numbers are counted from the generated sample at the 1.8a fixed
 * instant by the same functions as the mocks, so no state can show totals that disagree (1.13
 * gallery, 1.14 baselines).
 */

export { PREVIEW_NOW };

const store = new MockStore({ now: () => PREVIEW_NOW });
const ZONE = store.config.booking.timezone;
const KEPT = { now: PREVIEW_NOW, zone: ZONE, days: 62 };

export interface InsightsStateView {
  window: InsightsWindow;
  /** The data to count from; the usual sample when left out. */
  sample?: () => Sample;
  /** What the counting can't produce here, such as rows already deleted. */
  edit?: (summary: InsightsSummary) => InsightsSummary;
  runs?: (runs: EvalRunsResponse) => EvalRunsResponse;
  /** Requests that hang or fail on purpose. */
  api?: Partial<Record<keyof InsightsApi, "pending" | "error">>;
}

export interface InsightsState {
  id: string;
  title: string;
  description: string;
  view: InsightsStateView;
}

/** One short conversation a day: enough replies for the week, too few on every single day. */
function oneADay(): Sample {
  const all = sampleOf({ ...KEPT, busy: 0.05 });
  const kept = new Map<string, number>();
  const replies = all.replies.filter((reply) => {
    const day = reply.conversation.slice(0, 10);
    const n = (kept.get(day) ?? 0) + 1;
    kept.set(day, n);
    return n <= 3;
  });
  return { replies, bookings: all.bookings };
}

/** The usual sample as if every offer to book had been declined. */
function noneBooked(): Sample {
  const { replies } = sampleFor(PREVIEW_NOW, ZONE, null);
  const declined = (call: SampleReply["tools"][number]) =>
    call.tool === "book_appointment" ? { ...call, outcome: "declined" as const } : call;
  return { replies: replies.map((r) => ({ ...r, tools: r.tools.map(declined) })), bookings: [] };
}

/** The same with a single conversation in the last 7 days. */
function noneBookedFromOne(): Sample {
  const { replies, bookings } = noneBooked();
  const last = replies.filter((r) => r.mode === "live").at(-1)?.conversation;
  const week = PREVIEW_NOW - 7 * 86_400_000;
  return { replies: replies.filter((r) => r.at < week || r.conversation === last), bookings };
}

const noRuns = (runs: EvalRunsResponse): EvalRunsResponse => ({ ...runs, live: [], replay: [] });

const VIEWS: Readonly<Record<InsightsId, InsightsStateView>> = {
  // ── The page ──
  week: { window: "7d" },
  month: { window: "30d" },
  busy: { window: "30d", sample: () => sampleOf({ ...KEPT, busy: 14 }) },
  business: { window: "7d", edit: (summary) => ({ ...summary, scope: "business" }) },
  // ── Little or nothing to count ──
  empty: { window: "7d", sample: () => ({ replies: [], bookings: [] }) },
  "empty-replay": {
    window: "7d",
    sample: () => {
      const { replies } = sampleOf({ ...KEPT, days: 3 });
      return { replies: replies.map((r) => ({ ...r, mode: "replay" as const })), bookings: [] };
    },
  },
  quiet: { window: "7d", sample: () => sampleFor(PREVIEW_NOW, ZONE, "quiet") },
  "quiet-month": {
    window: "30d",
    sample: () => sampleOf({ ...KEPT, open: (_, back) => back >= 41 }),
  },
  "quiet-old": {
    window: "30d",
    sample: () => ({ replies: [], bookings: [] }),
    edit: (summary) => ({ ...summary, countingSince: "2026-08-03" }),
  },
  few: { window: "7d", sample: () => sampleFor(PREVIEW_NOW, ZONE, "few") },
  "chart-none": { window: "7d", sample: oneADay },
  "none-booked": { window: "7d", sample: noneBooked },
  "none-booked-one": { window: "7d", sample: noneBookedFromOne },
  "first-days": { window: "7d", sample: () => sampleFor(PREVIEW_NOW, ZONE, "first-days") },
  "first-weeks": { window: "7d", sample: () => sampleOf({ ...KEPT, days: 10 }) },
  "first-month": { window: "30d", sample: () => sampleOf({ ...KEPT, days: 10 }) },
  // ── Two requests, each on its own ──
  loading: { window: "7d", api: { summary: "pending", testRuns: "pending" } },
  "counts-late": { window: "7d", api: { summary: "pending" } },
  "tests-late": { window: "7d", api: { testRuns: "pending" } },
  "counts-failed": { window: "7d", api: { summary: "error" } },
  "tests-failed": { window: "7d", api: { testRuns: "error" } },
  "both-failed": { window: "7d", api: { summary: "error", testRuns: "error" } },
  "tests-replay-only": { window: "7d", runs: (runs) => ({ ...runs, live: [] }) },
  "tests-none": { window: "7d", runs: noRuns },
  "tests-twice": {
    window: "7d",
    runs: (runs) => {
      const [last] = runs.live;
      if (!last) return runs;
      const early = {
        ...last,
        id: uuidV5(last.id, "earlier the same day"),
        k: 1,
        passedFirst: 25,
        passedEvery: 25,
        startedAt: new Date(Date.parse(last.startedAt) - 5 * 3_600_000).toISOString(),
      };
      return { ...runs, live: [last, early] };
    },
  },
};

export const INSIGHTS_STATES: readonly InsightsState[] = INSIGHTS.map((state) => ({
  ...state,
  view: VIEWS[state.id],
}));

export const insightsState = (id: string): InsightsState | undefined =>
  INSIGHTS_STATES.find((state) => state.id === id);

/** The page's API over one state's sample. */
export function previewInsightsApi(view: InsightsStateView): InsightsApi {
  const answer = <T>(which: keyof InsightsApi, make: () => T): Promise<T> => {
    const how = view.api?.[which];
    if (how === "pending") return new Promise<T>(() => {});
    if (how === "error") {
      return Promise.reject(new ApiError(500, "INTERNAL", "Something went wrong"));
    }
    return Promise.resolve(make());
  };
  let sample: Sample | undefined;
  return {
    summary: (window) =>
      answer("summary", () => {
        sample ??= view.sample?.() ?? sampleFor(PREVIEW_NOW, ZONE, null);
        const summary = summarize(sample, { window, now: PREVIEW_NOW, zone: ZONE, scope: "demo" });
        return view.edit?.(summary) ?? summary;
      }),
    testRuns: () =>
      answer("testRuns", () => {
        const runs = mockEvalRuns(store);
        return view.runs?.(runs) ?? runs;
      }),
  };
}
