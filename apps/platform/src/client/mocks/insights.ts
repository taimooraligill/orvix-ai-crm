import type { EvalRunsResponse, InsightsSummary } from "@orvix-ai-crm/contracts";
import { TOOL_NAMES } from "@orvix-ai-crm/contracts/values";
import { localDateOf } from "@orvix-ai-crm/core";
import { MOCK_GIT_SHA } from "./chat-stream";
import type { MockStore } from "./store";

/**
 * Preview-only telemetry for the Insights page (1.12). These numbers are invented for layout
 * work: every model is named `mock: …`, every eval run is a Replay run on the placeholder SHA
 * `0000000`, and the preview UI shows a "Mock data" pill. Production reads `agent_events`,
 * `usage_counters` and `eval_runs` (3.11); model IDs come only from env/config, never from here.
 */

const DAY = 86_400_000;
const WINDOW_DAYS = { "24h": 1, "7d": 7, "30d": 30 } as const;

export function mockInsights(store: MockStore, window: keyof typeof WINDOW_DAYS): InsightsSummary {
  const now = store.now();
  const zone = store.config.booking.timezone;
  const days = WINDOW_DAYS[window];
  const daily = Array.from({ length: days }, (_, n) => {
    const i = days - 1 - n;
    return {
      day: localDateOf(now - i * DAY, zone),
      conversations: 6 + ((i * 7 + 3) % 11),
      p95LatencyMs: 2300 + ((i * 137) % 900),
    };
  });
  const conversations = daily.reduce((sum, d) => sum + d.conversations, 0);
  const mix = [
    ["Gemini", "mock: primary", 0.71],
    ["Gemini", "mock: second", 0.12],
    ["Groq", "mock: fallback", 0.11],
    ["Workers AI", "mock: last resort", 0.04],
    ["Replay", "mock: recorded", 0.02],
  ] as const;
  const requests = conversations * 4;
  return {
    window,
    generatedAt: store.iso(now),
    conversations,
    latencyMs: { p50: 1180, p95: 2650 },
    ttftMs: { p50: 820, p95: 1490 },
    tokensPerConversation: { p50: 2100, p95: 4300 },
    providerMix: mix.map(([provider, model, share]) => ({
      provider,
      model,
      requests: Math.round(requests * share),
      share,
    })),
    toolSuccess: TOOL_NAMES.map((tool, i) => ({
      tool,
      calls: Math.max(1, Math.round(conversations * (1.4 - i * 0.2))),
      successRate: 0.97 - i * 0.01,
    })),
    daily,
  };
}

export function mockEvalRuns(store: MockStore): EvalRunsResponse {
  const now = store.now();
  return {
    runs: Array.from({ length: 8 }, (_, i) => ({
      id: crypto.randomUUID(),
      gitSha: MOCK_GIT_SHA,
      mode: "replay" as const,
      provider: "Replay",
      model: "mock: recorded",
      k: 3,
      passRate: Math.min(1, 0.86 + i * 0.01),
      passAllK: Math.min(1, 0.78 + i * 0.015),
      p50Ms: 1200 - i * 20,
      p95Ms: 2800 - i * 40,
      tokens: 41_000 + i * 900,
      startedAt: store.iso(now - (7 - i) * 7 * DAY),
    })).reverse(),
  };
}
