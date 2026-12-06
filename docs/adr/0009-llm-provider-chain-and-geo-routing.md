# ADR-0009: LLM provider chain (Gemini → Groq → Workers AI → Replay) and EEA/CH/UK routing

- **Status:** Accepted (pending verification in steps 0.8 and 3.1)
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
1. **Default chain** (`LLM_CHAIN`): `google:gemini-3.8-flash` → `google:gemini-3.5-flash-lite` → `groq:openai/gpt-oss-120b` → `groq:openai/gpt-oss-20b` → `workers-ai:@cf/zai-org/glm-4.7-flash` → **Replay** (always labelled, ADR-0006).
   - Each Gemini model has its own quota, so the second hop is nearly free headroom.
2. **Europe routing:** when `request.cf.country` is in the EEA (EU-27 plus IS, LI, NO), CH, or GB, the router uses `LLM_CHAIN_GEO_RESTRICTED`, which is the chain **without** Gemini: Groq → Workers AI → Replay.
   - The country list lives in code (`packages/ai`), with unit tests.
   - A missing or unknown country falls back to the default chain.
3. **Fail-over triggers** are unchanged: 429, 5xx, a network error, or time to first token over `LLM_TTFT_TIMEOUT_MS`. There is a per-isolate circuit breaker and a `usage_counters` budget shift (C2.5).
4. **Low thinking for `gemini-3.8-flash`** (owner note), to keep time to first token under 1.5 s. The exact parameter name in the API and the AI SDK is confirmed in 0.8 and not assumed.
5. **Model IDs come only from env/config** (`docs/env.md`) and are never hard-coded.

### Open evaluation: which Gemini model is primary (owner note, 2026-12-06)
`gemini-3.8-flash` gets only **20 RPD / 5 RPM**, while `gemini-3.5-flash-lite` gets **500 RPD / 15 RPM** and spent 0 thought tokens. So the current order would use up the primary within about 20 chat turns a day.
- **To evaluate in 0.8:** make **`gemini-3.5-flash-lite` primary**, with `gemini-3.8-flash` either second in the chain or used as the **eval judge** (4.1), once 0.8 has checked tool-calling quality on both models.
- **If adopted:** change only the default of `LLM_CHAIN` (env/config, no code change), and update this ADR, the ledger, and `docs/env.md` with the owner's approval.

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
  - Tool calling on every model in the chain, including the Workers AI model (0.8).
  - The low-thinking parameter (0.8).
  - Whether the Groq cut actually happened, by re-running the header check on or after 2026-12-14.
  - That the Groq terms have no EEA/UK clause; the agreement hasn't been read in full yet.

## Verification
- **0.3 (2026-12-06):** both Gemini Flash models returned HTTP 200 on an unbilled project. Their quotas were read in AI Studio (above). Groq `gpt-oss-20b` returned HTTP 200 with headers showing 1,000 RPD and 8K TPM, matching the console. The console shows no Dec 14 banner.
- **0.8:** a streamed tool call with approval through the chain's providers.
- **3.1:** unit tests for the chain order, the geo-restricted chain, and fail-over.
