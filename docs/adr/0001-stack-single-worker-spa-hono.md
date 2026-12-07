# ADR-0001: One Cloudflare Worker running a Vite React SPA and a Hono API

- **Status:** Accepted (0.4 and 0.8 verified; 0.11 pending)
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
- **Decisions by pre-set rules (results below):**
  - **Minify (U4):** adopt it if it reduces gzip size or Cloudflare startup and stack traces still map to `.ts` sources.
  - **Lazy-load the agent stack in `ChatAgentDO` (U5):** adopt it only for at least a 25% startup cut.

## Alternatives considered
| Option | Why not |
|---|---|
| Next.js via OpenNext | Bundle often exceeds the Free size limit; SSR CPU per request; heavier framework coupling |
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
- 0.11: bundle size and startup measured (pending).
