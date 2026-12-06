# ADR-0002: Neon Postgres through Hyperdrive with the `postgres` driver and Drizzle

- **Status:** Accepted (pending verification in step 0.7)
- **Date:** 2026-12-06
- **Plan step:** 0.7

## Context
We need real interactive transactions (reschedule, sandbox operations), pgvector, and `tsvector` hybrid search. The database must not auto-pause into an outage, and it must cost $0. Neon's `neon-http` driver can't run interactive transactions.

## Decision
Use the Neon Free plan, reached from the Worker through **Cloudflare Hyperdrive** (pooled TCP) with the `postgres` (postgres.js) driver and `nodejs_compat`. Drizzle ORM handles the schema, with drizzle-kit for migrations and custom SQL for constraints and indexes. Hyperdrive query caching is **disabled** for booking and availability reads.

## Alternatives considered
| Option | Why not |
|---|---|
| Neon `neon-http` | No interactive transactions |
| Neon `neon-serverless` (WebSocket Pool) | Works, but needs a pool per request with careful cleanup. **Fallback** if Hyperdrive fails the no-card check |
| Supabase Free | Pauses after inactivity (owner's explicit exclusion) |
| Cloudflare D1 | No pgvector or exclusion constraints; weaker portfolio story for client work |

## Consequences
- Neon Free scales to zero after 5 idle minutes, and this can't be disabled. Mitigate by warming on intent (`/api/warm`). No keep-warm cron, because it would burn CU-hours.
- Hyperdrive's Free cap is about 100k queries a day. Track it in the ledger.
- **Region (owner decision, 2026-12-06):** `aws-eu-central-1` (Frankfurt). The region is fixed at project creation.
- **Observed in 0.3:** PostgreSQL 18.7, pgvector 0.8.7 (`hnsw.iterative_scan` available), and btree_gist 1.8.
- Neon Free has 5 GB of egress per project per month. When it's used up, compute is suspended until the next period, so the 4.9 free-tier check must watch it.

## Verification
Step 0.7 spike: connect through Hyperdrive, run an interactive transaction, and check that `23P01` is raised on overlap. Record whether a card was needed.
