# ADR-0003: Prevent double-booking with a Postgres exclusion constraint and HMAC slot tokens

- **Status:** Accepted, revised 2026-12-06 to scope by tenant (verified in step 0.7; pending in steps 2.7 and 2.10)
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
- **Step 0.7 (2026-12-07): PASS.** Through Hyperdrive to Neon (PG 18.7, btree_gist 1.8), with `EXCLUDE USING gist (tenant_id WITH =, resource_id WITH =, during WITH &&) WHERE (status = 'confirmed')`, for both postgres.js 3.4.10 and 4.2.0:
  - two concurrent inserts gave 1 success and 1 **`23P01`**;
  - the same resource and slot under two tenants gave both successes (the per-tenant scope works);
  - 10 concurrent requests for one slot gave **1 booked and 9 `23P01`**.
  - Details are in ADR-0002.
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

**Consequence and resolution.** On its own, the per-tenant key would not block a sandbox booking that overlaps a **seed** booking, because they carry different `tenant_id` values.
- **Resolved 2026-12-06 (owner):** clone the seed tenant's few bookings (about 5–10 rows) into the sandbox in the same transaction that creates it, on the guest's first write. All overlap prevention then stays inside this one exclusion constraint. Heavy rows (documents, chunks, catalog items, vectors) remain zero-copy. Guests can also reschedule or cancel the seeded bookings.
- Before the first write, availability reads the seed bookings directly. After it, availability reads only the sandbox's bookings.
- **Rejected:** a cross-tenant `INSERT … WHERE NOT EXISTS` guard or a trigger. Both put part of the guarantee outside the constraint.
- **Linked leads (owner decision, 2026-12-06):** the seed leads referenced by the cloned bookings are cloned in the same transaction, and `lead_id` is remapped to them. No FK crosses tenants, and every seeded booking keeps a real CRM lead card.

**Verification (2.10).**
- Two sandboxes book the same resource and slot, and both succeed.
- A sandbox can't read another sandbox's bookings.
- A sandbox booking that overlaps a cloned seed booking returns `SLOT_TAKEN`.
- Rescheduling or cancelling a clone leaves the seed rows unchanged.
- The step 2.7 race test (within one tenant) is unchanged.
