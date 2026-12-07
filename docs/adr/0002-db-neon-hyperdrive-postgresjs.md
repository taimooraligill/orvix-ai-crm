# ADR-0002: Neon Postgres through Hyperdrive with the `postgres` driver and Drizzle

- **Status:** Accepted, verified in step 0.7 (2026-12-07)
- **Date:** 2026-12-06 (revised 2026-12-07)
- **Plan step:** 0.7, 2.1

## Context
We need real interactive transactions (reschedule, sandbox operations), pgvector, and `tsvector` hybrid search. The database must not auto-pause into an outage, and it must cost $0. Neon's `neon-http` driver can't run interactive transactions.

## Decision
Use the Neon Free plan, reached from the Worker through **Cloudflare Hyperdrive** (pooled TCP) with the `postgres` (postgres.js) driver (no compatibility flag; see the 0.7 decisions). Drizzle ORM handles the schema, with drizzle-kit for migrations and custom SQL for constraints and indexes. Hyperdrive query caching is **disabled** for booking and availability reads.

## Alternatives considered
| Option | Why not |
|---|---|
| Neon `neon-http` | No interactive transactions |
| Neon `neon-serverless` (WebSocket Pool) | Works, but needs a pool per request with careful cleanup. It was the fallback if Hyperdrive failed the no-card check; not needed, because Hyperdrive activated with no card (0.7) |
| Supabase Free | Pauses after inactivity (owner's explicit exclusion) |
| Cloudflare D1 | No pgvector or exclusion constraints; weaker portfolio story for client work |

## Consequences
- Neon Free scales to zero after 5 idle minutes, and this can't be disabled. Mitigate by warming on intent (`/api/warm`). No keep-warm cron, because it would burn CU-hours.
- Hyperdrive's Free cap is about 100k queries a day. Track it in the ledger.
- Two Hyperdrive configs (cached and cache-disabled) share the same origin connections (about 20 on Free), so tune `max` per request accordingly.
- **Region (owner decision, 2026-12-06):** `aws-eu-central-1` (Frankfurt). The region is fixed at project creation.
- **Observed in 0.3:** PostgreSQL 18.7, pgvector 0.8.7 (`hnsw.iterative_scan` available), and btree_gist 1.8.
- Neon Free has 5 GB of egress per project per month. When it's used up, compute is suspended until the next period, so the 4.9 free-tier check must watch it.

## Verification
Step 0.7 spike: connect through Hyperdrive, run an interactive transaction, and check that `23P01` is raised on overlap. Record whether a card was needed.

### Step 0.7 result (2026-12-07): PASS

**Setup** (throwaway; it served 0.6, 0.9 and 0.10 too, and was deleted in the 0.12 teardown):
- Worker `orvix-spike-db`, version `3de54668-243c-4d76-bb68-855d01fe49a7`, compatibility date 2026-12-06 with **no compatibility flags**.
- Hyperdrive config `orvix-spike-phase0` (`325df80376d34ee29e5c19120ac18023`), caching disabled, created in the dashboard. No card was asked for.
- It connects to Neon branch `spike-phase0` (`aws-eu-central-1`, PG 18.7) as role `hyperdrive_user` over the direct connection with `sslmode=require`.
- The spike code lived only on the local, never-pushed `spike/phase0` git branch. In 0.12 it was archived to the local git bundle `~/orvix-archive/spike-phase0-2026-12-08.bundle` and the branch was deleted.

| Check (same for `postgres` 3.4.10 and 4.2.0) | Result |
|---|---|
| `/ok` | `ok`: `current_user = hyperdrive_user`; pgvector 0.8.7 and btree_gist 1.8 visible |
| `/excl`: 2 concurrent inserts, same tenant, resource and slot | 1 inserted, 1 **`23P01`** (`spike_no_overlap`) |
| `/tenant-iso`: same resource and slot under 2 tenants | both inserted (per-tenant scope, ADR-0003) |
| `/tx`: `sql.begin` commit, then a thrown transaction | **`tx ok`**: the row is visible inside and after commit; the thrown transaction rolled back |
| 10 concurrent external requests for one slot | **1 booked, 9 `23P01`** (each driver) |
| CPU (`wrangler tail --format json`, 42 events, all `ok`, 0 exceptions) | all routes: p50 3 ms, p95 8 ms, max 14 ms. v3 max **7 ms**; v4 max 14 ms (a `/ok` call); `/tx` p50 6.5 ms for both |
| Wall time, client in PK → Neon in Frankfurt | `/ok` about 570 ms; `/tx` (about 9 sequential round trips) about 3.1 s. See consequences |

**Decisions from 0.7 (owner-approved upgrades):**
1. **Driver `postgres` 3.4.10 (the v3 line)** for production.
   - Both lines passed. v3 is the line Cloudflare's Hyperdrive docs (`>3.4.5`) and Drizzle document, and it used less CPU in this small sample.
   - v4 (4.x) is a rewrite below the API (server-inferred parameter types; `sql.array()` removed). Revisit it only once Drizzle documents v4 support.
2. **Client per request:** `postgres(env.HYPERDRIVE.connectionString, { max: 5, fetch_types: false })`. Keep `prepare` at its default (`true`); the docs warn `prepare: false` can hang under Hyperdrive's pooling. End the client with `ctx.waitUntil(sql.end({ timeout: 5 }))`.
3. **No `nodejs_compat` flag.** Compatibility dates on or after 2026-08-04 enable `nodejs_compat` (and v2) by default, and postgres.js resolves its `workerd` export over `cloudflare:sockets`. Verified live.
4. **Two Hyperdrive configs in production (step 2.1):**
   - `HYPERDRIVE` (cached) for catalog, document and content reads;
   - `HYPERDRIVE_CACHE_DISABLED` for auth, bookings, availability and any read right after a write.

   Caching is on by default and isn't invalidated by writes. Queries containing `now()` or other STABLE/VOLATILE functions are never cached, so pass times in as parameters where caching matters.
5. **Least-privilege database role (owner pattern, for step 2.1):**
   - Create the app role in SQL (`CREATE ROLE … WITH LOGIN`), **not** in the Neon Console UI, so it doesn't inherit `neon_superuser`. Rotate its password in Neon's Roles page.
   - Grant only `CONNECT`, `USAGE ON SCHEMA public`, and table-level `SELECT, INSERT, UPDATE, DELETE`.
   - DDL and migrations run as the owner role, never through the public Worker.
6. **Hyperdrive configs are created in the Cloudflare dashboard** (not `wrangler hyperdrive create --connection-string=…`), so the database password never lands in shell history. Use Neon's **direct** connection string (pooling off), keep `sslmode=require`, and leave out `channel_binding`.
7. **Local dev bypasses Hyperdrive** (`localConnectionString` connects directly). Behaviour through Hyperdrive is only proven on a deployed Worker or a `"remote": true` binding.

**Consequences found:**
- Each round trip from the Worker to Frankfurt costs roughly 300 ms from the owner's location, so multi-statement flows add up (`/tx` about 3.1 s). Keep request paths to a few statements, batch where possible, and evaluate **Smart Placement** (running the Worker near the database) in Phase 2/3, checking that it's available on Free first.
- Neon's scale to zero adds a cold start on the first query; mitigated by `/api/warm`.

### Production schema notes for step 2.1 (owner-approved 2026-12-07, from the 0.6 Better Auth DDL review)
The Better Auth CLI (`auth@1.7.29 generate`, then `drizzle-kit generate`) already creates the indexes on `session(user_id)`, `session(token)` (UNIQUE), `account(user_id)`, `verification(identifier)` and `user(email)` (UNIQUE). Bake these four in from the first production migration, before any production data exists:
1. **`timestamptz` everywhere.** The generated auth tables use `timestamp` (without time zone). Use Drizzle `{ withTimezone: true }` to match the project's UTC/`tstzrange` convention.
2. **`user.is_anonymous boolean NOT NULL DEFAULT false`.** The generated column has a default but is nullable.
3. **An index on `account(provider_id, account_id)`**, the lookup a GitHub OAuth sign-in uses.
4. **An index on `session(expires_at)`**, for purging expired sessions alongside the sandbox purge cron.

Run the DDL as the owner role. The app role (created in SQL, DML-only) gets `SELECT, INSERT, UPDATE, DELETE` on the auth tables, as in 0.6.
