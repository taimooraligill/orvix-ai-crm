import type { GalleryState, IdOf } from "./types";

/** Every state of the Insights page (ADR-0022). */
export const INSIGHTS = [
  // ── The page ──
  {
    id: "week",
    title: "7 days",
    description:
      "The usual page: today striped or hollow, and a gap on a day with too few replies.",
  },
  {
    id: "month",
    title: "30 days",
    description: "The same page over 30 days, against the 30 before.",
  },
  {
    id: "busy",
    title: "Many conversations",
    description: "Numbers over a thousand are grouped as the brand's locale does.",
  },
  {
    id: "business",
    title: "A client's own page",
    description: "In a paying client's deployment the line says whose conversations these are.",
  },
  // ── Little or nothing to count ──
  {
    id: "empty",
    title: "No conversations yet",
    description: "Nobody has talked to the assistant so far: one sentence, one button, the tests.",
  },
  {
    id: "empty-replay",
    title: "Only Replay so far",
    description: "Replay answered, the live assistant never did: a labelled line, and no number.",
  },
  {
    id: "quiet",
    title: "A quiet week",
    description:
      "Nothing in these 7 days, but the 30 days hold something: the date and the way there.",
  },
  {
    id: "quiet-month",
    title: "A quiet month",
    description: "Nothing in 30 days either: the date of the last conversation, and the assistant.",
  },
  {
    id: "quiet-old",
    title: "Quiet for longer than counts are kept",
    description:
      "The last conversation is older than the 62 days kept, so there's no date to give.",
  },
  {
    id: "few",
    title: "Too few replies",
    description: "Under 20 replies there's no slowest 1 in 20, and the page says what it needs.",
  },
  {
    id: "chart-none",
    title: "A chart with nothing to draw",
    description: "No single day has 5 replies: one sentence stands where the lines would.",
  },
  {
    id: "none-booked",
    title: "No showing booked",
    description: "Conversations, but no booking: the sentence says so instead of a zero.",
  },
  {
    id: "none-booked-one",
    title: "One conversation, no showing booked",
    description: "The same sentence for a single conversation.",
  },
  {
    id: "first-days",
    title: "The first days",
    description: "Counting began 4 days ago: the days before are shaded, not zero.",
  },
  {
    id: "first-weeks",
    title: "The first weeks",
    description: "Only a part of the 7 days before was counted, so nothing is compared with it.",
  },
  {
    id: "first-month",
    title: "The first month",
    description: "30 days with counting since 10 days ago: the shaded part says why it's bare.",
  },
  // ── Two requests, each on its own ──
  {
    id: "loading",
    title: "Loading",
    description: "Both on their way: the page's structure stands, at its final height.",
  },
  {
    id: "counts-late",
    title: "Counts late",
    description: "The tests are here, the counts aren't yet.",
  },
  {
    id: "tests-late",
    title: "Tests late",
    description: "The counts are here, the tests aren't yet.",
  },
  {
    id: "counts-failed",
    title: "Counts failed",
    description: "Dashes where numbers would be, one sentence with Try again; the tests stay.",
  },
  {
    id: "tests-failed",
    title: "Tests failed to load",
    description: "Only the tests card says so, with its own Try again.",
  },
  {
    id: "both-failed",
    title: "Both failed",
    description: "Two sentences, each with its own Try again.",
  },
  {
    id: "tests-replay-only",
    title: "No live test run",
    description: "Replay checks ran, a full live run hasn't: the two are never mixed.",
  },
  {
    id: "tests-none",
    title: "No test run at all",
    description: "Before the first run: what will show here, and Replay not checked yet.",
  },
  {
    id: "tests-twice",
    title: "Two runs in one day",
    description:
      "Both have the same date, so each also says its time. The first asked each case once.",
  },
] as const satisfies readonly GalleryState[];

export type InsightsId = IdOf<typeof INSIGHTS>;
