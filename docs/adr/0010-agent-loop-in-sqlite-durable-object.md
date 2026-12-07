# ADR-0010: Run the agent loop in a SQLite-backed Durable Object with an explicit `locationHint`

- **Status:** Accepted (verified in step 0.8; retrieval placement and DB latency added in 0.9; **revised 2026-12-08 in 0.10:** class split from realtime (U1), a turn-scoped DB client (U3) and a retry rule (R1), verified in 0.10; granularity decided in 3.5)
- **Date:** 2026-12-07
- **Plan step:** 0.8 (spike, owner-approved option 1 and placement), 0.9 (retrieval placement), 0.10 (DB-client lifetime, class split), 3.1, 3.3, 3.5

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

- **DO lifecycle and billing** ([lifecycle](https://developers.cloudflare.com/durable-objects/concepts/durable-object-lifecycle/), modified 2026-10-30; [pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/); checked 2026-12-07):
  - A DO leaves memory about 10 s after going idle only when nothing is pending: no `setTimeout`/`setInterval`, no unfinished I/O or `waitUntil`, and **no open outbound connection**.
  - Otherwise it's evicted after 70–140 s idle, but each pending operation (TCP socket, timer, fetch, RPC, `waitUntil`) blocks eviction for up to 15 minutes from its start, billed throughout (compatibility dates ≥ 2026-10-01).
  - Duration billing stops once the DO is eligible for hibernation.
- **postgres.js 3.4.10** (source, `cf/src/connection.js` and `index.js`):
  - Every connection arms a `max_lifetime` timer (random 30–60 min by default) next to its socket. `idle_timeout` closes the socket and cancels its idle, lifetime and connect timers.
  - An unprepared parameterized statement is always described first (2 round trips), even with `prepare: false`. Statements are cached per connection, and `.describe()` stores the statement in that cache.

## Decision
1. The chat **agent loop** (router, `streamText`, tools, approvals) runs inside a **SQLite-backed Durable Object** (`ChatAgentDO`). The outer Worker authenticates, rate-limits, then forwards the request to the DO stub and returns the DO's streamed `Response` unchanged.
2. Every chat DO is created with **`locationHint: "enam"`** by default (owner, 2026-12-07), so Gemini is reachable. The hint is honoured only when an ID is first created, so it must be passed on every `get()`, and changing it needs new DO names.
3. **Granularity** (per conversation, per sandbox tenant, or alongside TenantHub) is decided in **3.5**. A DO runs one request's CPU at a time, so a per-tenant DO for the public seed tenant could serialize visitors.
4. **Query-time retrieval runs in the DO too** (owner, 0.9, 2026-12-07): the query embedding and the one-statement hybrid SQL. Measured: bge-m3 retrieval p50 **435 ms** from the `enam` DO vs **827 ms** from the stateless Worker (Lahore colo).
   - **0.9 (superseded):** a DO-held postgres.js client kept its socket and prepared statements across requests, so hybrid SQL took **~106 ms vs ~210 ms**. The owner's guardrail was a short `idle_timeout` (5–10 s), so idle DOs aren't kept awake.
   - **0.10 (owner, 2026-12-08, U3): a turn-scoped client replaces it.**
     - The research above shows a held client pins the DO for up to 15 minutes per idle period with default options (socket plus `max_lifetime` timer), about 112 GB-s each.
     - With a 5–10 s `idle_timeout`, the prepared statements are gone before the next turn anyway, since turns are usually further apart than that.
     - So each turn opens one client (`max: 1`) and runs `.describe()` on the retrieval statement in parallel with the bge-m3 call. The query then costs one round trip after the embedding.
     - `sql.end()` runs in a `finally` block, so aborted or errored turns can't leak a socket or timer. `idle_timeout: 5` is a backstop.
     - **Verified in 0.10 (probes D and E):** turn-scoped DOs were evicted by the 20 s check, with a billed window of 0.4–0.8 s per call, against about 5.2 s for `idle_timeout: 5` alone and "until released" for a default-options client. With `.describe()` in parallel with a 300 ms embedding stand-in, the retrieval query took **95 ms (1 round trip)**, so the turn took 395 ms vs 493 ms.
     - **Nuance:** `.describe()` keeps the connection busy for **2 round trips** although it resolves after 1. postgres.js resolves on the statement description, then sends Sync and waits for ReadyForQuery. So a query issued right after a sequential `.describe()` still took 183 ms. The saving needs the embedding call to last at least connect + 2 round trips (about 280 ms from MIA; bge-m3 is about 316 ms), and is never slower than opening the connection alone. Start the describe no later than the embedding call; 3.3 re-verifies on the real hybrid query.
5. **Retries (owner, 2026-12-08, R1).** The Worker's forward to this DO catches errors, makes a fresh stub, and retries once with backoff only when `e.retryable` is set and `e.overloaded` isn't, and only before the response starts streaming ([DO error handling](https://developers.cloudflare.com/durable-objects/best-practices/error-handling/), modified 2026-11-18). In 0.10, 1 of about 75 DB-backed DO calls failed with `Network connection lost.` after the DO call was canceled at 12.3 s.
6. **Realtime isn't in this class** (owner, 2026-12-08, U1). `TenantHub` is a separate broadcast-only DO class (ADR-0011), so this DO's turn-time DB socket and CPU never keep a hub out of hibernation or delay a broadcast.

## Alternatives considered
| Option | Why not |
|---|---|
| Agent loop in the stateless Worker | 18–284 ms CPU per request against a 10 ms cap (0.8 measurements); risks Error 1102 under load |
| Cut Worker CPU (hide reasoning, cache schemas, one step per HTTP request, non-streaming tool steps) | Fixed cost alone is about 15–18 ms per two-step turn; fragile at best |
| Workers Paid ($5/month, 5 min CPU) | Breaks the $0 rule. It's the documented escape for paid client deployments, not for the demo |
| DO without a `locationHint` | Placement follows the first caller; HKG blocks Gemini |
| `locationHint: "weur"` (near Neon in Frankfurt) | Gemini worked from LHR, but a `weur` hint can also land in an EEA data centre, which 0.8 didn't test. DB latency from `enam` is now measured (~88–95 ms per round trip, 0.9/0.10), and the turn-scoped client keeps a turn to about one query round trip. Revisit in 3.5 only if that becomes a bottleneck, and test Gemini from an EEA landing first |
| Cross-turn held DB client with `idle_timeout` 5–10 s (0.9 design) | It pins the DO while the socket is open, and with defaults up to 15 minutes per idle period. A short idle timeout loses the prepared statements before the next turn anyway. Replaced by the turn-scoped client (0.10 U3) |
| `createAI` built-in `fallback` | Would route Gemini and Groq through AI Gateway (a new service in the path); our router already fails over before the first chunk |

## Consequences
- **Positive:**
  - The outer Worker stays at **0–1 ms CPU** (max 1 ms across every captured `/chat-do` event).
  - The DO absorbed **up to 282 ms CPU per invocation** with every event `ok`, 0 exceptions and no Error 1102. SQLite storage worked and persisted across redeploys.
  - The deploy with the `new_sqlite_classes` migration showed no billing or card prompt.
- **Negative:**
  - DO free quotas apply: 100,000 requests/day and 13,000 GB-s/day of duration (ledger), and a streaming turn holds the DO for its wall time (1–9 s).
  - An `enam` DO is one transatlantic round trip from Neon in Frankfurt: **~88 ms per round trip measured in 0.9** (EWR), versus ~280 ms from a Pakistan-colo Worker. Keep DB round trips per turn low (pre-retrieval in one statement; the turn-scoped client with `.describe()` running in parallel with the embedding call, 0.10 U3).
  - **Deploys:** after a deploy, the DO kept running the previous code for more than 60 s (0.9), while the Worker switched within seconds. This is the documented default: DO code updates are `deferred` by up to 300 s ([code updates](https://developers.cloudflare.com/durable-objects/deployments/durable-objects-code-updates/)). Production keeps `deferred` so in-flight turns finish; spikes deploy with `immediate` (0.10 U4). Version-gate DO behaviour changes.
  - The visitor's `request.cf.country` must be passed from the Worker to the DO explicitly, for the EEA/CH/UK chain (ADR-0009). Inside the DO the request isn't the visitor's.
  - `wrangler tail` drops many DO events (sampling): 0.8 captured 10 of about 29 at first. Use Workers Logs for complete numbers.
- **To verify:** ~~DB round-trip latency from an `enam` DO~~ (0.9: ~88 ms); ~~idle eviction with the turn-scoped client vs a held client~~ (0.10 probe E); the `.describe()` saving on the real hybrid query (3.3; 0.10 verified it on a simple statement); concurrency for the chosen granularity (3.5); ~~same class as TenantHub or separate~~ (separate, ADR-0011).
- **Placement varies within `enam`:** ORD (0.8), EWR (0.9), MIA (0.10), at about 88–95 ms per round trip to Neon. Gemini has only been tested from ORD and LHR (0.8); 3.1 re-checks from wherever the chat DO lands.

## Verification
- **0.8 (2026-12-07), Worker `orvix-spike-ai`, versions `44835e46`, `b3def993`, `14bd4913`:**
  - `/chat-do` turns: Groq 120b 10/10 request-1 tool behaviour; Flash-Lite 14/15; GLM 8/10.
  - CPU (tail): outer Worker p50 0 / max 1 ms; DO p50 34 / p95 194 / max 282 ms.
  - All captured events `ok`, 0 exceptions, no Error 1102.
  - `/where` from the DO (via `1.1.1.1/cdn-cgi/trace`): default and `apac` HKG, `enam` ORD, `weur` LHR.
  - SQLite `turns` row count increased on every turn.
- Results (`spikes/ai/results/`) are in the local archive bundle `~/orvix-archive/spike-phase0-2026-12-08.bundle` (0.12; never pushed).
- **0.9 (2026-12-07), Worker `orvix-spike-embed`, versions `5371f167` … `aed31116`, DO `EmbedProbeDO` (`locationHint: "enam"`, ran in **EWR**):**
  - `SELECT 1` round trips to Neon (Frankfurt) through Hyperdrive: DO **~88 ms**; Worker (LHE) **~280 ms**. The first query on a fresh client adds connection setup (DO ~10 ms, Worker up to ~1.2 s cold).
  - Parameterized statements: 2 round trips the first time on a client, 1 after. A DO-held client stayed at 1 round trip across requests (DO ~94 ms, ~106 ms for the hybrid query).
  - Retrieval (bge-m3 embedding + hybrid SQL) p50: DO 435 ms / max 620 ms; Worker 827 ms / max 1,403 ms.
  - CPU: DO `/search` p50 4 / p95 6 ms; outer Worker 0 ms when forwarding; bake-off 36–46 ms and scale test 42 ms in the DO. All 455 events `ok`.
- Results (`spikes/embed/results/`) are in the local archive bundle `~/orvix-archive/spike-phase0-2026-12-08.bundle` (0.12; never pushed).
- **0.10 (2026-12-08), Worker `orvix-spike-realtime`, versions `45ea1d58` and `0c8ff186`, DO `EvictProbeDO` (`locationHint: "enam"`, ran in **MIA**):**
  - **Eviction (probe E, 2 runs, a fresh DO per cell, checked once):** modes "nothing held", turn-scoped client with `sql.end()` in `finally`, and `idle_timeout: 5` were all evicted at every check (20, 45, 100 and 200 s). A held client with postgres.js defaults was still in memory at 20, 45, 100 and 200 s, in both runs.
  - **Billed window (tail wall time per setup call):** nothing held 0.3–0.6 s; turn-scoped 0.4–0.8 s; `idle_timeout: 5` 5.1–5.2 s; default options 20.8–200.8 s, i.e. until the probe released the client.
  - **Round trips (probe D, 10 iterations):** `SELECT 1` ~96 ms; a cold parameterized query 192 ms; after a sequential `.describe()` (92 ms) still 183 ms; open-only in parallel with 300 ms then the query: 493 ms total; `.describe()` in parallel: query **95 ms**, 395 ms total.
  - **Errors:** 1 setup (`idle_timeout: 5` mode) was canceled after 12.3 s (DO CPU 22 ms), and the Worker returned `Network connection lost.` after 19.6 s. The owner's Observability view shows the same single error at 19:27 UTC.
  - CPU: DO setup ≤ 22 ms, probe ≤ 2 ms; describe probe 57–72 ms (20 connections per call). Outer Worker max 1 ms.
- Results (`spikes/realtime/results/`) are in the local archive bundle `~/orvix-archive/spike-phase0-2026-12-08.bundle` (0.12; never pushed).
