# ADR-0003: Prevent double-booking with a Postgres exclusion constraint and HMAC slot tokens

- **Status:** Accepted, revised 2026-12-06 to scope by tenant (pending verification in steps 0.7, 2.7, and 2.10)
- **Date:** 2026-12-06
- **Plan step:** 2.6, 2.7, 2.10

## Context
Double-booking must be impossible under concurrent requests from multiple visitors, agents, and admins. App-level check-then-insert is racy, and LLMs can hallucinate times.

## Decision
1. `EXCLUDE USING gist (tenant_id WITH =, resource_id WITH =, during WITH &&) WHERE (status='confirmed')`, with `btree_gist` and half-open `tstzrange`. (Revised from `(resource_id, during)`; see "Revision 2026-12-06" below.)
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

## Revision 2026-12-06: per-tenant scope for guest isolation (owner decision, step 2.10)

**Context.** Guest sandboxes inherit the seed tenant's resources (the same `resource_id`). Under the original constraint, every visitor's bookings shared one global calendar. That leaks other guests' activity into the demo and creates cross-visitor contention.

**Decision.** Sandboxes are 100% isolated.
- The constraint key becomes `(tenant_id, resource_id, during)`.
- A guest sees seed bookings (read-only busy time) plus their own bookings. They never see other guests' bookings, not even as anonymous busy blocks.
- Two visitors never contend for a slot. Within any single tenant, double-booking is still impossible by construction.

**Alternatives considered.**
| Option | Why not |
|---|---|
| Keep `(resource_id, during)`; show other guests' bookings as anonymous busy blocks | Cross-visitor contention and visible noise in a demo; the owner rejected it |
| Sandbox-owned copies of resources | Copies resources plus `availability_rules` per guest; breaks zero-copy and complicates the inheritance reads |

**Consequence and open item.** The per-tenant key no longer blocks a sandbox booking that overlaps a **seed** booking, because they carry different `tenant_id` values. Slot generation and slot tokens already exclude seed busy time, but that is an app-level check. The proposed DB-level guard is that the sandbox booking `INSERT … SELECT … WHERE NOT EXISTS (overlapping confirmed parent-tenant booking on the same resource)` runs as one statement mapped to `SLOT_TAKEN`; a trigger is the alternative. The owner confirms it at step 2.10 (`PLAN.md` Part E, question 1).

**Verification (2.10).** Two sandboxes book the same resource and slot, and both succeed. A sandbox can't read another sandbox's bookings. A sandbox booking that overlaps a seed booking returns `SLOT_TAKEN`. The step 2.7 race test (within one tenant) is unchanged.
