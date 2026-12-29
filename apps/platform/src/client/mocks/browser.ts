import { ENDPOINTS, type EndpointId, type ErrorCode } from "@orvix-ai-crm/contracts";
import { ERROR_CODES } from "@orvix-ai-crm/contracts/values";
import { setupWorker } from "msw/browser";
import { createHandlers } from "./handlers";
import { imageCacheHandlers } from "./image-cache";
import { INSIGHTS_SCENARIOS, type InsightsScenario } from "./insights";
import {
  CHAT_SCENARIOS,
  type ChatScenario,
  DOCS_SCENARIOS,
  type DocsScenario,
  LIVE_SCENARIOS,
  type LiveScenario,
  MockStore,
} from "./store";

/**
 * MSW in the browser (ADR-0017 U3): dev and `ORVIX_PREVIEW=1` builds only (`main.tsx` imports this
 * behind `__ORVIX_PREVIEW__`; `check:bundle` fails if MSW reaches a production build). The service
 * worker comes from `msw/vite` in `worker-only` mode. An `/api/*` request without a handler is a
 * console error, so the gate notices it.
 *
 * `?mock=<endpoint>:<CODE>` on the first page load forces a declared problem (for example
 * `?mock=session.me:INTERNAL`), so error states can be reviewed; `?chat=<scenario>` turns on a
 * one-off chat situation (`store.ts`, 1.8b: `slow`, `error`, `slot-taken` …); `?live=demo` or
 * `?live=reconnect` plays a realtime scenario (1.9b), and `?live=calendar` books, moves and cancels
 * showings as someone else would (1.11a), while `?live=availability` changes hours and time off
 * (1.11b); `?docs=indexing` keeps a saved document "Indexing…" for a
 * few seconds, and `?docs=elsewhere` saves a change to an open document as another tab would
 * (1.10b); `?insights=empty`, `quiet`, `first-days` or `few` shows Insights with less to count (1.12);
 * `?latency=<ms>` delays every API answer (1.11a, gate checks). Unsplash covers come from
 * the review build's local cache when it has one (`image-cache.ts`, ADR-0018 D6).
 */
export async function startMocks(): Promise<void> {
  const store = new MockStore();
  const scenario = new URLSearchParams(location.search).get("mock");
  const [endpoint, code] = scenario?.split(":") ?? [];
  if (
    endpoint &&
    code &&
    Object.hasOwn(ENDPOINTS, endpoint) &&
    (ERROR_CODES as readonly string[]).includes(code)
  ) {
    store.force(endpoint as EndpointId, code as ErrorCode);
  }
  const chat = new URLSearchParams(location.search).get("chat");
  if (chat && (CHAT_SCENARIOS as readonly string[]).includes(chat)) {
    store.scenario = chat as ChatScenario;
  }
  const live = new URLSearchParams(location.search).get("live");
  if (live && (LIVE_SCENARIOS as readonly string[]).includes(live)) {
    store.live = live as LiveScenario;
  }
  const docs = new URLSearchParams(location.search).get("docs");
  if (docs && (DOCS_SCENARIOS as readonly string[]).includes(docs)) {
    store.docs = docs as DocsScenario;
  }
  const insights = new URLSearchParams(location.search).get("insights");
  if (insights && (INSIGHTS_SCENARIOS as readonly string[]).includes(insights)) {
    store.insights = insights as InsightsScenario;
  }
  // `?latency=<ms>` (1.11a): every API answer waits up to 2 s, for the gate's layout-shift checks.
  const latency = Number(new URLSearchParams(location.search).get("latency"));
  const latencyMs = Number.isInteger(latency) && latency > 0 ? Math.min(latency, 2000) : 0;
  const worker = setupWorker(
    ...createHandlers(store, { delayMs: 30, latencyMs }),
    ...imageCacheHandlers,
  );
  await worker.start({
    quiet: true,
    onUnhandledFrame({ frame, defaults }) {
      const request = (frame.data as { request?: Request } | undefined)?.request;
      if (!request) return;
      const url = new URL(request.url);
      if (url.origin === location.origin && url.pathname.startsWith("/api/")) defaults.error();
    },
  });
}
