import { ENDPOINTS, type EndpointId, type ErrorCode } from "@orvix-ai-crm/contracts";
import { ERROR_CODES } from "@orvix-ai-crm/contracts/values";
import { setupWorker } from "msw/browser";
import { createHandlers } from "./handlers";
import { imageCacheHandlers } from "./image-cache";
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
 * `?live=reconnect` plays a realtime scenario (1.9b); `?docs=indexing` keeps a saved document
 * "Indexing…" for a few seconds (1.10b). Unsplash covers come from the
 * review build's local cache when it has one (`image-cache.ts`, ADR-0018 D6).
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
  const worker = setupWorker(...createHandlers(store, { delayMs: 30 }), ...imageCacheHandlers);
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
