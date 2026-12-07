# ADR-0010: Run the agent loop in a SQLite-backed Durable Object with an explicit `locationHint`

- **Status:** Accepted (verified in step 0.8; retrieval placement and DB latency added in 0.9; granularity decided in 3.5)
- **Date:** 2026-12-07
- **Plan step:** 0.8 (spike, owner-approved option 1 and placement), 0.9 (retrieval placement), 3.1, 3.3, 3.5

## Context
- **Workers Free allows 10 ms of CPU per HTTP request** (ledger). In 0.8 the AI SDK 7 tool loop running **directly in the Worker** measured:
  - Groq two-step turns: 26–41 ms (warm), 76 ms on a fresh isolate, 68 ms at 103 stream chunks; 18–25 ms even with reasoning hidden;
  - GLM-4.7-flash (`low`): **284 ms** at 265 chunks;
  - a model about **15–18 ms fixed per two-step turn + 0.5–1 ms per streamed chunk**.
  The fixed part alone is over the cap, so stream tuning can't fix it. Nothing was killed during the spike, but 0.6 showed that Cloudflare tolerates bursts at first and then returns Error 1102.
- **Durable Objects** are documented with a CPU budget of **30 s per invocation**, including a Free column ([DO limits](https://developers.cloudflare.com/durable-objects/platform/limits), checked 2026-12-07). The [DO FAQ](https://developers.cloudflare.com/durable-objects/reference/faq) says DOs have "the same per invocation CPU limits as any Workers". The pages conflict, so it had to be measured.
- Workers Free can create **SQLite-backed DOs only** (`new_sqlite_classes`).
- **A DO runs in one place, chosen when its ID is first created.** Google geolocates the DO's outbound IP, not the visitor's:
  - a DO first reached from Pakistan landed in **HKG**, and every Gemini call returned `400 User location is not supported for the API use`;
  - a fresh DO created with `locationHint: "enam"` ran in **ORD** and Gemini worked;
  - `weur` ran in **LHR** and Gemini worked; `apac` ran in **HKG** and Gemini was blocked.

## Decision
1. The chat **agent loop** (router, `streamText`, tools, approvals) runs inside a **SQLite-backed Durable Object** (`ChatAgentDO`). The outer Worker authenticates, rate-limits, then forwards the request to the DO stub and returns the DO's streamed `Response` unchanged.
2. Every chat DO is created with **`locationHint: "enam"`** by default (owner, 2026-12-07), so Gemini is reachable. The hint is honoured only when an ID is first created, so it must be passed on every `get()`, and changing it needs new DO names.
3. **Granularity** (per conversation, per sandbox tenant, or alongside TenantHub) is decided in **3.5**. A DO runs one request's CPU at a time, so a per-tenant DO for the public seed tenant could serialize visitors.
4. **Query-time retrieval runs in the DO too** (owner, 0.9, 2026-12-07): the query embedding and the one-statement hybrid SQL. Measured: bge-m3 retrieval p50 **435 ms** from the `enam` DO vs **827 ms** from the stateless Worker (Lahore colo).
   - **A DO-held postgres.js client (owner-approved, with a Free-tier guardrail).** postgres.js describes every not-yet-prepared parameterized statement first, which costs one extra round trip on a fresh client. A client held by the DO instance kept its socket and prepared statements across requests, so hybrid SQL took **~106 ms vs ~210 ms**.
   - **Guardrail (owner):** an open socket may keep an idle DO from being evicted or hibernating, which would burn the 13,000 GB-s/day duration allowance. So the held client must use a short `idle_timeout` (5–10 s) and handle reconnects. Revisit together with DO granularity in 3.5. The idle-eviction behaviour is an owner caveat, not yet measured; verify it in 3.3/3.5.

## Alternatives considered
| Option | Why not |
|---|---|
| Agent loop in the stateless Worker | 18–284 ms CPU per request against a 10 ms cap (0.8 measurements); risks Error 1102 under load |
| Cut Worker CPU (hide reasoning, cache schemas, one step per HTTP request, non-streaming tool steps) | Fixed cost alone is about 15–18 ms per two-step turn; fragile at best |
| Workers Paid ($5/month, 5 min CPU) | Breaks the $0 rule. It's the documented escape for paid client deployments, not for the demo |
| DO without a `locationHint` | Placement follows the first caller; HKG blocks Gemini |
| `locationHint: "weur"` (near Neon in Frankfurt) | Gemini worked from LHR, but a `weur` hint can also land in an EEA data centre, which 0.8 didn't test. Revisit when DB latency is measured |
| `createAI` built-in `fallback` | Would route Gemini and Groq through AI Gateway (a new service in the path); our router already fails over before the first chunk |

## Consequences
- **Positive:**
  - The outer Worker stays at **0–1 ms CPU** (max 1 ms across every captured `/chat-do` event).
  - The DO absorbed **up to 282 ms CPU per invocation** with every event `ok`, 0 exceptions and no Error 1102. SQLite storage worked and persisted across redeploys.
  - The deploy with the `new_sqlite_classes` migration showed no billing or card prompt.
- **Negative:**
  - DO free quotas apply: 100,000 requests/day and 13,000 GB-s/day of duration (ledger), and a streaming turn holds the DO for its wall time (1–9 s).
  - An `enam` DO is one transatlantic round trip from Neon in Frankfurt: **~88 ms per round trip measured in 0.9** (EWR), versus ~280 ms from a Pakistan-colo Worker. Keep DB round trips per turn low (pre-retrieval in one statement, the held client).
  - **Deploys:** after a deploy, the DO kept running the previous code for more than 60 s (0.9), while the Worker switched within seconds. Version-gate DO behaviour changes, and don't assume a deploy is instant.
  - The visitor's `request.cf.country` must be passed from the Worker to the DO explicitly, for the EEA/CH/UK chain (ADR-0009). Inside the DO the request isn't the visitor's.
  - `wrangler tail` drops many DO events (sampling): 0.8 captured 10 of about 29 at first. Use Workers Logs for complete numbers.
- **To verify:** ~~DB round-trip latency from an `enam` DO~~ (0.9: ~88 ms); idle eviction with a held DB socket and `idle_timeout` (3.3/3.5); concurrency for the chosen granularity (3.5); whether WebSocket Hibernation and TenantHub belong in the same class or a separate one (0.10).

## Verification
- **0.8 (2026-12-07), Worker `orvix-spike-ai`, versions `44835e46`, `b3def993`, `14bd4913`:**
  - `/chat-do` turns: Groq 120b 10/10 request-1 tool behaviour; Flash-Lite 14/15; GLM 8/10.
  - CPU (tail): outer Worker p50 0 / max 1 ms; DO p50 34 / p95 194 / max 282 ms.
  - All captured events `ok`, 0 exceptions, no Error 1102.
  - `/where` from the DO (via `1.1.1.1/cdn-cgi/trace`): default and `apac` HKG, `enam` ORD, `weur` LHR.
  - SQLite `turns` row count increased on every turn.
- Results are on the local `spike/phase0` branch (`spikes/ai/results/`, never pushed).
- **0.9 (2026-12-07), Worker `orvix-spike-embed`, versions `5371f167` … `aed31116`, DO `EmbedProbeDO` (`locationHint: "enam"`, ran in **EWR**):**
  - `SELECT 1` round trips to Neon (Frankfurt) through Hyperdrive: DO **~88 ms**; Worker (LHE) **~280 ms**. The first query on a fresh client adds connection setup (DO ~10 ms, Worker up to ~1.2 s cold).
  - Parameterized statements: 2 round trips the first time on a client, 1 after. A DO-held client stayed at 1 round trip across requests (DO ~94 ms, ~106 ms for the hybrid query).
  - Retrieval (bge-m3 embedding + hybrid SQL) p50: DO 435 ms / max 620 ms; Worker 827 ms / max 1,403 ms.
  - CPU: DO `/search` p50 4 / p95 6 ms; outer Worker 0 ms when forwarding; bake-off 36–46 ms and scale test 42 ms in the DO. All 455 events `ok`.
- Results are on the local `spike/phase0` branch (`spikes/embed/results/`, never pushed).
