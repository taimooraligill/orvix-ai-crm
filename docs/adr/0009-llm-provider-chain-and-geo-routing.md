# ADR-0009: LLM provider chain (Gemini → Groq → Workers AI → Replay) and EEA/CH/UK routing

- **Status:** Accepted; revised 2026-12-07 (0.8: primary order, router shape). Router unit tests pending in 3.1
- **Date:** 2026-12-06
- **Plan step:** 0.3 (decided), 0.8 (spike), 3.1 (router)

## Context
- **Gemini:** the free tier is our primary. Limits are per project and shown only in AI Studio. Both Flash models answered HTTP 200 from an unbilled project (owner test, 2026-12-06).
- **Thinking cost:** `gemini-3.8-flash` spends thinking tokens by default (93 on a one-word prompt). `gemini-3.5-flash-lite` spends 0.
- **Verified free-tier quotas** (AI Studio, project `Orvix-ai-crm`, 2026-12-06), as RPM / TPM / RPD:
  - `gemini-3.8-flash`: **5 / 250K / 20**;
  - `gemini-3.5-flash-lite`: **15 / 250K / 500**;
  - `gemini-4-hydrogen`: 5 / 250K / 20.
  - Groq `gpt-oss-120b` and `gpt-oss-20b` are each 30 RPM / 1K RPD / 8K TPM / 200K TPD (console).
- **Europe:** the Gemini terms (effective 2026-03-23) say: *"You may use only Paid Services when making API Clients available to users in the European Economic Area, Switzerland, or the United Kingdom."* So a public demo on the free tier must not serve those visitors through Gemini.
- **Groq:** the free tier today is 1,000 RPD / 8K TPM for `openai/gpt-oss-20b` (confirmed from response headers). Third parties report a cut to **10 RPM and 100 RPD per model, per organization from 2026-12-14**; this isn't on Groq's pages yet. Groq doesn't train on inputs or outputs.
- **Zero-card alternatives** were evaluated on 2026-12-06 and rejected:
  - OpenRouter: terms require buying credits, and free models aren't for production.
  - Cerebras: needs a card.
  - Mistral: no free API.
  - GitHub Models: retired.
  Details are in `docs/free-tier-ledger.md`.
- **Workers AI:** 10,000 neurons/day free. Cloudflare recommends `@cf/zai-org/glm-4.7-flash` for fast tool calling.

## Decision
1. **Default chain** (`LLM_CHAIN`), **revised 2026-12-07 (0.8, owner U4 decision below):** `google:gemini-3.5-flash-lite` → `google:gemini-3.8-flash` → `groq:openai/gpt-oss-120b` → `groq:openai/gpt-oss-20b` → `workers-ai:@cf/zai-org/glm-4.7-flash` → **Replay** (always labelled, ADR-0006). Originally `gemini-3.8-flash` was first.
   - Each Gemini model has its own quota, so the second hop is nearly free headroom.
2. **Europe routing:** when `request.cf.country` is in the EEA (EU-27 plus IS, LI, NO), CH, or GB, the router uses `LLM_CHAIN_GEO_RESTRICTED`, which is the chain **without** Gemini: Groq → Workers AI → Replay.
   - The country list lives in code (`packages/ai`), with unit tests.
   - A missing or unknown country falls back to the default chain.
3. **Fail-over triggers** are unchanged: 429, 5xx, a network error, or time to first token over `LLM_TTFT_TIMEOUT_MS`. There is a per-isolate circuit breaker and a `usage_counters` budget shift (C2.5).
4. **Low thinking for `gemini-3.8-flash`** (owner note), to keep time to first token under 1.5 s. The exact parameter name in the API and the AI SDK is confirmed in 0.8 and not assumed.
5. **Model IDs come only from env/config** (`docs/env.md`) and are never hard-coded.

### Evaluation: which Gemini model is primary (owner note 2026-12-06; resolved 2026-12-07, see U4 below)
`gemini-3.8-flash` gets only **20 RPD / 5 RPM**, while `gemini-3.5-flash-lite` gets **500 RPD / 15 RPM** and spent 0 thought tokens. So the current order would use up the primary within about 20 chat turns a day.
- **To evaluate in 0.8:** make **`gemini-3.5-flash-lite` primary**, with `gemini-3.8-flash` either second in the chain or used as the **eval judge** (4.1), once 0.8 has checked tool-calling quality on both models.
- **If adopted:** change only the default of `LLM_CHAIN` (env/config, no code change), and update this ADR, the ledger, and `docs/env.md` with the owner's approval.

### Revision 2026-12-07 (step 0.8, owner-approved before the spike runs)
- **Router shape (U3):** `createProviderRegistry` resolves each `provider:modelId` entry; every hop uses `maxRetries: 0` (the SDK default of 2 retries with backoff would spend quota on a 429) and `timeout: { firstChunkMs: LLM_TTFT_TIMEOUT_MS }`.
  - A hop is committed at its first meaningful stream chunk. Earlier chunks are buffered, so a failed hop leaves nothing on the wire. After commit there is no silent switch.
  - Fail-over only on the triggers above (429, 5xx, network, TTFT) plus Workers AI binding errors. Other errors (a 400, an invalid or forged approval, invalid tool input) are **terminal**: shown as an error, never turned into Replay.
- **Pass bar for the primary (U4, set before measuring):** `gemini-3.5-flash-lite` with thinking `low` becomes primary if it passes **≥14/15** approval scenarios and its p50 time to first token is **≤1.5 s**. Otherwise `gemini-3.8-flash` stays primary.
- **Thinking parameter (from `@ai-sdk/google` 4.0.133 types):** `providerOptions.google.thinkingConfig.thinkingLevel`. `gemini-3.8-flash` accepts `low`/`medium`/`high`. Flash-Lite also accepts `minimal`, but Google warns that minimal can end multi-step tool use early, so we use `low`. Groq: `providerOptions.groq.reasoningEffort: 'low'`. Measured in 0.8.
- **Gemini API surface:** `google(id)` uses `:streamGenerateContent?alt=sse`. `google.interactions(id)` is out of scope.
- **Cross-provider continuation:** Gemini 3 rejects history whose function calls lack a thought signature. `@ai-sdk/google` inserts Google's documented `skip_thought_signature_validator` sentinel (with a warning). Tested in 0.8 (Groq proposes, Gemini continues).
- **Workers AI adapter:** `createAI` (`agents` 0.35.0), replacing the deprecated `workers-ai-provider` (owner, 2026-12-07; ledger).

### 0.8 results and the U4 decision (2026-12-07)
Measured from a Durable Object with `locationHint: "enam"` (ADR-0010), scenario: check availability → `book_slot` approval → approve → booked once → confirmation.

| Model | Valid trials | Full pass | Request-1 tool behaviour | Router TTFT p50 / p95 |
|---|---|---|---|---|
| `gemini-3.5-flash-lite` (`low`) | 15 | **13/15** | 14/15 | **834** / 3,673 ms |
| `gemini-3.5-flash-lite` (default) | 5 | 4/5 | — | 875 / 1,521 ms |
| `gemini-3.8-flash` (`low`) | 0 | — | — | 4/4 attempts `503 … currently experiencing high demand` |
| Groq `openai/gpt-oss-120b` | 10 | 8/10 | **10/10** | 541 / 855 ms |
| Groq `openai/gpt-oss-20b` | 10 | 7/10 | **10/10** | 472 / 556 ms |
| Workers AI `@cf/zai-org/glm-4.7-flash` (`reasoningEffort: low`) | 10 | 5/10 | 8/10 | 485 / 3,845 ms |

- **Every non-pass was latency or quota, never a wrong tool or an edited slot token:**
  - Flash-Lite: one first step over 5.5 s, one post-approval step over 5.5 s;
  - Groq: the 8K tokens/minute limit (429);
  - GLM: the first chunk of a step after approval took over 4 s.
- **Flash-Lite and `gemini-3.8-flash` reported 0 reasoning tokens** at `low`.
- **Cross-provider continuation works:** Groq proposes the tool call, Flash-Lite continues after approval, 2/2, with no thought-signature 400.
- **U4 decision (owner, 2026-12-07): option 3, an override of the pre-set bar.** Flash-Lite missed the ≥14/15 bar by one trial (13/15), but:
  - it made zero tool or schema errors;
  - it met the TTFT bar (p50 834 ms ≤ 1.5 s), with DO CPU p50 24 / max 40 ms;
  - it has 500 RPD;
  - both misses were time-outs, which fail-over covers.
  `gemini-3.8-flash` couldn't be measured (4/4 × 503) and has only 20 RPD, which isn't viable as a public-demo primary even if it passes later. So **Flash-Lite is primary and `gemini-3.8-flash` second**: a 503 fails fast to the next hop.
- **Step 3.1 check:** re-verify `gemini-3.8-flash` (tool behaviour and 503 rate). If 503s persist, demote it behind Groq.

### Router findings from 0.8 (for 3.1)
- **Two TTFT guards are both required:**
  1. `timeout: { firstChunkMs }` fires only once the provider's response has opened, and it ends the stream with an **`abort` chunk, not an `error` chunk**. Before commit, the router must treat `abort` as a fail-over.
  2. When the request itself stalls, `firstChunkMs` doesn't fire. A router backstop (`LLM_TTFT_TIMEOUT_MS` + 1.5 s, 5.5 s in the spike) caught it.
- **Per-step timeout:** `firstChunkMs` applies to every step. GLM (and once Flash-Lite) needed more than 4 s for the step after a tool result, so 3.1 should use a **longer first-chunk timeout for Workers AI and for post-tool steps**.
- **Reasoning chunks count as proof of life** for commit, but they are never forwarded to the client.
- **Groq capacity:** 8,000 TPM per model. About 900 tokens per spike request hit 429s after about 8 requests a minute. With about 3K-token RAG prompts, that's **about 2–3 requests a minute per Groq model**. Gemini has to carry the primary load.
- **Error classifier (verified):** 429/5xx/network/timeout/abort/Workers AI errors fail over. `AI_InvalidToolApprovalSignatureError` and Gemini's location 400 are terminal: shown as errors, never Replay.

## Alternatives considered
| Option | Why not |
|---|---|
| Gemini → Groq → Workers AI (original three hops) | Skips the free second Gemini quota and has no plan for Europe |
| OpenRouter `:free` as an extra fallback | Terms require buying credits to call the API; 50 RPD; not for production; some free models may train on inputs |
| Serving Europeans via the Gemini free tier anyway | Breaks the Gemini API terms |
| Blocking Europe entirely | Bad demo UX; Groq and Workers AI have no such clause in the text read so far |

## Consequences
- **Positive:** more free headroom before Replay, and terms-compliant service for Europe. Every hop is a no-card free tier.
- **Negative:**
  - Europeans get somewhat weaker models.
  - Several providers have to behave consistently, which is covered by evals running per provider (4.1).
  - The country list must stay in step with the EEA's membership.
- **To verify:**
  - ~~Tool calling on every model in the chain (0.8)~~ done, except `gemini-3.8-flash` (503s; re-check in 3.1).
  - ~~The low-thinking parameter (0.8)~~ done.
  - Whether the Groq cut actually happened, by re-running the header check on or after 2026-12-14.
  - That the Groq terms have no EEA/UK clause; the agreement hasn't been read in full yet.

## Verification
- **0.3 (2026-12-06):** both Gemini Flash models returned HTTP 200 on an unbilled project. Their quotas were read in AI Studio (above). Groq `gpt-oss-20b` returned HTTP 200 with headers showing 1,000 RPD and 8K TPM, matching the console. The console shows no Dec 14 banner.
- **0.8 (2026-12-07): PASS with the U4 override above.** Streamed tool calls with signed approval worked through Flash-Lite, Groq 120b/20b and GLM-4.7-flash (results table above). Thinking parameters confirmed: `providerOptions.google.thinkingConfig.thinkingLevel: "low"`, `providerOptions.groq.reasoningEffort: "low"`, `providerOptions.cloudflare.reasoningEffort: "low"` (GLM at the default effort or `off` timed out).
  - Fail-over probes: Gemini 429 → Groq; stalled request → backstop → Groq; every hop failing → labelled Replay.
  - Geo: `country=DE` used the geo-restricted chain; `country=GB` with an explicit Gemini chain still skipped Gemini.
  - `gemini-3.8-flash` wasn't measured (503).
- **3.1:** unit tests for the chain order, the geo-restricted chain, and fail-over.
