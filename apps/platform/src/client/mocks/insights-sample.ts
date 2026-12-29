import type { ToolName } from "@orvix-ai-crm/contracts";
import { addDays, dayBoundsMs, localDateOf, weekdayOf } from "@orvix-ai-crm/core";

/**
 * The generated Insights sample (ADR-0015 "Revision 1.12", ADR-0022 §22): one list of what the server
 * would keep (a reply, its tool calls, a booking), from which `insights.ts` counts every number on
 * the page, so two of them can't disagree. Each day is drawn from its own date, so it stays the same
 * while the window moves over it, on every reload and machine.
 */

export interface SampleReply {
  at: number;
  /** The server's random conversation number (ADR-0022 §3). */
  conversation: string;
  mode: "live" | "replay";
  outcome: "finished" | "stopped" | "failed";
  /** Index into `SAMPLE_MODELS`. */
  model: number;
  firstWordsMs: number;
  replyMs: number;
  tokens: number;
  tools: { tool: ToolName; outcome: "worked" | "failed" | "declined" }[];
}

export interface SampleBooking {
  at: number;
  conversation: string;
  /** By the assistant, or picked by the visitor from the times it offered. */
  how: "byAssistant" | "picked";
}

export interface Sample {
  replies: SampleReply[];
  bookings: SampleBooking[];
}

/** Placeholder models: real IDs come only from env and config, never from here. */
export const SAMPLE_MODELS = [
  { provider: "Gemini", model: "sample: first choice" },
  { provider: "Gemini", model: "sample: second choice" },
  { provider: "Groq", model: "sample: third choice" },
  { provider: "Workers AI", model: "sample: last resort" },
] as const;

/** A small seeded generator (mulberry32 over an FNV-1a hash of the seed). */
function randomFrom(seed: string): () => number {
  let state = 2_166_136_261;
  for (const char of seed) state = Math.imul(state ^ char.charCodeAt(0), 16_777_619);
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

const HOUR = 3_600_000;
/** A quiet demo: busier in the week than at its ends. */
const TALKS = { mon: 9, tue: 11, wed: 10, thu: 12, fri: 9, sat: 6, sun: 5 } as const;

export interface SampleOptions {
  now: number;
  zone: string;
  /** How many days back it goes, today included. */
  days: number;
  /** Conversations on a usual day, against the default. */
  busy?: number;
  /** Leaves out the days for which this is false. */
  open?: (day: string, back: number) => boolean;
}

export function sampleOf({ now, zone, days, busy = 1, open = () => true }: SampleOptions): Sample {
  const today = localDateOf(now, zone);
  const sample: Sample = { replies: [], bookings: [] };
  for (let back = days - 1; back >= 0; back--) {
    const day = addDays(today, -back);
    if (open(day, back)) addDay(sample, day, dayBoundsMs(day, zone)[0], busy);
  }
  const past = <T extends { at: number }>(rows: T[]) =>
    rows.filter((row) => row.at <= now).sort((a, b) => a.at - b.at);
  return { replies: past(sample.replies), bookings: past(sample.bookings) };
}

function addDay(sample: Sample, day: string, start: number, busy: number): void {
  const r = randomFrom(`insights ${day}`);
  const talks = Math.max(1, Math.round(TALKS[weekdayOf(day)] * busy * (0.7 + r() * 0.6)));
  for (let c = 0; c < talks; c++) {
    const conversation = `${day} ${c}`;
    const begin = start + (8 + r() * 13.5) * HOUR;
    const mode = r() < 0.04 ? "replay" : "live";
    const turns = 2 + Math.floor(r() * 4);
    const books = mode === "live" && r() < 0.29;
    const picks = r() < 0.35;
    const breaks = r();
    for (let t = 0; t < turns; t++) {
      const last = t === turns - 1;
      const at = Math.round(begin + t * (40_000 + r() * 60_000));
      const backup = r() < 0.12;
      const slow = r() < 0.05 ? 1.7 : 1;
      const swing = Math.exp((r() + r() + r() - 1.5) * 0.85) * slow;
      const firstWordsMs = Math.round((backup ? 1050 : 760) * swing);
      const tools: SampleReply["tools"] = [];
      const call = (tool: ToolName, failure: number) =>
        tools.push({ tool, outcome: r() < failure ? "failed" : "worked" });
      if (r() < 0.62) call(r() < 0.45 ? "search_catalog" : "search_knowledge_base", 0.006);
      if (books ? t === turns - 2 : r() < 0.1) call("check_availability", 0.004);
      if (last && books && !picks) tools.push({ tool: "book_appointment", outcome: "worked" });
      else if (last && !books && r() < 0.05) {
        tools.push({ tool: "book_appointment", outcome: "declined" });
      } else if (last && r() < 0.02) call("reschedule_booking", 0);
      const outcome = !last
        ? "finished"
        : breaks < 0.02
          ? "failed"
          : breaks < 0.05
            ? "stopped"
            : "finished";
      const choice = r();
      sample.replies.push({
        at,
        conversation,
        mode,
        outcome: books || mode === "replay" ? "finished" : outcome,
        model: !backup ? 0 : choice < 0.25 ? 1 : choice < 0.85 ? 2 : 3,
        firstWordsMs,
        replyMs: firstWordsMs + Math.round((700 + r() * 1500) * (0.8 + swing * 0.35)),
        tokens: Math.round(620 + r() * 720),
        tools,
      });
      if (last && books) {
        sample.bookings.push({
          at: at + 20_000,
          conversation,
          how: picks ? "picked" : "byAssistant",
        });
      }
    }
  }
}
