import type { EvalRunsResponse, InsightsSummary, InsightsWindow } from "@orvix-ai-crm/contracts";
import { uuidV5 } from "@orvix-ai-crm/core";
import { ApiError } from "../../api/client";
import type { InsightsApi } from "../../insights/api";
import { mockEvalRuns, sampleFor, summarize } from "../../mocks/insights";
import { type Sample, sampleOf } from "../../mocks/insights-sample";
import { MockStore } from "../../mocks/store";
import { PREVIEW_NOW } from "../chat/fixtures";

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

const noRuns = (runs: EvalRunsResponse): EvalRunsResponse => ({ ...runs, live: [], replay: [] });

export const INSIGHTS_STATES: readonly InsightsState[] = [
  // ── The page ──
  {
    id: "week",
    title: "7 days",
    description:
      "The usual page: today striped or hollow, and a gap on a day with too few replies.",
    view: { window: "7d" },
  },
  {
    id: "month",
    title: "30 days",
    description: "The same page over 30 days, against the 30 before.",
    view: { window: "30d" },
  },
  {
    id: "busy",
    title: "Many conversations",
    description: "Numbers over a thousand are grouped as the brand's locale does.",
    view: { window: "30d", sample: () => sampleOf({ ...KEPT, busy: 14 }) },
  },
  {
    id: "business",
    title: "A client's own page",
    description: "In a paying client's deployment the line says whose conversations these are.",
    view: { window: "7d", edit: (summary) => ({ ...summary, scope: "business" }) },
  },
  // ── Little or nothing to count ──
  {
    id: "empty",
    title: "No conversations yet",
    description: "Nobody has talked to the assistant so far: one sentence, one button, the tests.",
    view: { window: "7d", sample: () => ({ replies: [], bookings: [] }) },
  },
  {
    id: "empty-replay",
    title: "Only Replay so far",
    description: "Replay answered, the live assistant never did: a labelled line, and no number.",
    view: {
      window: "7d",
      sample: () => {
        const { replies } = sampleOf({ ...KEPT, days: 3 });
        return { replies: replies.map((r) => ({ ...r, mode: "replay" as const })), bookings: [] };
      },
    },
  },
  {
    id: "quiet",
    title: "A quiet week",
    description:
      "Nothing in these 7 days, but the 30 days hold something: the date and the way there.",
    view: { window: "7d", sample: () => sampleFor(PREVIEW_NOW, ZONE, "quiet") },
  },
  {
    id: "quiet-month",
    title: "A quiet month",
    description: "Nothing in 30 days either: the date of the last conversation, and the assistant.",
    view: { window: "30d", sample: () => sampleOf({ ...KEPT, open: (_, back) => back >= 41 }) },
  },
  {
    id: "quiet-old",
    title: "Quiet for longer than counts are kept",
    description:
      "The last conversation is older than the 62 days kept, so there's no date to give.",
    view: {
      window: "30d",
      sample: () => ({ replies: [], bookings: [] }),
      edit: (summary) => ({ ...summary, countingSince: "2026-08-03" }),
    },
  },
  {
    id: "few",
    title: "Too few replies",
    description: "Under 20 replies there's no slowest 1 in 20, and the page says what it needs.",
    view: { window: "7d", sample: () => sampleFor(PREVIEW_NOW, ZONE, "few") },
  },
  {
    id: "chart-none",
    title: "A chart with nothing to draw",
    description: "No single day has 5 replies: one sentence stands where the lines would.",
    view: { window: "7d", sample: oneADay },
  },
  {
    id: "first-days",
    title: "The first days",
    description: "Counting began 4 days ago: the days before are shaded, not zero.",
    view: { window: "7d", sample: () => sampleFor(PREVIEW_NOW, ZONE, "first-days") },
  },
  {
    id: "first-weeks",
    title: "The first weeks",
    description: "Only a part of the 7 days before was counted, so nothing is compared with it.",
    view: { window: "7d", sample: () => sampleOf({ ...KEPT, days: 10 }) },
  },
  {
    id: "first-month",
    title: "The first month",
    description: "30 days with counting since 10 days ago: the shaded part says why it's bare.",
    view: { window: "30d", sample: () => sampleOf({ ...KEPT, days: 10 }) },
  },
  // ── Two requests, each on its own ──
  {
    id: "loading",
    title: "Loading",
    description: "Both on their way: the page's structure stands, at its final height.",
    view: { window: "7d", api: { summary: "pending", testRuns: "pending" } },
  },
  {
    id: "counts-late",
    title: "Counts late",
    description: "The tests are here, the counts aren't yet.",
    view: { window: "7d", api: { summary: "pending" } },
  },
  {
    id: "tests-late",
    title: "Tests late",
    description: "The counts are here, the tests aren't yet.",
    view: { window: "7d", api: { testRuns: "pending" } },
  },
  {
    id: "counts-failed",
    title: "Counts failed",
    description: "Dashes where numbers would be, one sentence with Try again; the tests stay.",
    view: { window: "7d", api: { summary: "error" } },
  },
  {
    id: "tests-failed",
    title: "Tests failed to load",
    description: "Only the tests card says so, with its own Try again.",
    view: { window: "7d", api: { testRuns: "error" } },
  },
  {
    id: "both-failed",
    title: "Both failed",
    description: "Two sentences, each with its own Try again.",
    view: { window: "7d", api: { summary: "error", testRuns: "error" } },
  },
  {
    id: "tests-replay-only",
    title: "No live test run",
    description: "Replay checks ran, a full live run hasn't: the two are never mixed.",
    view: { window: "7d", runs: (runs) => ({ ...runs, live: [] }) },
  },
  {
    id: "tests-none",
    title: "No test run at all",
    description: "Before the first run: what will show here, and Replay not checked yet.",
    view: { window: "7d", runs: noRuns },
  },
  {
    id: "tests-twice",
    title: "Two runs in one day",
    description:
      "Both have the same date, so each also says its time. The first asked each case once.",
    view: {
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
  },
];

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
        const summary = summarize(sample, { window, now: PREVIEW_NOW, zone: ZONE });
        return view.edit?.(summary) ?? summary;
      }),
    testRuns: () =>
      answer("testRuns", () => {
        const runs = mockEvalRuns(store);
        return view.runs?.(runs) ?? runs;
      }),
  };
}
