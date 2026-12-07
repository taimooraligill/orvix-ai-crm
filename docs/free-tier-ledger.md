# Free-tier ledger

> Every external service and limit the project depends on must be listed here **before** it's used. Each row needs a source, the date it was checked, and a status.
> **Statuses:**
> - `VERIFIED`: confirmed in our own account (owner check), a test call, or a spike.
> - `DOC-REPORTED`: read from official docs, but not yet observed in our account. Treat it as true, but re-check it in the step named.
> - `UNVERIFIED`: an assumption; must be confirmed before use.
> - `BLOCKER`: requires a card or breaks a constraint. Not used.
>
> **How the 0.3 verify rule applies** (owner-approved 2026-12-06):
> - Every row is `VERIFIED` or `BLOCKER`, **or** it names the step that verifies it (`→ 0.x`). Rows that depend on a live Worker or binding are checked by spikes 0.4–0.11.
> - Rows that quote terms, policy, or pricing text are marked **`(… text; final)`**. The dated official source is the evidence, and no spike can verify them further. Re-read them if the vendor's terms change.

Hard rules: **$0 a month, no credit card, commercial use allowed, no auto-pause outage.**
Owner checks are dated 2026-12-06 (step 0.3) unless noted otherwise.

## Cloudflare (Workers Free)

Account: an existing free account with no payment method attached; no card was asked for. Subdomain: `taimoorali.workers.dev`.

| Item | Limit / fact | Status | Source | Checked |
|---|---|---|---|---|
| Worker requests | 100,000/day, resetting at 00:00 UTC; over the limit returns Error 1027 | VERIFIED (dashboard shows `0 / 100,000`) | [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) | 2026-12-06 |
| Observability events | 200,000/day | VERIFIED (dashboard shows `0 / 200,000`) | owner dashboard | 2026-12-06 |
| Worker CPU | 10 ms per HTTP request and per Cron Trigger (Free); network and DB waits don't count | VERIFIED (0.6: enforced; bursts over 10 ms were tolerated at first, then killed with Error 1102 `exceededCpu`). **0.8: the AI SDK tool loop costs 18–284 ms per request in the stateless Worker** (about 15–18 ms fixed per two-step turn + 0.5–1 ms per stream chunk), so it runs in a Durable Object (ADR-0010); the outer Worker forwarding to it uses 0–1 ms | Workers limits; [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/) | 2026-12-07 |
| Worker size | **64 MiB uncompressed. "There is no compressed size limit."** Startup time limit is 1 s. Our own budget: **3 MiB compressed** (R3, measured in 0.11); Cloudflare's old 3 MiB compressed cap no longer applies. **Observed in 0.4:** upload 61.28 KiB (16.61 KiB gzip), startup 1 ms. **Observed in 0.8 (AI spike, AI SDK + providers + `agents`):** upload 2,135–2,138 KiB (gzip 383–384 KiB) unminified, minified 1,160.93 KiB (gzip 285.63 KiB); startup **52–100 ms**, so keep an eye on startup in 0.11 | DOC-REPORTED (→ 0.11) | Workers limits (updated 2026-11-25) | 2026-12-07 |
| Node.js compatibility | Compatibility dates on or after 2026-08-04 enable `nodejs_compat` (+ v2) **by default**; no flag needed. postgres.js uses its `workerd` export (`cloudflare:sockets`) | VERIFIED (0.7 spike, no flags) | [Node.js compatibility](https://developers.cloudflare.com/workers/runtime-apis/nodejs/) | 2026-12-07 |
| DB-route CPU (0.7 baseline) | postgres.js over Hyperdrive: p50 3 ms, p95 8 ms, max 14 ms (42 requests; v3 max 7 ms) | VERIFIED (`wrangler tail`) | ADR-0002 | 2026-12-07 |
| Subrequests | 50 per invocation (Free); 1,000 to internal Cloudflare services | DOC-REPORTED (0.8: a chat turn makes one provider fetch per model step, at most 4 steps, plus one per failed hop; Workers AI goes through the binding. Not counted directly; re-check in 3.5 with retrieval and DB calls) | Workers limits | 2026-12-07 |
| Cron Triggers | 5 per account (Free) | DOC-REPORTED (→ 2.10, first cron) | Workers limits | 2026-12-06 |
| Static assets | requests are free and unlimited; 20,000 files per Worker version; 25 MiB per file | VERIFIED (0.4: SPA assets served live from workers.dev) | Workers pricing + limits | 2026-12-06 |
| Hyperdrive | on Free: 100,000 queries/day (cached and uncached; resets 00:00 UTC); about 20 origin connections per config; 10 configs per account; 60 s maximum query time. No card prompt (Create Connection modal opens) | VERIFIED (dashboard shows `0 / 100,000`; **0.7 spike: binding, transactions and `23P01` work live**) | [Hyperdrive pricing](https://developers.cloudflare.com/hyperdrive/platform/pricing/), [Hyperdrive limits](https://developers.cloudflare.com/hyperdrive/platform/limits/) | 2026-12-06 |
| Durable Objects | Free accounts get only the **SQLite backend**: 100,000 requests/day; 13,000 GB-s/day; 5M rows read/day; 100k rows written/day; 5 GB total storage. Over a limit, the operation errors. Per-object storage conflicts between pages (1 GB vs 10 GB). Use the WebSocket Hibernation API. **CPU per invocation:** the DO limits page says 30 s (Free column), the DO FAQ says the same as Workers; **0.8 measured up to 282 ms per DO invocation with every event `ok` and no Error 1102**. Placement is fixed when an ID is first created: unhinted from Pakistan landed in HKG; `locationHint` `enam` → ORD, `weur` → LHR, `apac` → HKG | VERIFIED (0.8: SQLite DO via `new_sqlite_classes`, no card prompt, SQLite reads and writes, CPU above) / DOC-REPORTED quotas; WebSocket Hibernation → 0.10 | [DO pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/), [DO limits](https://developers.cloudflare.com/durable-objects/platform/limits/), [DO FAQ](https://developers.cloudflare.com/durable-objects/reference/faq) | 2026-12-07 |
| Rate Limiting binding | GA; `ratelimits` config (`namespace_id`, `simple.limit`, `simple.period` of 10 or 60); needs Wrangler ≥ 4.36.0. **The docs don't say whether Free plans get it** | UNVERIFIED (0.10) | [Rate Limiting binding](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/) | 2026-12-06 |
| Workers AI | **10,000 neurons/day** free; past that, requests error (more needs Workers Paid). Some models need a paid billing method (Kimi, GLM-5.x, DeepSeek-v4, Inkling); don't use those. The page opened with no card prompt | VERIFIED (no card) / DOC-REPORTED (quota) | [Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/) | 2026-12-06 |
| bge-m3 (`@cf/baai/bge-m3`) | about 1,075 neurons per M input tokens (the model page says $0.0118/M, the pricing page $0.012/M); 60,000-token context (page). **Output dimensions aren't listed on the page** (upstream: 1024). Input `{ text }` or `{ query, contexts }`; no query/document prefixes. **0.9 bake-off contender** (U1) | DOC-REPORTED; dimensions UNVERIFIED (→ 0.9) | [bge-m3](https://developers.cloudflare.com/workers-ai/models/bge-m3/), [pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/) (modified 2026-11-18) | 2026-12-07 |
| EmbeddingGemma 2 (`@cf/google/embeddinggemma-2`) | **154 neurons per M input tokens** ($0.0017/M), 7× cheaper than bge-m3. Native **768** dimensions; request `dimensions` 128/256/512/768 ("queries and documents must use the same size"). 8,192-token context shared by all content in one input. OpenAI-shaped I/O: `{ input: string[] }` → `{ data: [{ embedding }], usage: { prompt_tokens } }` (`createAI` 0.35.0 special-cases this id). Asymmetric prompts: queries `task: search result \| query: …`, documents `title: … \| text: …` (`title: none` without a title). Multimodal (image/video/audio as base64 data URIs). Zero data retention: yes. Released on Workers AI 2026-11-12. **0.9 bake-off default** (U1) | DOC-REPORTED (→ 0.9) | [changelog](https://developers.cloudflare.com/changelog/post/2026-11-12-embeddinggemma-2-workers-ai/), [model page](https://developers.cloudflare.com/workers-ai/models/embeddinggemma-2/), [model card](https://gemma.ai/models/embeddinggemma/model-card-v2/), pricing | 2026-12-07 |
| Qwen3 Embedding 0.6B (`@cf/qwen/qwen3-embedding-0.6b`) | 1,075 neurons per M input tokens ($0.0118/M page, $0.012/M pricing); 8,192-token context. Dimensions not on the page (upstream: up to 1024, MRL 32–1024). Input fields `text` \| `queries` + `instruction` (default "Given a web search query, retrieve relevant passages that answer the query") \| `documents`. `createAI` sends `{ text }` only, so the instruction path needs raw `env.AI.run`. **0.9 bake-off contender** (U1) | DOC-REPORTED (→ 0.9) | [model page](https://developers.cloudflare.com/workers-ai/models/qwen3-embedding-0.6b/), [upstream card](https://huggingface.co/Qwen/Qwen3-Embedding-0.6B), pricing | 2026-12-07 |
| EmbeddingGemma 300m (`@cf/google/embeddinggemma-300m`) | Beta; the page says **"Deprecated 11/20/2026"**; not on the pricing page | not used (deprecated) | [model page](https://developers.cloudflare.com/workers-ai/models/embeddinggemma-300m/) | 2026-12-07 |
| Gemini embeddings (`gemini-embedding-001`, `gemini-embedding-2`) | **Rejected (U8, 0.9):** (1) the free tier can't serve EEA/CH/UK users, and the query embedding must use the index's model for every visitor, so there's no fallback; (2) caller-location 400s (0.8 HKG finding) would break Worker-side query embedding by visitor colo; (3) free-tier inputs, including guest uploads, may be used for training. Docs: `gemini-embedding-2` defaults to 3,072 dimensions (128–3,072) and normalizes truncated output itself; `001` needs manual normalization below 3,072. Free quota for `001` (100 RPM / 30K TPM / 1K RPD) is forum-reported only | not used (rejected, ADR-0004) | [Gemini embeddings](https://aistudio.google.com/docs/embeddings); [forum](https://discuss.ai.google.dev/t/gemini-embedding-free-tier-documentation/112553); terms row below | 2026-12-07 |
| Last-resort LLM `@cf/zai-org/glm-4.7-flash` | 5,500 input / 36,400 output neurons per M tokens. Cloudflare recommends it for fast tool calling. Estimate: about 27 neurons per turn (3k in, 300 out), so the free allowance covers a few hundred turns/day. **0.8:** tool calling works with `providerOptions.cloudflare.reasoningEffort: "low"` (request-1 tool behaviour 8/10; full pass 5/10, every miss a first chunk over 4 s on a step). At the default effort or `off` it timed out (over 5.5 s). It streams many reasoning chunks (160–265 per turn), so 120–282 ms of DO CPU | VERIFIED (0.8, via `createAI`) | Workers AI pricing; [Workers AI changelog](https://developers.cloudflare.com/workers-ai/changelog) | 2026-12-07 |
| Workers AI adapter for the AI SDK | `workers-ai-provider` (4.0.1) is **deprecated and feature-frozen**; Cloudflare's replacement is `createAI` from `agents/models/ai-sdk` (`agents` 0.35.0, a full AI SDK `ProviderV4`). `createAI` always calls `env.AI.run(model, input, { gateway: { id: "default" } })`, so **every Workers AI call goes through AI Gateway** (next row). Per-call GLM reasoning: `providerOptions.cloudflare.reasoningEffort` (`"low" \| "medium" \| "high" \| null`). Owner chose `createAI` (2026-12-07) | VERIFIED (0.8: live GLM calls through the `AI` binding) | [createAI changelog](https://developers.cloudflare.com/changelog/post/2026-10-21-createai/), [AI SDK provider docs](https://developers.cloudflare.com/agents/models/ai-sdk/) | 2026-12-07 |
| AI Gateway | "available to use on all plans"; core features (analytics, caching, rate limiting) are free. Free: **10 gateways per account**. Our first gateway (`default`) was created on 2026-12-07, after 2026-09-24, so its logs follow **Workers Logs limits and pricing**, not the legacy 100,000 stored-logs cap (owner note). Only Unified Billing credits need a card; we don't use Unified Billing (Workers AI runs through our own `AI` binding). `createAI` routes every `@cf/` call through gateway `default`, auto-created on first use. We set **`collectLog: false`**, so prompts and responses aren't stored in gateway logs | VERIFIED (0.8: owner dashboard shows `default` auto-created with **no card prompt**: 2 requests, 1.86k tokens, $0.00, 0 errors) | [AI Gateway limits](https://developers.cloudflare.com/ai-gateway/reference/limits/) (modified 2026-11-30), [AI Gateway pricing](https://developers.cloudflare.com/ai-gateway/reference/pricing/) (modified 2026-11-02) | 2026-12-07 |
| Turnstile | Free: up to 20 widgets, 10 hostnames per widget, unlimited challenges. No card prompt (Add widget modal opens) | VERIFIED (no card) / DOC-REPORTED (limits) | [Turnstile plans](https://developers.cloudflare.com/turnstile/plans/) | 2026-12-06 |
| R2 | **"Add R2 subscription" requires a payment method plus preauthorization terms** | **BLOCKER** → not used in the demo; paid clients may use the `BlobStore` R2 adapter | owner dashboard | 2026-12-06 |
| Vectorize | Paid plan only | not used (B3) | [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/) | 2026-12-06 |

## Neon (Free)

Project `orvix-ai-crm` in **`aws-eu-central-1` (Frankfurt)**, signed up with GitHub; no card was asked for.

| Item | Limit / fact | Status | Source | Checked |
|---|---|---|---|---|
| Plan | permanent Free plan, not a trial; no card. No non-commercial restriction found in the terms (owner read). Not paused for inactivity. No SLA | VERIFIED | [Neon pricing](https://neon.com/pricing), [free-plan FAQ](https://neon.com/faqs/free-plan-limits-and-quotas), [terms](https://neon.com/terms-of-service) | 2026-12-06 |
| Projects / branches | 100 projects; 10 branches per project (creating more fails) | DOC-REPORTED (→ 2.1, branch scripts) | pricing, FAQ | 2026-12-06 |
| Compute | 100 CU-hours per project per month; autoscaling up to 2 CU | VERIFIED (owner: Neon Free caps) | pricing, FAQ | 2026-12-06 |
| Storage | 1 GB per project, 20 GB per account; writes fail above that | VERIFIED (owner: Neon Free caps) | pricing, FAQ | 2026-12-06 |
| Egress | **5 GB per project per month. When used up, compute is suspended until the next period.** Watch it in 4.9 | VERIFIED (owner: Neon Free caps) | pricing, FAQ | 2026-12-06 |
| Scale to zero | after 5 minutes idle; **can't be disabled on Free**. Warm on intent (`/api/warm`) and never run a keep-warm cron | DOC-REPORTED (→ 0.7 observes cold start) | pricing, FAQ | 2026-12-06 |
| Postgres version | PostgreSQL 18.7 (project default) | VERIFIED (`select version()`) | owner SQL editor | 2026-12-06 |
| pgvector | 0.8.7; `set hnsw.iterative_scan = relaxed_order` succeeds, so iterative scans are available (C2.1 HNSW note) | VERIFIED | owner SQL editor; [extensions](https://neon.com/docs/extensions/pg-extensions) | 2026-12-06 |
| pgvector storage and filtering (0.9 plan) | Bytes per vector: `vector` 4·d+8, `halfvec` 2·d+8 (`halfvec(768)` = 1,544 B vs `vector(1024)` = 4,104 B). HNSW max dimensions: 2,000 `vector`, 4,000 `halfvec`. HNSW filters **after** the scan (10% selectivity at `ef_search` 40 ≈ 4 rows); fix with `hnsw.iterative_scan = relaxed_order` (stops at `hnsw.max_scan_tuples`, default 20,000) plus a `MATERIALIZED` CTE re-sort (`ORDER BY distance + 0` on PG ≥ 17). Session `SET` doesn't stay with a pooled Hyperdrive connection, so 0.9 tests a role-level default (U3). Neon: halfvec ≈ 50% storage, no recall loss in its own test | DOC-REPORTED (→ 0.9) | [pgvector README](https://github.com/pgvector/pgvector), [CHANGELOG](https://github.com/pgvector/pgvector/blob/master/CHANGELOG.md) (0.8.7 = 2026-10-01), [Neon halfvec](https://neon.com/blog/dont-use-vector-use-halvec-instead-and-save-50-of-your-storage-cost) | 2026-12-07 |
| btree_gist | 1.8 | VERIFIED | owner SQL editor | 2026-12-06 |
| Regions | AWS only for new projects: us-east-1, us-east-2, us-west-2, eu-central-1, eu-west-2, ap-southeast-1, ap-southeast-2, sa-east-1. The region is fixed at creation | VERIFIED (`aws-eu-central-1` project created) / DOC-REPORTED (list) | [regions](https://neon.com/docs/introduction/regions) | 2026-12-06 |

## LLM providers

Chain (R1, ADR-0009; **order revised in 0.8**, owner U4 override): `gemini-3.5-flash-lite` → `gemini-3.8-flash` → Groq `openai/gpt-oss-120b` → `openai/gpt-oss-20b` → Workers AI `@cf/zai-org/glm-4.7-flash` → Replay. **Visitors from the EEA, Switzerland and the UK skip Gemini** (R2).

### Google Gemini API (AI Studio free tier)

AI Studio project has no billing attached.

| Item | Limit / fact | Status | Source | Checked |
|---|---|---|---|---|
| Free access, no billing | HTTP 200 from `/v1beta/interactions` (`Api-Revision: 2026-05-20`) for both models, from a Pakistan IP, on an unbilled project | VERIFIED | owner test call | 2026-12-06 |
| `gemini-3.8-flash` | stable; free tier; function calling supported; 1,048,576 input / 65,536 output tokens; no shutdown announced. **Thinking is on by default** (93 thought tokens on a one-word prompt); the AI SDK parameter is `providerOptions.google.thinkingConfig.thinkingLevel` (`low`/`medium`/`high`). **0.8: 4/4 attempts returned `503 This model is currently experiencing high demand`**, so tool calling is unmeasured. It's second in the chain (U4 override, ADR-0009); re-check in 3.1 | VERIFIED (call, 0.3) / UNVERIFIED tool calling (→ 3.1) | [models](https://aistudio.google.com/docs/models), [pricing](https://aistudio.google.com/docs/pricing) | 2026-12-07 |
| `gemini-3.5-flash-lite` | stable; free tier; function calling supported; no shutdown announced. Thinking levels `minimal`/`low`/`medium`/`high` (`thinkingBudget: 0` unsupported); 0 reasoning tokens at `low` and default. **0.8 (from an `enam` DO): 13/15 full approval scenarios, request-1 tool behaviour 14/15, router TTFT p50 834 / p95 3,673 ms**; both misses were time-outs over 5.5 s. **Primary** (owner U4 override, ADR-0009) | VERIFIED (0.8) | models, pricing | 2026-12-07 |
| **Caller location** | Google geolocates the **calling server's IP**. From a Durable Object placed in **HKG**, every call returned `400 User location is not supported for the API use`. From ORD (`enam`) and LHR (`weur`) calls worked; Pakistan-colo Worker calls worked too. So chat DOs use `locationHint: "enam"` (ADR-0010). Whether EEA data centres (a possible `weur` landing) are accepted is untested | VERIFIED (0.8 `/where` + probes) | [available regions](https://aistudio.google.com/docs/available-regions); spike | 2026-12-07 |
| `gemini-4-hydrogen` | exists and is free on the free tier; not in our chain | VERIFIED (free; 5 / 250K / 20 in AI Studio) | models, pricing | 2026-12-06 |
| Rate limits (RPM / TPM / RPD), project `Orvix-ai-crm`, Free tier | `gemini-3.8-flash`: **5 / 250K / 20**. `gemini-3.5-flash-lite`: **15 / 250K / 500**. `gemini-4-hydrogen`: **5 / 250K / 20**. Not available on Free (0/0/0): Gemini 4 Neon, Gemini 4 Carbon, Genie 4, Gemini Omni 1.2 Flash. Gemini Decision 1: 200 / 50K / 10K. Limits are per **project**, not per key; RPD resets at midnight Pacific | VERIFIED (AI Studio rate-limits view) | owner AI Studio; [rate limits](https://aistudio.google.com/docs/rate-limits) | 2026-12-06 |
| Data use (free tier) | Google uses inputs and outputs to improve its products, and human reviewers may read them. Acceptable only because demo data is synthetic, with a visible "don't enter real personal data" notice | DOC-REPORTED (terms text; final) | [terms](https://aistudio.google.com/docs/terms) (effective 2026-03-23), pricing | 2026-12-06 |
| **EEA / Switzerland / UK** | "You may use only Paid Services when making API Clients available to users in the EEA, Switzerland, or the UK." So those visitors route to Groq → Workers AI (R2) | DOC-REPORTED (terms text; final) | terms | 2026-12-06 |
| Regions | Pakistan is listed as available | VERIFIED (call from a PK IP) | [available regions](https://aistudio.google.com/docs/available-regions) | 2026-12-06 |
| API surface | Interactions API (GA June 2026); `generateContent` "remains fully supported". `@ai-sdk/google` 4.0.133: `google(id)` uses **`:streamGenerateContent?alt=sse`**, and `google.interactions(id)` is a separate factory we don't use. Across providers, a function call without a thought signature gets Google's `skip_thought_signature_validator` sentinel inserted (Groq → Gemini continuation passed 2/2) | VERIFIED (0.8) | [Interactions overview](https://ai.google.dev/gemini-api/docs/interactions-overview); provider source | 2026-12-07 |
| Paid price note (client deployments) | `gemini-3.8-flash` paid input is $0.75/M until 2026-12-31, then $1.50/M | DOC-REPORTED (pricing text; not used on Free) | pricing | 2026-12-06 |

### Groq (free tier)

| Item | Limit / fact | Status | Source | Checked |
|---|---|---|---|---|
| Signup without a card | No card asked. Free Personal organization; the console says paid upgrades are on the Developer plan | VERIFIED | owner console; [billing FAQs](https://console.groq.com/docs/billing-faqs) | 2026-12-06 |
| `openai/gpt-oss-20b` | **1,000 RPD, 8,000 TPM** right now (`x-ratelimit-limit-requests: 1000`; the request reset of 1m26.4s equals 86,400 s ÷ 1,000, so it's a daily bucket) | VERIFIED (response headers; 0.8: tool calling 10/10, router TTFT p50 472 ms, 429s at the same 8K TPM ceiling) | owner test call; [rate limits](https://console.groq.com/docs/rate-limits) | 2026-12-06 |
| `openai/gpt-oss-120b` | **30 RPM / 1K RPD / 8K TPM / 200K TPD**; production model. **0.8: tool calling works** (request-1 tool behaviour 10/10, router TTFT p50 541 ms, `reasoningEffort: "low"`). **The 8K TPM is the binding limit:** at about 900 tokens per request, 429s started after about 8 requests a minute, which works out to about 2–3 requests a minute with about 3K-token RAG prompts | VERIFIED (limits, console; tool calling and TPM ceiling, 0.8) | owner console; [models](https://console.groq.com/docs/models) | 2026-12-07 |
| `openai/gpt-oss-20b` (console) | **30 RPM / 1K RPD / 8K TPM / 200K TPD** | VERIFIED (console + headers) | owner console | 2026-12-06 |
| `qwen/qwen3.8-27b` | 30 RPM / 1K RPD / 8K TPM / 200K TPD; **preview** ("evaluation purposes only"), so not in the chain | VERIFIED (limits) | owner console; models | 2026-12-06 |
| **Cut on 2026-12-14** | third-party reports of a Dec 1 email: **10 RPM and 100 RPD per model, per organization**. Not on Groq's pages, and **no banner in the console** as of 2026-12-06. Re-check on or after Dec 14 by re-running the header test | UNVERIFIED (third-party only; re-check ≥ 2026-12-14) | [Activepieces](https://www.activepieces.com/blog/groq-free-tier-daily-request-limits-2026-guide) | 2026-12-06 |
| Shutdowns | Llama 3.1 8B and 3.3 70B left the free tier on 2026-08-16. No deprecations announced for Dec 2026 – Mar 2027 | DOC-REPORTED (deprecations page; final) | [deprecations](https://console.groq.com/docs/deprecations) | 2026-12-06 |
| Data | no training on inputs or outputs (services agreement §4.2); logs kept up to 30 days for reliability or abuse | DOC-REPORTED (policy text; final) | [your data](https://console.groq.com/docs/your-data), [services agreement](https://console.groq.com/docs/legal/services-agreement) (modified 2026-06-22) | 2026-12-06 |
| Terms | "not for consumer use" (business use OK); §6.3 bars use "intended to avoid incurring Fees", which a bounded fallback is not. No EEA/UK clause found (agreement not read in full) | DOC-REPORTED (agreement text; final) | services agreement | 2026-12-06 |

### Evaluated and rejected as fallbacks (2026-12-06)

| Provider | Why not |
|---|---|
| OpenRouter `:free` | 50 RPD (1,000 only after buying credits); terms §4.1 say credits must be bought (minimum $5) to make API calls; the FAQ calls free models "not suitable for production"; some free models may train on inputs ([limits](https://openrouter.ai/docs/api-reference/limits), [FAQ](https://openrouter.ai/docs/faq), [terms](https://openrouter.ai/terms)) |
| Cerebras | needs a verified payment method for $5 of credits that expire after 30 days; no permanent free tier ([rate limits](https://inference-docs.cerebras.ai/support/rate-limits)) |
| Mistral | free mode has no API access (HTTP 402) ([tiers](https://docs.mistral.ai/deployment/laplateforme/tier)) |
| GitHub Models | retired 2026-07-30 ([docs](https://docs.github.com/en/github-models/use-github-models/prototyping-with-ai-models)) |

## Other

| Item | Limit / fact | Status | Source | Checked |
|---|---|---|---|---|
| GitHub repo | `taimooraligill/orvix-ai-crm`, public; already pushed | VERIFIED | — | 2026-12-06 |
| GitHub Actions | standard GitHub-hosted runners are **free in public repositories**; larger runners are billed. The first CI run (`47693334830`, `ubuntu-latest`) passed in 25 s with no billing | VERIFIED (0.5) | [Actions billing](https://docs.github.com/en/billing/managing-billing-for-your-products/managing-billing-for-github-actions/about-billing-for-github-actions); run 47693334830 | 2026-12-06 |
| Dependabot | free (version updates for `github-actions`); `cooldown.default-days: 3` accepted (job definition shows it; "Initializing cooldown filter") | VERIFIED (0.5) | Actions billing; Dependabot run 47693339939 | 2026-12-06 |
| Better Auth anonymous session CPU on Workers Free | `better-auth/minimal` 1.7.29, isolate singleton: anonymous sign-in p50 7 / p95 **10** / max 10 ms. Session check without cache p50 6 / p95 7 ms; with cookie cache p50 3 / p95 7 ms. Cold first request 15–25 ms. No `exceededCpu` on sign-in in more than 100 requests | VERIFIED (0.6; boundary pass; re-measure gate in 2.9) | ADR-0005 | 2026-12-07 |
| Password hashing on Workers Free | native `node:crypto` scrypt (N=16384, r=16): about 100 ms CPU per hash. 20 sign-ups and 8 sign-ins succeeded, then **12 sign-ins were killed (Error 1102)**. No passwords (ADR-0005) | VERIFIED (0.6) | ADR-0005 | 2026-12-07 |
| Vercel Hobby | personal, non-commercial use only → **rejected** (ADR-0007) | n/a: rejected (ADR-0007); recheck the terms only if revisited | — | — |

## Activation log (no-card checks)

| Service | Activated without a payment method? | Date | Notes |
|---|---|---|---|
| Cloudflare account / Workers | Yes (first deploy in 0.4 succeeded with no billing prompt) | 2026-12-06 | existing free account; `taimoorali.workers.dev`; Worker `orvix-ai-crm` version `5b30dabc-fbd9-44ab-a5a2-bec8b5f718ce` |
| Hyperdrive | Yes: config `orvix-spike-phase0` created in the dashboard and used live by Worker `orvix-spike-db` | 2026-12-07 | cache disabled; throwaway, deleted after 0.6 |
| Durable Objects (SQLite) | Yes (0.8: `new_sqlite_classes` migration deployed with no billing prompt; SQLite DO serving live) | 2026-12-07 | WebSocket Hibernation and the Rate Limiting binding still in 0.10 |
| Rate Limiting binding | — | — | 0.10 |
| Workers AI | Yes (page, no prompt; 0.8: live GLM calls) | 2026-12-07 | embeddings in 0.9 |
| AI Gateway (`default`, auto-created by `createAI`) | Yes (owner dashboard: auto-created, no card prompt) | 2026-12-07 | `collectLog: false`; logs follow Workers Logs (first gateway after 2026-09-24) |
| Turnstile | Yes (Add widget modal, no prompt) | 2026-12-06 | widget created in 3.8 |
| R2 | **No: card required** | 2026-12-06 | BLOCKER; dropped |
| Neon | Yes | 2026-12-06 | GitHub signup; `aws-eu-central-1` |
| Google AI Studio | Yes (no billing; HTTP 200) | 2026-12-06 | |
| Groq | Yes (no card; Free Personal org; HTTP 200) | 2026-12-06 | |
