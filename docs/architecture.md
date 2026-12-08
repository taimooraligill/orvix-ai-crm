# Architecture overview

> Status: approved blueprint (2026-12-06). The authoritative plan is `PLAN.md` Part C. This file explains the *why* and the request flows.

## Deployment shape

There is **one Cloudflare Worker** (`apps/platform`):

```
                    ┌────────────────────────── Cloudflare Worker (Free) ───────────────────────────┐
 Browser ──HTTPS──► │ Static Assets (SPA + prerendered landing)                                      │
   │                │ Hono API  /api/*                                                               │
   │  WebSocket     │   middleware: auth(session) → tenant → rateLimit → turnstile → budget          │
   └──────────────► │   routes: chat(SSE) · bookings · pipeline · catalog · knowledge · calendar     │
                    │ ChatAgentDO (SQLite DO, locationHint "enam") — agent loop + provider router    │
                    │   (ADR-0010; /api/chat forwards here and streams the response back)            │
                    │ TenantHub DO (own SQLite class, broadcast only, WS hibernation; ADR-0011)      │
                    │ scheduled(): sandbox purge                                                     │
                    └───────┬───────────────┬───────────────────┬────────────────────────────────────┘
                            │ Hyperdrive    │ AI binding        │ fetch
                            ▼               ▼                   ▼
                    Neon Postgres     Workers AI          Gemini → Groq → (Workers AI)
                    pgvector+gist     bge-m3 embeddings   (provider router)
                    (halfvec, HNSW)   (raw env.AI.run)
                                      + last-resort LLM
```

## Why it's shaped this way

- **A single Worker** means one deploy, no CORS, and no cross-service auth. Static assets don't count against Worker CPU.
- **The agent loop runs in a Durable Object** because the AI SDK tool loop costs 18–284 ms of CPU per request, over the Worker's 10 ms (0.8). The DO absorbed it with no Error 1102. It's created with `locationHint: "enam"`, because Gemini rejects calls from some placements, such as HKG (ADR-0010).
- **SPA rather than SSR**, because the 10 ms CPU limit on Workers Free rules out per-request React rendering. The landing page is prerendered at build time for SEO and LCP.
- **Hono** is portable: the same app runs on Node, Bun, or Vercel for clients who need another host (ADR-0007).
- **Postgres as the source of truth** for bookings, vectors, and telemetry. Hybrid search runs in one SQL query, and the concurrency guarantee is a constraint rather than code.

## Package boundaries (dependency direction)

```
apps/platform ─► packages/{ai, db, contracts, config, ui, core}, verticals/*, agency   (verticals: 1.4a, dev/preview mocks and brand content; agency: 1.5, the theme plugin and the landing page)
packages/ai   ─► packages/{db, contracts, config, core}
packages/db   ─► packages/{contracts, core}
packages/evals─► packages/{ai, db, contracts, config}
packages/config ─► packages/{contracts, core} (+ zod)   (core: 1.4a, relative time and UUIDv5 for fixtures)
packages/ui   ─► packages/{core, contracts}   (1.5: the token generator and presets in core; contract types for cards)
verticals/*, agency ─► packages/config   (and, through it, contracts and core)
packages/core ─► (nothing — pure TypeScript, no IO)
packages/contracts ─► zod only
```

**Enforced since 1.2** by `turbo boundaries`, which runs in `pnpm verify` (ADR-0008).
- Each package's `turbo.json` carries one tag, and the root `turbo.json` lists what each tag may depend on.
- Turbo checks the whole dependency closure, so allow lists are transitive (a vertical reaches `contracts` through `config`).
- It also rejects relative imports into another package's files and imports of undeclared packages.
- Change this diagram and the tag rules together.

**Contracts in client code (1.3, ADR-0014, U2).** The landing page and widget import `@orvix-ai-crm/contracts` with `import type` only (0 bytes), and runtime constants (enum arrays, error codes, limits, tool names) from `@orvix-ai-crm/contracts/values`, which never imports Zod (a test enforces it). Admin routes may use runtime schemas in lazy chunks. The Worker validates request bodies once, where untrusted data comes in, and never re-validates its own responses.

## Key flows

| Flow | Doc |
|---|---|
| Chat turn (pre-retrieval → stream → tools → approval → persist) | `docs/ai-orchestration.md` |
| Booking, reschedule, and cancel under concurrency | `docs/data-model.md` → Booking |
| Guest sandbox lifecycle (lazy create, inherit, reset, purge) | `docs/data-model.md` → Sandboxes |
| Realtime board update | Booking confirmed → `ctx.waitUntil` → TenantHub `publish` RPC → thin event `{type, id}` to the tenant's sockets → board refetches the affected TanStack Query data (and refetches everything on reconnect). The Worker checks `Upgrade` and `Origin` before forwarding a socket (ADR-0011) |
| Warm on intent | Landing page mount → `GET /api/warm` (`SELECT 1` through Hyperdrive, plus one tiny HNSW query so the vector index pages are cached: cold 2.1 s vs warm 21 ms in 0.9) to wake Neon while the visitor reads |

## Environments

| Env | Where | DB |
|---|---|---|
| local | `wrangler dev` / Vite dev | Neon dev branch (via local connection string) |
| CI | GitHub Actions | ephemeral Neon branch per run (`scripts/neon-branch.ts`) |
| preview | `wrangler versions upload` | Neon `preview` branch |
| production | `*.workers.dev` | Neon `main` |

Branch counts must stay within the Neon free-plan branch limit (see the ledger).
