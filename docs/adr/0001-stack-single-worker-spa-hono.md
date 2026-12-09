# ADR-0001: One Cloudflare Worker running a Vite React SPA and a Hono API

- **Status:** Accepted (verified in 0.4, 0.8 and 0.11; 0.11 revised the Worker build: minify with keepNames; **1.7 revised the HTML fallback**: `404-page` with static route shells, see "Revision 2026-12-09")
- **Date:** 2026-12-06
- **Plan step:** 0.0

## Context
The stack must be $0 with no card, work as a white-label template, and give a low-latency streaming UI. Workers Free allows **10 ms of CPU per invocation** and bundle limits. As of 2026-12-06, the docs say 64 MiB uncompressed, 1 s startup, and **no compressed limit**. We keep **3 MiB compressed as our own performance budget** (owner decision R3), checked in 0.11.

## Decision
Use React 19 + Vite + TanStack Router as an SPA, with a prerendered landing page, and a Hono API in **one Worker** using Static Assets, built with `@cloudflare/vite-plugin`. Use the Vercel AI SDK for streaming and tools.

### Revision 2026-12-07 (step 0.8, owner-approved before the spike runs)
- **AI SDK 7** (`ai` 7.1.1). Tool approval is the call-level `toolApproval` option of `streamText`; tool-level `needsApproval` is `@deprecated` in 7.x (U1).
- **Signed approvals (U2):** with `useChat` the client controls the message history, and the AI SDK docs warn that a crafted "approved" response can bypass the human step. We set `experimental_toolApprovalSecret` (HMAC over tool name, call ID and input) and load history server-side in 3.5.
  - **Signing prevents forgery and tampering, not replay.** Mutating production tools must be idempotent: keyed by tool-call ID, with single-use slot tokens (owner note for 3.5).
- **Workers AI adapter:** `createAI` from `agents/models/ai-sdk` replaces the deprecated `workers-ai-provider` (owner decision; it routes `@cf/` models through AI Gateway `default` with `collectLog: false`; ledger).

### Revision 2026-12-08 (step 0.11, owner-approved before the spike runs)
- **Budgets:**
  - Own budgets: **3 MiB gzip** (R3) and **400 ms startup** on the local profile. 400 ms is an initial gate, adjusted after Spike F's local vs Cloudflare ratio and the first CI run.
  - Platform limits: **64 MiB** uncompressed and **1 s** startup.
- **Enforcement:**
  - `pnpm check:bundle` (`apps/platform/scripts/check-bundle-size.ts`, `turbo run check:bundle`) runs in CI and before every `wrangler deploy` (U8, U9).
  - It measures the exact upload produced by `wrangler deploy --dry-run --outfile`, and startup from `wrangler check startup` profiles (U2, U3).
- **Production build finding:** the Vite plugin builds the Worker as an unminified `ssr` environment. Earlier spike sizes came from Wrangler's esbuild, which is a different bundler, so Spike F rebuilds through the production pipeline (U1).
- **Decisions by pre-set rules (results in Verification, 0.11):**
  - **Minify (U4):** adopt it if it reduces gzip size or Cloudflare startup and stack traces still map to `.ts` sources.
  - **Lazy-load the agent stack in `ChatAgentDO` (U5):** adopt it only for at least a 25% startup cut.

### Revision 2026-12-09 (step 1.7, owner-approved D2; details in ADR-0017 "Revision 1.7")
- **HTML fallback:** `assets.not_found_handling` moves from `single-page-application` to **`404-page`**. The SPA fallback answers every unmatched path with the root `index.html`, which from 1.7 holds the prerendered landing page, so deep links into `/app/*` would paint it first.
- The build writes the un-prerendered SPA shell (with `noindex`) once per static route (`app.html`, `app/<page>.html`) and as `404.html`. Unknown paths get the nearest `404.html` with HTTP 404, and the client renders the right 404 page. `run_worker_first: ["/api/*"]` is unchanged.
- HTML is still served by Static Assets with no Worker invocation (navigation requests skip the Worker since the 2025-04-01 compatibility date). If the 1.7 probe fails, the fallback is a Worker-served shell for unmatched navigations.
- **Verified in 1.7 (2026-12-09, `vite preview` on workerd):** `/` 200 (prerendered); `/app`, `/app/pipeline` 200 (shells); trailing-slash and `.html` forms 307 to the clean path; `/app/<unknown>` and `/<unknown>` 404 with the shell; `/api/nope` 404 JSON problem even with navigation headers. Dev (`vite`) keeps the SPA fallback through the plugin's `config` option, since no shells exist there. Re-check live on the next deploy.

## Alternatives considered
| Option | Why not |
|---|---|
| Next.js via OpenNext | Much larger bundle and slower startup against our own 3 MiB gzip / 400 ms budgets (the platform has had no compressed limit since 2026-09-04, only 64 MiB and 1 s); SSR CPU per request; heavier framework coupling |
| TanStack Start | SSR on every request eats the 10 ms budget; thinner Workers track record. Revisit for v2 |
| Cloudflare Pages + Functions | Legacy path; Workers + Static Assets is the current recommendation |

## Consequences
- **Positive:** smallest bundle, no SSR CPU, and Hono is portable across hosts (Node, Bun, Vercel). Typed RPC through `hono/client`.
- **Negative:** SEO relies on a prerendered landing page; app routes are client-rendered (acceptable, since admin pages aren't indexed).

## Verification
- **0.4 (2026-12-06): PASS.** The hello Worker is deployed to `https://orvix-ai-crm.taimoorali.workers.dev` (version `5b30dabc-fbd9-44ab-a5a2-bec8b5f718ce`) with Cloudflare Vite plugin **1.72.1 (v1)**, Wrangler 4.171.0, Vite 8.4.1, Hono 4.13.23, and React 19.3.1.
  - `wrangler.jsonc` uses `assets.not_found_handling: "single-page-application"` and `assets.run_worker_first: ["/api/*"]`.
  - Live checks: `/api/health` returns 200 JSON `{"ok":true}`; `/` and the deep link `/app/pipeline` return 200 `text/html` (SPA fallback); `/api/nope` returns a 404 JSON `{"error":"not_found"}`, **including with browser navigation headers**, so `/api/*` always reaches the Worker.
  - The same checks passed first under local `vite preview` (workerd).
  - Size: Worker 62.75 kB (17.09 kB gzip); upload 61.28 KiB (16.61 KiB gzip); startup time 1 ms. Client JS 219 kB (68.6 kB gzip).
  - Deploys go only through `pnpm deploy:platform` (`vite build && wrangler deploy`, so the build is always fresh), which hits the `pnpm deploy:*` ask rule.
  - Env types come from `wrangler types --env-interface CloudflareBindings` (a git-ignored output of the turbo `cf-typegen` task, run before `typecheck`).
- **0.8 (2026-12-07): PASS, with the agent loop moved into a Durable Object (ADR-0010).** AI SDK 7 streaming with tools and signed approvals works on Workers.
  - **Versions:** `ai` 7.1.1, `@ai-sdk/google` 4.0.133, `@ai-sdk/groq` 4.0.91, `agents` 0.35.0 (`createAI`), `zod` 4.6.7, Wrangler 4.171.0.
  - **Working API names:**
    - `streamText({ model, system, messages, tools, toolApproval, experimental_toolApprovalSecret, stopWhen: isStepCount(4), maxOutputTokens: 600, maxRetries: 0, timeout: { firstChunkMs }, abortSignal, providerOptions })`;
    - `tool({ description, inputSchema, execute(input, { toolCallId }) })`;
    - `toolApproval: { check_availability: "not-applicable", book_slot: { type: "user-approval", reason } }`;
    - `result.toUIMessageStream({ sendReasoning, onError })`, `createUIMessageStream({ execute: ({ writer }) => … })`, `createUIMessageStreamResponse({ stream })`;
    - `result.steps` (`usage.outputTokenDetails.reasoningTokens`, `performance.timeToFirstOutputMs`), `result.responseMessages`;
    - `createProviderRegistry({ google, groq, "workers-ai": createAI({ binding, collectLog: false }) }).languageModel("provider:modelId")`.
  - **UI stream parts:** `tool-input-available`, `tool-approval-request` (with `signature`), `tool-output-available`, `tool-output-denied`, `error`, `abort`. Approvals go back as model messages `{ role: "tool", content: [{ type: "tool-approval-response", approvalId, approved }] }`.
  - **Approval security:** a tampered approval gives `AI_InvalidToolApprovalSignatureError` (terminal). A denied approval gives `tool-output-denied`, and the model doesn't retry (system-prompt rule). Signing doesn't stop replay, so the booking tool is idempotent per `toolCallId` (`/selftest`: a repeated call returns the same booking).
  - **Persistence gap found (for 3.5):** after an approval, the approved tool runs **before** the follow-up model call. If that model hop then fails, the tool result was buffered and discarded, and a fail-over re-runs the tool. 3.5 must persist approved tool results immediately and fail over only the follow-up reply.
  - **CPU (tail):** the tool loop in the stateless Worker used 18–284 ms per request (over the 10 ms Free cap), so it runs in a SQLite DO. The outer Worker stays at 0–1 ms (ADR-0010).
  - **Size and startup** (`orvix-spike-ai`): upload 2,135–2,138 KiB / gzip 383–384 KiB unminified (minified 1,160.93 / 285.63 KiB); Wrangler-reported startup 52–100 ms. Platform limits: 64 MiB uncompressed and 1 s startup, with no compressed limit; 3 MiB compressed stays our own budget (R3).
- **0.11 (2026-12-08): PASS.** A production-shaped Worker (Hono, `better-auth/minimal`, Drizzle + postgres.js, zod 4, AI SDK 7 with `@ai-sdk/google`, `@ai-sdk/groq` and `createAI`, `ChatAgentDO`, `TenantHub`) built through Vite and the plugin, deployed as `orvix-spike-bundle` (7 uploads).
  - **Sizes (upload raw / gzip):** unminified 2,706.24 / 617.50 KiB; minified 1,314.87 / 360.78; **minified with keepNames 1,461.43 / 379.89 KiB (adopted)**; Wrangler's esbuild of the same sources 3,524.32 / 655.96. At most about 20% of the 3 MiB budget and 4% of 64 MiB.
  - **Cloudflare `startup_time_ms`:** unminified 114 / 192 ms (median 153); minified 85 / 82; minified + lazy agent stack 102 / 68 (median 85); **keepNames 71 ms**. Local profile medians: 135.5, 123.7, 87.9 and 126.7 ms.
  - **Decision: minify the Worker with keepNames.** Minifying cut gzip 42% and startup 45%. Tail stack traces map to `.ts` file:line either way, but plain mangling showed mangled names shifted one frame down (`hJ` at `src/probe.ts:17`, `throwSpikeError` at `src/index.ts:98`); keepNames restored `throwSpikeError` / `Object.fetch` for +5% gzip. `apps/platform/vite.config.ts` sets it through `cloudflare({ viteEnvironment: { name: "worker" } })` and `environments.worker.build`, so it doesn't depend on the Worker's name and the client keeps Vite's default minifier. The hello Worker went from 61.28 / 16.61 to 21.83 / 8.34 KiB.
  - **Decision: static imports.** Lazy-loading the agent stack inside `ChatAgentDO` gave no startup gain on Cloudflare (85 vs 83.5 ms; the bar was −25%), although the local profile predicted −29%. The lazy chunk did resolve live (24 ms of DO CPU on first load).
  - **Cold requests:** 2–6 ms CPU on the first request of a new version, 0 ms warm, with 68–192 ms startup, so startup isn't charged to the 10 ms request CPU.
  - **Bundle make-up:** no duplicate versions; largest are `@ai-sdk/google`, `ai`, `better-auth` (+ core), zod, `@ai-sdk/provider-utils` and `@ai-sdk/gateway` (135 KiB unminified, pulled in by `ai` although we don't use it).
  - **Runtime `Error.stack` isn't remapped;** only tail and Workers Logs exceptions are. Stored errors keep `err.message` plus a code.
  - **Gate:** `pnpm check:bundle` (U2, U3, U6, U8, U9) matched Wrangler's sizes in all 11 runs and runs in CI and before every deploy. First CI run (`47927279721`, `ubuntu-latest`): green, `check:bundle` 11 s, hello Worker 21.83 / 8.34 KiB, local startup median 12.0 ms. `orvix-spike-bundle` was deleted after the results. Results (`spikes/bundle/results/`) are in the local archive bundle `~/orvix-archive/spike-phase0-2026-12-08.bundle` (0.12; never pushed). The raw tail captures were never committed and were discarded in 0.12.
- **0.12 (2026-12-08): production redeployed** through `pnpm deploy:platform`, so the live Worker is `main`'s minified keepNames build and the pre-deploy `check:bundle` ran in the real deploy path for the first time (PASS: 21.83 / 8.34 KiB, matching Wrangler; local startup median 15.3 ms). Version `0349abf8-d56c-4741-805c-7e304326d6b4`; Cloudflare `startup_time_ms` **1 ms**. The 0.4 live checks passed again: `/api/health` 200 `{"ok":true}`, `/` and `/app/pipeline` 200 HTML, `/api/nope` 404 JSON with and without navigation headers.
