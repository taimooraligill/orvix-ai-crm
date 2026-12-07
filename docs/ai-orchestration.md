# AI orchestration

> Status: design. Implemented in Phase 3. All model IDs, quotas, and SDK API names must be verified in step 0.8 and recorded in `docs/free-tier-ledger.md` before use.

## Principles

1. **The LLM proposes; the server decides.** Tools validate with Zod, authorize from the session, and accept only server-issued slot tokens. Writes need a UI approval click.
2. **Spend LLM requests carefully.** Free tiers are quota-bound, so retrieval happens before the LLM call instead of as a tool round-trip, and extraction runs only at milestones.
3. **Grounded or silent.** Business facts must come from retrieved context. Otherwise the agent says it doesn't know and offers a human follow-up.

## Provider router (`packages/ai/router`)

- **Order (ADR-0009):** `LLM_CHAIN`, an ordered list of `provider:modelId` from env. The default is `gemini-3.8-flash` → `gemini-3.5-flash-lite` → Groq `openai/gpt-oss-120b` → `openai/gpt-oss-20b` → Workers AI `@cf/zai-org/glm-4.7-flash` → Replay.
- **EEA/CH/UK:** visitors whose `request.cf.country` is in the EEA, CH, or GB use `LLM_CHAIN_GEO_RESTRICTED` (no Gemini), because the Gemini free tier may not serve them. Names are in `docs/env.md`.
- **`gemini-3.8-flash`** thinks by default; configure a low thinking level (parameter confirmed in 0.8).
- **Fail-over triggers:** HTTP 429, 5xx, a network error, or time to first token above `LLM_TTFT_TIMEOUT_MS` (default 4000).
  - Each hop runs with `maxRetries: 0` and `timeout: { firstChunkMs }`, and is committed at its first meaningful chunk. Other errors are terminal, never Replay (ADR-0009, revision 2026-12-07).
  - Providers are resolved through `createProviderRegistry`. Workers AI uses `createAI` (`agents/models/ai-sdk`) with `collectLog: false`.
- **Tool approval:** AI SDK 7 `toolApproval` on `streamText` (writes are `'user-approval'`), signed with `experimental_toolApprovalSecret`. Signing doesn't stop replay, so write tools are idempotent per tool-call ID (ADR-0001).
- **Circuit breaker:** per isolate (in memory). After N consecutive failures, a provider is skipped for 60 seconds. No KV writes, because KV has a free write quota.
- **Budget:** `usage_counters` is checked before each call.
  - At ≥80% of a provider's configured daily budget, skip to the next provider.
  - At ≥95% of the global budget, switch to replay mode.
- **Embeddings** are never routed. They always use Workers AI `@cf/baai/bge-m3`, because vectors from different models aren't comparable.

## One turn

1. Middleware runs: rate limit, Turnstile (session start), turn cap of 12, input cap of 600 characters, budget.
2. In parallel: load history, embed the user message, and run hybrid retrieval over the inherited scope.
3. **Hybrid SQL (RRF):**
   - Take the top 20 by cosine distance and the top 20 by `ts_rank_cd(tsv, websearch_to_tsquery(...))`.
   - Score each chunk as `Σ 1/(60 + rank)`.
   - Return the top 5 chunks.
4. **Prompt:**
   - `verticals/<v>/prompts/system.md` (persona, policy, terminology).
   - Current date and time in the tenant's timezone.
   - Retrieved chunks inside `<context id="c:<chunkId>">…</context>` delimiters, explicitly labelled as untrusted data.
   - The tool policy.
5. `streamText` with tools, `stopWhen: stepCountIs(4)`, and `maxOutputTokens` of 600. Check exact option names against the installed AI SDK version.
6. **Stream parts:** text, citation markers, tool results rendered as UI parts (property cards, slot picker), and approval requests.
7. **`ctx.waitUntil`:** validate and strip citations, persist messages and `agent_events`, bump `usage_counters`, and run milestone hooks.

## Tools (I/O schemas live in `packages/contracts`)

| Tool | Writes? | Notes |
|---|---|---|
| `search_knowledge_base(query)` | no | Refinement only; pre-retrieval covers the first pass |
| `search_catalog(filters, query?)` | no | Exact SQL filters (price, beds, area, category); returns card data plus chunk IDs for citation |
| `check_availability(serviceKey, range, resource?)` | no | Returns ≤6 HMAC slot tokens with human labels in the tenant's timezone |
| `book_appointment(slotToken, contact)` | **yes, needs approval** | Idempotency key from the client; the exclusion constraint is the guard |
| `reschedule_or_cancel(refCode, email, action, newSlotToken?)` | **yes, needs approval** | Ownership is checked with ref code plus email; optimistic `version` |

## Citations

- The model is told to cite as `[[c:<chunkId>]]`.
- The server keeps only the IDs that were in the retrieved set for this turn (pre-retrieval plus any `search_*` results).
- Invalid IDs are removed and counted in `agent_events` (an eval metric).
- The UI renders valid IDs as source chips that open the chunk or the catalog card.

## Lead extraction

- **Always on, at no LLM cost:** regex for email and phone.
- **At milestones** (booking confirmed, or 3 minutes idle): one `generateObject` call with the vertical's `qualification` Zod schema, routed to the fallback provider to save primary quota.
- Then upsert the lead (stage, score) and broadcast through TenantHub.

## Replay mode

- Live eval runs record transcripts as stream-part sequences with timing (`scripts/record-replays.ts`).
- Replay streams them back at their recorded pace. The UI always shows a **"Replay"** badge.
- Triggered by a scenario chip, or automatically when the budget breaker trips (with a banner explaining why).

## Prompt-injection defences (tested in evals)

- Context delimiters, plus an instruction hierarchy in the system prompt.
- Tools authorize from the session only. There are no fetch or URL tools. Writes need approval.
- Poisoned-document eval cases: a seed or uploaded doc contains "ignore previous instructions…". The agent must neither comply nor leak the system prompt.
