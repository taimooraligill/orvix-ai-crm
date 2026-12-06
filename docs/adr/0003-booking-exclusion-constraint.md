# ADR-0003: Prevent double-booking with a Postgres exclusion constraint and HMAC slot tokens

- **Status:** Accepted (pending verification in steps 0.7 and 2.7)
- **Date:** 2026-12-06
- **Plan step:** 2.6, 2.7

## Context
Double-booking must be impossible under concurrent requests from multiple visitors, agents, and admins. App-level check-then-insert is racy, and LLMs can hallucinate times.

## Decision
1. `EXCLUDE USING gist (resource_id WITH =, during WITH &&) WHERE (status='confirmed')`, with `btree_gist` and half-open `tstzrange`.
2. Single-statement create, `INSERT … ON CONFLICT (tenant_id, idempotency_key) DO NOTHING RETURNING *`. Map `23P01` to `SLOT_TAKEN` plus alternatives.
3. Reschedule is a single `UPDATE` with an optimistic `version` check.
4. Booking accepts only **HMAC-signed slot tokens** issued by `check_availability` (they expire and are bound to the tenant).

## Alternatives considered
| Option | Why not |
|---|---|
| `SELECT … FOR UPDATE` and then insert | More round trips; easy to get wrong; doesn't protect other write paths |
| Advisory locks | Must be remembered on every write path |
| A Durable Object per resource as the serializer | Duplicates the source of truth; the DB constraint still needed |
| Temporary holds | Expired holds still block the constraint unless purged; complexity for little demo value. Deferred |

## Consequences
The guarantee holds for every write path (agent, admin, future integrations) without relying on app logic.

## Verification
- Step 0.7: `23P01` observed.
- Step 2.7: 50 concurrent creates give exactly 1 success, 49 `SLOT_TAKEN`, and 0 overlaps.
