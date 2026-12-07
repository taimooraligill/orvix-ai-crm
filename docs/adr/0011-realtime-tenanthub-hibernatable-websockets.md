# ADR-0011: Realtime through a broadcast-only `TenantHub` DO with hibernatable WebSockets

- **Status:** Accepted (pending verification in step 0.10)
- **Date:** 2026-12-08
- **Plan step:** 0.10 (spike, owner-approved U1, U2, U4), 2.13 (build), 3.7 (lead broadcast)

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
   - Heartbeat: the client sends `ping` about every 30 s, and `setWebSocketAutoResponse` answers `pong` without waking the hub. 0.10 measures the edge idle timeout.
   - `webSocketClose` replies with `close()` (docs pattern).
   - **Thin events:** `{type, id}` (for example `{type: "lead.upserted", id}`). The board refetches the affected TanStack Query data. On every (re)connect the client does a full refetch, so the hub keeps no event log or replay cursor.
4. **The Worker validates before touching the DO:** a missing `Upgrade: websocket` header gets 426, and an `Origin` outside the app origin gets 403. In production a missing `Origin` is rejected too, because browsers always send it on a WebSocket handshake.
5. **Deploys:** production keeps the default `deferred` code-update strategy (up to 300 s), so in-flight chat turns can finish. A hibernated hub adopts new code on its next event without dropping sockets ([code updates](https://developers.cloudflare.com/durable-objects/deployments/durable-objects-code-updates/); 0.10 probe Survive). The spike itself deploys with `immediate`, so measurements never run stale DO code (U4).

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
  - Hub placement follows its first caller (it's created without a `locationHint`). That's fine against a 2 s target; 0.10 records where it lands.
- **To verify (0.10):** broadcast to 2 clients; hibernation with sockets kept and attachments restored; auto-response heartbeats don't wake the hub; a DB client blocks hibernation (H1/H2); the edge idle timeout; broadcast latency; the 426/403 checks; deploy survival.

## Verification
- **0.10 (pending):** Worker `orvix-spike-realtime`, probes H0, H0b, H1/H2, Sec and Survive (PLAN 0.10). Results go here and in the ledger.
