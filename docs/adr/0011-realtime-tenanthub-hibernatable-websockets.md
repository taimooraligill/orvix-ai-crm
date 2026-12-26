# ADR-0011: Realtime through a broadcast-only `TenantHub` DO with hibernatable WebSockets

- **Status:** Accepted (verified in step 0.10, 2026-12-08). **Revised 2026-12-09 for step 1.9** (owner: the browser client is built in 1.9b against MSW and stays off in production until 2.13; see "Client (1.9b)"). **Client verified in 1.9b (2026-12-10)** against MSW; owner sign-off on the `127.0.0.1:4522` gate (ADR-0019 "Gate (1.9b)"). **Revised 2026-12-26 for 1.11** (owner, decision 43): a calendar query key and the `availability.changed` event; see "Revision 1.11"
- **Date:** 2026-12-08
- **Plan step:** 0.10 (spike, owner-approved U1, U2, U4, R1), 1.9b (the browser client, against MSW), 2.13 (build), 3.7 (lead broadcast)

## Context
- The CRM board must show a new booking or lead within 2 seconds (PLAN 2.13, 3.7). The fallback is 10-second polling (PLAN B2.11).
- **Polling cost:** one open board tab polling every 10 s makes 8,640 Worker requests a day, about 8.6% of the Free 100,000/day per tab.
- **Durable Object duration on Free is 13,000 GB-s/day**, and a DO is billed for 128 MB whatever it uses. A DO that never sleeps costs 86,400 s × 0.125 GB = **10,800 GB-s/day (83% of the allowance)**. So a realtime hub has to sleep while boards sit idle.
- **What lets a DO sleep** ([lifecycle](https://developers.cloudflare.com/durable-objects/concepts/durable-object-lifecycle/), modified 2026-10-30; checked 2026-12-07):
  - Hibernation needs all of: no pending `setTimeout`/`setInterval`, no unfinished I/O or `waitUntil`, **no open outbound connection**, no standard WebSocket API (`ws.accept()`), and no request in progress. It then happens after about 10 s idle.
  - Hibernated WebSockets stay connected. The next event re-runs the constructor.
  - "Durable Objects that are idle and eligible for hibernation are not billed for duration, even before the runtime has hibernated them" ([pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/), modified 2026-11-13).
- **Hibernation API** ([WebSockets best practices](https://developers.cloudflare.com/durable-objects/best-practices/websockets/), modified 2026-11-18; [State API](https://developers.cloudflare.com/durable-objects/api/state/), modified 2026-09-30):
  - `ctx.acceptWebSocket(ws, tags)` (at most 10 tags of 256 characters each); `ctx.getWebSockets(tag?)`; at most 32,768 hibernatable sockets per DO.
  - `ws.serializeAttachment(value)` survives hibernation, up to 16,384 bytes.
  - `ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"))` answers without waking the DO, and isn't billed for duration.
  - Incoming messages are billed as requests at 20:1; outgoing messages are free; the WebSocket connect is one request. Each RPC call to a DO is one request.
  - `web_socket_auto_reply_to_close` is on by default from compatibility date 2026-04-07. The hibernation example still replies with `close()` in `webSocketClose`.
- **`ChatAgentDO` can't host realtime.** It runs a CPU-heavy agent loop (up to 282 ms per invocation) and holds a DB client during a turn (ADR-0010). Either would keep a hub awake or delay its broadcasts.
- **Cookies ride on WebSocket upgrades.** Browsers send the session cookie on a cross-site WebSocket handshake, and WebSockets aren't covered by CORS. Without an `Origin` check, another site could open a socket as the visitor (cross-site WebSocket hijacking).

## Decision
1. **`TenantHub` is its own SQLite-backed DO class, one per tenant (sandbox or real), and broadcast only** (U1). It holds no DB client, sets no timers, opens no outbound connections, and writes no storage per event, so it's always eligible for hibernation when no event is running.
2. **Interface:**
   - Clients connect through a WebSocket upgrade route under `/api/*` (named in 2.13). The Worker derives the tenant from the session (never from the request), checks the upgrade, and forwards the request to the hub with `stub.fetch`.
   - Server code publishes with the `publish(event)` RPC method, from the booking path and the lead upsert, inside `ctx.waitUntil`.
3. **Hub rules** (U2):
   - `acceptWebSocket(ws, tags)`; per-socket metadata (user, connected-at) goes in `serializeAttachment`, never in memory only.
   - Heartbeat: the client sends `ping` about every 30 s, and `setWebSocketAutoResponse` answers `pong` without waking the hub (verified: 12 pings, no wake). Its job is to detect dead connections: in 0.10 the edge kept a silent socket open for 6.5 minutes, so it isn't needed as a keep-alive.
   - `webSocketClose` replies with `close()` (docs pattern).
   - **Thin events:** `{type, id}` (for example `{type: "lead.upserted", id}`). The board refetches the affected TanStack Query data. On every (re)connect the client does a full refetch, so the hub keeps no event log or replay cursor.
4. **Retries (R1, owner 2026-12-08):** callers of `publish` catch DO errors, make a fresh stub, and retry once with backoff only when `e.retryable` is set and `e.overloaded` isn't ([DO error handling](https://developers.cloudflare.com/durable-objects/best-practices/error-handling/), modified 2026-11-18). Thin events are idempotent, because the board just refetches.
5. **The Worker validates before touching the DO:** a missing `Upgrade: websocket` header gets 426, and an `Origin` outside the app origin gets 403. In production a missing `Origin` is rejected too, because browsers always send it on a WebSocket handshake.
6. **Deploys:** production keeps the default `deferred` code-update strategy (up to 300 s), so in-flight chat turns can finish. A hibernated hub adopts new code on its next event without dropping sockets ([code updates](https://developers.cloudflare.com/durable-objects/deployments/durable-objects-code-updates/); 0.10 probe Survive). The spike itself deploys with `immediate`, so measurements never run stale DO code (U4).

## Client (1.9b; owner, 2026-12-09; ADR-0019 §14)
- **One socket per workspace** to `/api/realtime` (the 1.3 endpoint `realtime.connect`), opened by the workspace layout and shared by every page.
- **Heartbeat:** the client sends `ping` every 30 s (`REALTIME_PING_INTERVAL_MS`) and treats a missing `pong` as a dead connection.
- **Reconnects** use full-jitter backoff from 1 s up to 30 s, and every (re)connect refetches everything (Decision 3: no event log or replay cursor).
- **Events invalidate only what they affect** (TanStack Query keys); an unknown type refetches everything, as the contract requires.
- **Gated by a build constant, `__ORVIX_REALTIME__`:** on in dev and `ORVIX_PREVIEW=1` builds (MSW's `ws.link()` answers), off in production until 2.13 adds the route, so a Phase 2 deploy can't retry a missing route forever. 2.13 flips it with the route and adds the reconnect test listed under Consequences.

- **Built in 1.9b (2026-12-10; ADR-0019 "Implementation (1.9b)"):** `RealtimeSocket` (a missing `pong` by the next 30 s beat drops the connection; full jitter in `[0, min(30 s, 1 s × 2^attempt))`, reset by an open; `online` retries at once) and `RealtimeProcessor` (thin events in 120 ms batches; a changed lead is fetched once and written into every cached list, then only the affected keys refetch; lead queries are left alone while one of the board's own moves is pending, which refetches when it settles). Frames that aren't events (not JSON, no `type`) are ignored; a known type without an `id` counts as unknown. `check:bundle` fails if production names `/api/realtime` or constructs a `WebSocket`.

## Revision 1.11 (owner, 2026-12-26; ADR-0021 D4, ADR-0014 "Revision 1.11")
- **Booking events also refresh the calendar (1.11a):** `booking.created`, `.updated` and `.cancelled` invalidate `["calendar"]` beside the keys they already invalidate.
- **`availability.changed` (1.11b):** a new event type with the agent's ID, published after an agent's hours are saved and after an exception is added or deleted. It invalidates `["calendar"]` and `["availability"]` and never toasts. Older clients see an unknown type and refetch everything, as Decision 3 and the contract require. The hub stays broadcast-only; 2.13 publishes it from the hours and exception routes.

## Alternatives considered
| Option | Why not |
|---|---|
| 10-second polling (B2.11 fallback) | About 8,640 Worker requests a day per open tab, and up to 10 s of lag against the 2 s target |
| Realtime inside `ChatAgentDO` | Its DB client during a turn and its CPU-heavy loop would keep the hub out of hibernation (billing for every idle board) and delay broadcasts behind a 282 ms turn |
| Server-Sent Events from a DO | An open HTTP response keeps the DO in memory, so it's billed for the whole time a board is open |
| Standard WebSocket API (`ws.accept()`) | Blocks hibernation: "will incur duration charges for the entire time the WebSocket is connected" (pricing) |
| Agents SDK `Agent` class or partyserver | More than we need: they add their own tables, scheduling and state sync around about 80 lines of raw Hibernation API. Revisit if the hub grows features |
| Full payloads plus a server event log | More storage writes (Free: 100,000 rows written a day) and replay logic. Thin events plus a refetch on reconnect give the same result with no server state |

## Consequences
- **Positive:**
  - An idle hub with boards open costs 0 GB-s. Heartbeats cost no duration.
  - Broadcasts never wait behind a chat turn.
  - The hub needs no persistence, so a sandbox reset or purge leaves nothing behind.
- **Negative:**
  - A second DO class and migration.
  - One DO request per published event, plus one per connect.
  - One refetch per reconnect.
  - Hub placement follows its first caller (it's created without a `locationHint`). In 0.10 a hub first reached from Pakistan landed in HKG, and broadcasts still arrived within 335 ms.
- **Verified in 0.10:** see below. Still to build and test in 2.13: the session → tenant derivation, the production `Origin` rule (absent `Origin` rejected), R1, and a reconnect refetch.

## Verification
- **0.10 (2026-12-08), Worker `orvix-spike-realtime`, versions `45ea1d58` (v1) and `0c8ff186` (v2), `HubDO` without a `locationHint` (landed in HKG); compatibility date 2026-12-06; `code_update_strategy: immediate`:**
  - **No billing or card prompt** (owner dashboard: 263 invocations, 0 Worker errors, 0.51 ms median CPU).
  - **H0 (broadcast and hibernation):** 16 of 16 `publish` calls reached both clients. After each 25 s idle the next event ran on a new instance (boots 2 → 3 → 4), with both sockets still open and both attachments restored. Broadcast → receipt p50 **200 ms**, max **335 ms**; cold (after hibernation) p50 250 ms, warm p50 196 ms.
  - **H0b (heartbeat):** client A sent 12 `ping`s over 6.5 minutes and got 12 `pong`s; `getWebSocketAutoResponseTimestamp` tracked them. The hub's boot count rose by exactly one (the final state call), so auto-responses didn't wake it. Silent client B (no data for 390 s) was **not** dropped by the edge.
  - **H1/H2 (why the hub holds no DB client):** with a default-options postgres.js client the hub stayed the same instance after 30 s and 90 s idle (in memory and billed); after `release()` it hibernated within 25 s. With `idle_timeout: 5` it hibernated within 30 s.
  - **Sec:** missing `Upgrade` → 426 and `Origin: https://evil.example` → 403, both from the Worker; the allowed origin → 101.
  - **Survive:** a deploy (`SPIKE_VERSION` v1 → v2) while the hub was hibernated with 2 heartbeating clients: no client saw a close, and the next `publish` ran v2 on a new instance and reached both.
  - **CPU (tail):** Worker `/ws` and `/publish` max 1 ms; DO `publish` ≤ 1 ms, upgrade ≤ 7 ms (including a DB connect in H1/H2), close events 0 ms.
- Results (`spikes/realtime/results/`) are in the local archive bundle `~/orvix-archive/spike-phase0-2026-12-08.bundle` (0.12; never pushed).
- **1.9b (2026-12-10), the browser client against MSW's `ws.link()`:** node tests on fake timers (heartbeat, dead connection, full-jitter bounds with fast-check, the reset after an open, stop and `retryNow`) and against the mock hub (a booking made elsewhere, the assistant's own booking, the board's own move, `?live=demo`, `?live=reconnect` with a full refetch, an unknown event type); probes for an ignored unknown type, no refetch after a reconnect, a missing pong, no jitter and the client on in production all failed as designed. Gate: Live → Reconnecting… → Live in about 3.5 s with one announcement each, the change made while refused refetched, CLS 0. Still for 2.13: the session → tenant derivation, the production `Origin` rule, R1 and the reconnect test against the real hub.
