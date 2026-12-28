# AI orchestration

> Status: design, implemented in Phase 3. Model IDs, quotas and AI SDK 7 API names were verified in step 0.8 (ledger, ADR-0001, ADR-0009, ADR-0010).

## Principles

1. **The LLM proposes; the server decides.** Tools validate with Zod, authorize from the session, and accept only server-issued slot tokens. Writes need a UI approval click.
2. **Spend LLM requests carefully.** Free tiers are quota-bound, so retrieval happens before the LLM call instead of as a tool round-trip, and extraction runs only at milestones.
3. **Grounded or silent.** Business facts must come from retrieved context. Otherwise the agent says it doesn't know and offers a human follow-up.

## Where the loop runs (ADR-0010)

- The agent loop (router, `streamText`, tools, approvals) runs in a **SQLite-backed Durable Object** (`ChatAgentDO`). In 0.8 it cost 18–284 ms of CPU per request, far over the Worker's 10 ms. The outer Worker authenticates, rate-limits, forwards to the DO stub, and returns its streamed `Response` unchanged (0–1 ms CPU).
- DOs are created with **`locationHint: "enam"`**: Google geolocates the DO's IP, and an unhinted DO landed in HKG, where Gemini is unavailable. The Worker passes the visitor's `request.cf.country` to the DO explicitly for geo routing.

## Provider router (`packages/ai/router`)

- **Order (ADR-0009):** `LLM_CHAIN`, an ordered list of `provider:modelId` from env. The default (revised in 0.8, U4 override) is `gemini-3.5-flash-lite` → `gemini-3.8-flash` → Groq `openai/gpt-oss-120b` → `openai/gpt-oss-20b` → Workers AI `@cf/zai-org/glm-4.7-flash` → Replay.
- **EEA/CH/UK:** visitors whose `request.cf.country` is in the EEA, CH, or GB use `LLM_CHAIN_GEO_RESTRICTED` (no Gemini), because the Gemini free tier may not serve them. Names are in `docs/env.md`.
- **Thinking / reasoning (0.8):** `providerOptions.google.thinkingConfig.thinkingLevel: "low"`, `providerOptions.groq.reasoningEffort: "low"`, `providerOptions.cloudflare.reasoningEffort: "low"` (GLM timed out at the default effort). Reasoning chunks count as proof of life for commit but are never forwarded.
- **Fail-over triggers:** HTTP 429, 5xx, a network error, or time to first token above `LLM_TTFT_TIMEOUT_MS` (default 4000).
  - Each hop runs with `maxRetries: 0` and `timeout: { firstChunkMs }`, and is committed at its first meaningful chunk. Other errors are terminal, never Replay (ADR-0009, revision 2026-12-07).
  - **Both TTFT guards are required (0.8):** `firstChunkMs` ends the stream with an `abort` chunk (not `error`), which is a fail-over before commit. It doesn't fire when the request itself stalls, so a router backstop (`LLM_TTFT_TIMEOUT_MS` + 1.5 s) covers that.
  - **Per-step timeouts:** `firstChunkMs` applies to every step, and GLM (and sometimes Flash-Lite) took over 4 s on the step after a tool result. Use a longer first-chunk timeout for Workers AI and for post-tool steps (3.1).
  - **Capacity:** Groq allows 8K tokens/minute per model, which is about 2–3 RAG-sized requests a minute. Gemini carries the primary load.
  - Providers are resolved through `createProviderRegistry`. Workers AI uses `createAI` (`agents/models/ai-sdk`) with `collectLog: false`.
- **Tool approval:** AI SDK 7 `toolApproval` on `streamText` (writes are `'user-approval'`), signed with `experimental_toolApprovalSecret`. Signing doesn't stop replay, so write tools are idempotent per tool-call ID (ADR-0001).
- **Circuit breaker:** per isolate (in memory). After N consecutive failures, a provider is skipped for 60 seconds. No KV writes, because KV has a free write quota.
- **Budget:** `usage_counters` is checked before each call.
  - At ≥80% of a provider's configured daily budget, skip to the next provider.
  - At ≥95% of the global budget, switch to replay mode.
- **Embeddings** are never routed. They always use Workers AI `@cf/baai/bge-m3`, because vectors from different models aren't comparable (ADR-0004; chosen in the 0.9 bake-off for latency and reliability).
  - They're called with the raw `env.AI.run` binding, not `createAI`: no extra CPU, no gateway hop, and nothing the AI SDK adds for embeddings.
  - bge-m3 returns no `usage`, so the budget counts estimated neurons (0.358 per 1,000 characters, calibrated in 0.9).

## One turn

1. Middleware runs: rate limit, Turnstile (session start), turn cap of 12, input cap of 600 characters, budget.
   - The Worker then forwards to `ChatAgentDO`. On a DO error it retries once with a fresh stub, only when `e.retryable` is set, `e.overloaded` isn't, and no response has started streaming (R1, ADR-0010).
2. In `ChatAgentDO` (ADR-0010, 0.9), in parallel: load history, and embed the user message then run hybrid retrieval over the inherited scope.
   - Retrieval uses a **turn-scoped** postgres client (0.10 U3, ADR-0010): `max: 1`; `.describe()` the hybrid statement in parallel with the bge-m3 call, so the query itself is one round trip of about 88–95 ms to Neon (0.10: 395 ms vs 493 ms for a turn-shaped probe). Start the describe no later than the embedding call: it keeps the connection busy for 2 round trips although it resolves after 1. `sql.end()` runs in a `finally` block, with `idle_timeout: 5` as a backstop. No socket or timer outlives the turn, so the DO is evicted when idle and isn't billed for duration (0.10: 0.4–0.8 s billed per call).
   - 0.9 measured retrieval at p50 435 ms in the DO vs 827 ms in a PK-colo Worker.
3. **Hybrid SQL (RRF):**
   - Take the top 20 by cosine distance and the top 20 by `ts_rank_cd(tsv, websearch_to_tsquery(...))`.
   - Score each chunk as `Σ 1/(60 + rank)`.
   - Return the top 5 chunks.
4. **Prompt:**
   - `verticals/<v>/prompts/system.md` (persona, policy, terminology), rendered with `renderSystemPrompt` from `@orvix-ai-crm/config`. Placeholders such as `{{brand.name}}`, `{{agent.persona}}` and `{{terminology.booking.other}}` are allow-listed, and `white-label:validate` keeps the rendered prompt at or under 6,000 characters (Groq's 8K tokens per minute, 0.8; ADR-0013).
   - The widget shows `agent.disclosure` when it opens (EU AI Act Art. 50(1)).
   - Current date and time in the tenant's timezone.
   - Retrieved chunks inside `<context id="c3">…</context>` delimiters (the chunk's citation handle, U5), explicitly labelled as untrusted data.
   - The tool policy.
5. `streamText` with tools, `stopWhen: isStepCount(4)`, and `maxOutputTokens: 600` (AI SDK 7 names, verified in 0.8).
   - **Approved writes first (0.8 finding):** on an approval continuation, the SDK runs the approved tool **before** the follow-up model call. Persist that tool result immediately, and send it to the client even if the follow-up model hop fails. Retry or fail over only the follow-up reply. The tool is idempotent per tool-call ID, so a re-run returns the stored result.
6. **Stream parts:** text, citation markers, tool results rendered as UI parts (property cards, slot picker), and approval requests.
7. **`ctx.waitUntil`:** validate and strip citations, persist messages and `agent_events`, bump `usage_counters`, and run milestone hooks.

## Hybrid SQL reference (from the 0.9 spike)

Copied verbatim in 0.12 from `hybridSearch` in `spikes/embed/src/db.ts` (now in the local archive bundle `~/orvix-archive/spike-phase0-2026-12-08.bundle`). It's a postgres.js tagged template. 0.9 measured it at about 106 ms for one round trip from the `enam` DO (ADR-0004, ADR-0010). Step 3.3 starts from it.

```ts
// One-statement hybrid retrieval: top-20 cosine and top-20 full-text, fused with
// Reciprocal Rank Fusion (k = 60). The query vector is a bound parameter directly in
// ORDER BY, so the HNSW index stays usable.
q<Hit[]>`
  WITH vec AS MATERIALIZED (
    SELECT pk, row_number() OVER (ORDER BY d) AS r
    FROM (
      SELECT pk, embedding <=> ${vec}::halfvec AS d
      FROM ${q(table)}
      WHERE model = ${model}
        AND tenant_id = ANY(string_to_array(${scopeCsv}, ',')::uuid[])
      ORDER BY d
      LIMIT 20
    ) s
  ),
  fts AS MATERIALIZED (
    SELECT pk, row_number() OVER (ORDER BY rank DESC) AS r
    FROM (
      SELECT pk, ts_rank_cd(tsv, query) AS rank
      FROM ${q(table)}, websearch_to_tsquery('english', ${text}) AS query
      WHERE model = ${model}
        AND tenant_id = ANY(string_to_array(${scopeCsv}, ',')::uuid[])
        AND tsv @@ query
      ORDER BY rank DESC
      LIMIT 20
    ) s
  ),
  fused AS (
    SELECT coalesce(vec.pk, fts.pk) AS pk,
           coalesce(1.0 / (60 + vec.r), 0) + coalesce(1.0 / (60 + fts.r), 0) AS score,
           vec.r AS vec_rank,
           fts.r AS fts_rank
    FROM vec FULL OUTER JOIN fts ON vec.pk = fts.pk
  )
  SELECT c.doc_id, c.tenant_id::text AS tenant_id, f.score::float8 AS score,
         f.vec_rank::int AS vec_rank, f.fts_rank::int AS fts_rank
  FROM fused f JOIN ${q(table)} c ON c.pk = f.pk
  ORDER BY f.score DESC
  LIMIT ${k}`;
```

Notes for 3.3:
- **Spike names:** table `spike_chunks_1024` (C2.1: `chunks`), `pk` (`id`), `model` (`embedding_model`), `doc_id` (`document_id`). `scopeCsv` is the sandbox and parent tenant IDs. The vector and the tenant list are sent as text with explicit casts (`::halfvec`, `::uuid[]`).
- **Not in the spike:** the `tenant_overrides` hidden-row exclusion of the inherited scope (`docs/data-model.md`, read rule). Add it to both CTEs, and re-check that HNSW is still used (`EXPLAIN`).
- **Prerequisites (0.9, ADR-0004):** the role-level `hnsw.iterative_scan = relaxed_order` default on the app role. A pure vector search uses the pgvector README's `MATERIALIZED` CTE re-sort (`ORDER BY distance + 0`).
- **Turn shape (0.10):** `.describe()` this statement in parallel with the bge-m3 call on the turn-scoped client, so the query itself is one round trip.

## Tools (I/O schemas live in `packages/contracts`, ADR-0014)

Each tool has three contracts in `TOOL_CONTRACTS`:
- `input`: what the model sends. It is LLM-portable (`llmSchemaProblems` is empty): flat, every key present, `null` for "absent", every field described, short patterns only. It never contains a server-derived key (tenant, user, session, conversation, idempotency key, version). Money is in **whole units of the tenant's currency** (`…WholeUnits`; the descriptions never name a currency), converted to minor units on the server.
- `output`: what the tool returns and the UI renders (property cards, slot pickers, approval cards).
- `modelOutput`: the trimmed view the model sees (no IDs, media or long text), to protect Groq's 8K tokens/minute. It is passed through the AI SDK's tool-output-to-model hook (name to verify on the installed `ai` in 3.4).

| Tool | Writes? | Notes |
|---|---|---|
| `search_knowledge_base(query)` | no | Refinement only; pre-retrieval covers the first pass. ≤ 4 chunks, each with a citation handle |
| `search_catalog(query, category, priceMinWholeUnits, priceMaxWholeUnits, …vertical filters)` | no | The input is compiled per vertical (`searchCatalogInput`): a range field `x` becomes `xMin`/`xMax`, an options field an enum array, a toggle a boolean. Exact SQL filters. ≤ 5 cards; each carries a citation handle that is also the `itemRef` for booking |
| `check_availability(serviceKey, when, fromDate, toDate, resourceKey)` | no | **The server resolves dates (D2):** `when` is the visitor's own words, resolved by the core date resolver in the tenant's zone; `fromDate`/`toDate` only for exact dates. Returns ≤ 6 slot offers (HMAC token plus server-formatted label), `needs_clarification`, or a rejection |
| `book_appointment(slotToken, name, email, phone, itemRef)` | **yes, needs approval** | Idempotency key = tool-call ID (D1); the exclusion constraint is the guard. `slot_taken` returns 3 alternatives |
| `reschedule_booking(refCode, email, slotToken)` | **yes, needs approval** | Ownership is checked with ref code plus email (`not_found` either way); optimistic `version` on the server |
| `cancel_booking(refCode, email)` | **yes, needs approval** | Same ownership check; the freed slot is bookable immediately |

**Approval cards (D3).** The card shows only the `SlotOffer` from a server-produced `check_availability` output (or `slot_taken` alternatives) with the same `slotToken`, and the listing from a `search_catalog` output with the same handle. With no match, Approve is disabled. Text from the model is never shown as the slot being approved.

**REST twin (D1).** The widget's slot picker books without the LLM through `GET /api/availability` and `POST /api/bookings` (client idempotency key). Both paths call the same booking service.
- **In the chat (ADR-0018 D3, owner 2026-12-09):** choosing a time in the picker that renders a `check_availability` output opens the approval card at once (that `SlotOffer`, the listing from a `search_catalog` result with the same handle, contact fields), and the approval click books through `POST /api/bookings`, with no LLM call in between. A model-initiated `book_appointment` approval renders the same card with read-only details. `GET /api/availability` feeds standalone pickers (admin 1.11, the 4.4 widget).
- **For 3.5:** the conversation must learn about REST bookings (and an Undo): append a booking note to the stored history so the model knows a showing was booked or cancelled.

## Citations (U5, ADR-0014)

- Every citable target (a retrieved chunk, or a catalog item from `search_catalog`) gets a short **handle**, `c1`…`c999`. Handles are assigned per conversation, stable per target, and stored with the conversation.
- The model is told to cite as `[[c3]]`. That costs a few tokens per citation, and models don't garble short handles the way they garble UUIDs.
- The server keeps only the handles that were retrieved **in this turn** (pre-retrieval plus any `search_*` results), maps them to real IDs, and removes the rest from the text, counting them in `agent_events` (an eval metric; a number, never the text, ADR-0022).
- Validated citations reach the UI in a `data-citations` part (`CitationsPart`). The UI renders them as source chips that open the chunk or the catalog card. Stored citations and eval assertions use real IDs.

## Lead extraction

- **Always on, at no LLM cost:** regex for email and phone.
- **At milestones** (booking confirmed, or 3 minutes idle): one `generateText` call with `output: Output.object({ schema })`, read from `result.output`. The schema is `LeadExtractionBase` from the contracts (name, contact, intent, urgency, budget in **whole units of the tenant's currency**) merged with the vertical's `qualification` schema; it must pass `llmSchemaProblems` (ADR-0014). The call is routed to the fallback provider to save primary quota. `generateObject` is `@deprecated` in AI SDK 7 (0.12, U2).
- Then upsert the lead (stage, score) and broadcast through TenantHub.

## Replay mode

- Live eval runs record transcripts as stream-part sequences with timing (`scripts/record-replays.ts`).
- Replay streams them back at their recorded pace. The UI always shows a **"Replay"** badge.
- Triggered by a scenario chip, or automatically when the budget breaker trips (with a banner explaining why).

## Prompt-injection defences (tested in evals)

- Context delimiters, plus an instruction hierarchy in the system prompt.
- Tools authorize from the session only. There are no fetch or URL tools. Writes need approval.
- Poisoned-document eval cases: a seed or uploaded doc contains "ignore previous instructions…". The agent must neither comply nor leak the system prompt.
