# Data model

> Authoritative table list: `PLAN.md` C2.1. This file covers the constraints, the concurrency model, and sandbox inheritance in detail.
> Status: design. Implemented in Phase 2 (steps 2.1–2.10). Verify the actual Neon extension versions in step 2.1.

## Extensions

- `vector` (pgvector 0.8.7): `halfvec(1024)` bge-m3 embeddings with an HNSW `halfvec_cosine_ops` index (ADR-0004).
  - Tenant-filtered search relies on `hnsw.iterative_scan = relaxed_order`, set as a **role-level default** on the app role in the migration (a session `SET` doesn't work through Hyperdrive), plus a `MATERIALIZED` CTE re-sort.
  - Verified in 0.9: iterative scan `off` returned 0 of 20 rows for a 1% tenant; `relaxed_order` returned 20/20.
- `btree_gist`: lets a GiST exclusion constraint combine `uuid =` with `tstzrange &&`.

## Multi-tenancy

- Every business table has `tenant_id`.
- **Seed tenants:** one per vertical, `is_sandbox=false`, read-only for guests.
- **Sandbox tenants:** `is_sandbox=true`, `parent_tenant_id = seed`, `expires_at = now() + 24h`.
- Repository access goes through `scoped(db, tenantId)` or `inheritedScope(db, sandboxId, parentId)`. Raw table access from routes is not allowed.
- `tenantId` always comes from the authenticated session (middleware). It never comes from request bodies or LLM tool arguments.

## Booking: concurrency by construction

```sql
ALTER TABLE bookings ADD CONSTRAINT bookings_no_overlap
  EXCLUDE USING gist (tenant_id WITH =, resource_id WITH =, during WITH &&)
  WHERE (status = 'confirmed');
-- Scoped per tenant so guest sandboxes are fully isolated (ADR-0003, revised 2026-12-06).
```

| Operation | Statement | Conflict behaviour |
|---|---|---|
| Create | `INSERT … ON CONFLICT (tenant_id, idempotency_key) DO NOTHING RETURNING *` | `23P01` → 409 `SLOT_TAKEN` + 3 nearest alternatives; an empty RETURNING (idempotent replay) → fetch and return the original |
| Reschedule | `UPDATE bookings SET during=$new, version=version+1 WHERE id=$id AND tenant_id=$t AND version=$v AND status='confirmed'` | `23P01` → `SLOT_TAKEN`; 0 rows (stale or cancelled) → `STALE_VERSION` (`status` added in 1.11, owner: without it a cancelled booking's time could move) |
| Cancel | `UPDATE … SET status='cancelled'` | The freed range is bookable immediately (partial constraint) |

Notes:
- **Range bounds:** `[start, end)` (half-open), so back-to-back slots don't conflict. Buffers are added to `during` when the slot is generated (from `services.buffer_min`).
- **Slot tokens** (`packages/core`) are an HMAC-SHA256 with the server secret over `{tenantId, resourceId, serviceId, startISO, endISO, exp}`, plus the `conversationId` when `check_availability` made them in a live conversation (1.12, ADR-0022). Never the `conversation_key`: a token is signed, not encrypted. The booking service reads the key from `conversations`, within the session's tenant, when it writes the `booking` row. Verification happens before any SQL.
- **Availability for a reschedule (1.11, ADR-0014 "Revision 1.11"):** `GET /api/availability` may name `excludeBookingId`, so the showing's own range doesn't block the times next to it. The server checks the booking belongs to the session's tenant (else `NOT_FOUND`). A token for an overlapping time used for a create still fails at insert with `SLOT_TAKEN`.
- **Time off doesn't cancel (1.11, ADR-0021 D7):** a blackout stops new slots in its range; bookings already there stay confirmed until someone cancels or moves them.
- **Proof test (step 2.7):** 50 concurrent creates for one slot must give exactly 1 success, 49 `SLOT_TAKEN`, and zero overlapping confirmed rows (checked with a self-join `&&` query).

## Catalog items

- `catalog_items` holds structured listings: properties for real estate, treatments for the clinic, packages for the salon.
- Exact filters (price range, bedrooms, area, category) run as SQL over typed columns and `attributes` jsonb (GIN). Hot keys may become typed generated columns.
- **Listing content (1.3, ADR-0014):** `price_interval` (`one_time` sale or `month` rent), a plain-text `description`, `highlights`, a display `location` (jsonb: label, fictional street address, area, locality, region, postal code, country) and `media` (jsonb: cover-first images with alt text and intrinsic size, plus an optional walkthrough clip with a poster). The LLM sees only trimmed excerpts.
- **RAG sync:** each item renders to a `documents` row (`source_type='catalog'`, `catalog_item_id`) through a vertical template. Its chunks carry `catalog_item_id`, so citations can deep-link to the property card.
- Editing an item re-renders and re-embeds only that item's chunks.

- **Media (1.4a, ADR-0014 revision):** each image carries responsive `variants` (`{url, width, type}`) and a `credit` (author, source, `https:` links) or `null`; a clip carries a `credit`. In 1.4b, listing photos are hotlinked from Unsplash (Imgix sizes) and the three walkthrough clips are self-hosted static assets.

## Leads: budgets for buyers and renters

- `budget_min_cents` / `budget_max_cents` with `budget_interval` (`one_time` for a purchase, `month` for rent; null without a budget) since 1.4a (ADR-0014 U2), so a renter's $2,800 is never read as a purchase price.

## Demo seed data (1.4a, ADR-0015)

- Seed rows come from the vertical's fixture files. IDs are **UUIDv5 of `vertical/kind/key`**, so they are stable across runs and different in a copied vertical.
- Dates are **relative to the moment they are materialized** (bookings roll to open days; DST-safe), so the browser mocks and `pnpm fixtures:validate` never go stale.
- **To decide in 2.2/2.10:** seed bookings written to Neon are materialized at seed time and go stale in the database. Re-anchor them when a sandbox clones them (C2.3), or re-seed on deploy; never with a cron against Neon.

## Sandboxes: zero-copy inheritance

**Inheritable entities:** `documents`, `chunks`, `catalog_items`, `services`, `resources`, `availability_rules`.
- **Agents (`resources`) are inherited read-only** (1.11): a sandbox reads the seed tenant's agents and never copies or hides one (`tenant_overrides` has no `resource` entity). PLAN C2.3 lists them too.
- **Weekly hours (`availability_rules`) are copy-on-write per agent** (1.11, ADR-0021): saving an agent's hours inserts sandbox-owned rules for that agent and a hide override for each of the seed's rules for that agent. The contract's `Resource.origin` reports where that agent's hours come from (`own` after a save).

Read rule (implemented once in `packages/db`):

```sql
WHERE t.tenant_id IN (:sandbox_id, :parent_id)
  AND NOT EXISTS (
    SELECT 1 FROM tenant_overrides o
    WHERE o.sandbox_id = :sandbox_id AND o.entity = :entity AND o.entity_id = t.id AND o.hidden)
```

| Guest action on an inherited row | Effect |
|---|---|
| Edit | Insert a sandbox-owned copy, plus `tenant_overrides(hidden=true)` for the original; re-embed only the copy's chunks |
| Delete | Add only `tenant_overrides(hidden=true)` |
| Create | A normal sandbox-owned insert (uploads capped at 20 KB of text and 3 documents) |

**To decide in 2.3/2.10 (recorded in 1.10, ADR-0020):** after a copy-on-write edit the copy is a new row, so it can have a new ID, while existing bookings (`catalog_item_id`), leads (intent text), conversation citations and chat memory still point at the hidden original. Decide how those references resolve (follow the copy, keep the original's snapshot, or give the copy the original's ID under a tenant-scoped key). `tenant_overrides` holds no link from the original to its copy (why 1.10 declined a "Restore demo version" action; "Reset demo" covers it).

**Mutable data stored per sandbox:** bookings, leads, availability exceptions, conversations, messages, uploads, overrides. **Not `agent_events`:** its rows belong to the root tenant and outlive the sandbox (1.12, ADR-0022; see "Telemetry tables").

**Lifecycle:**
- **Lazy create** happens on the guest's first write. Read-only browsing creates nothing.
- **Reset:** `DELETE FROM tenants WHERE id = :sandbox` (cascade), and the next write creates a fresh sandbox.
- **Purge:** a cron trigger deletes tenants where `is_sandbox AND expires_at < now()`, and `agent_events` rows older than 62 days.
- **Cap:** about 200 active sandboxes (configurable). Past the cap, the oldest are evicted.

**Booking interplay (decided 2026-12-06):** sandboxes are 100% isolated. Resources are inherited (the same `resource_id`), but the exclusion constraint includes `tenant_id`, so different sandboxes never contend for a slot.
- A guest never sees other guests' bookings, not even as anonymous busy blocks.
- **Seed bookings are cloned on first write** (about 5–10 rows, in the same transaction that creates the sandbox). This keeps all overlap prevention inside the one exclusion constraint, and lets guests reschedule or cancel seeded bookings.
  - Before the first write, availability reads the seed bookings. After it, availability reads only the sandbox's bookings.
  - The seed rows themselves are never modified.
  - **Linked leads are cloned too** (owner decision, 2026-12-06). The seed leads those bookings reference are copied in the same transaction, and the clones' `lead_id` is remapped to them. No FK crosses tenants, and every seeded booking keeps a real CRM lead card. See ADR-0003.
- **Availability exceptions are cloned too** (owner, 2026-12-26, decision 43; ADR-0021 D2). The seed tenant's exceptions are copied in the same transaction as the bookings. Like bookings, they are dated rows: before the first write availability reads the seed's exceptions, after it only the sandbox's own, and they are re-anchored with the bookings (above). They carry no origin badge; deleting one deletes the guest's copy, and a reset restores the seed's.
- **For 2.10:** a sandbox's first write that targets a seed row's ID (cancelling or moving a seed booking, deleting a seed exception) resolves that ID to its clone in the same transaction.
- Seed bookings, their linked leads and the seed's availability exceptions are the **only** sandbox clones. Documents, chunks, catalog items, and vectors stay zero-copy.

## Telemetry tables

- **`agent_events`** (1.12, ADR-0022) has one row per reply, LLM call, tool call, retrieval, and booking made from a live conversation, with `trace_id` per turn. It feeds the Insights page.
  - **Whose:** `root_tenant_id` = `CASE WHEN is_eval THEN id ELSE coalesce(parent_tenant_id, id) END`: a sandbox's rows count for its seed tenant, a real client's for itself, an eval tenant's for itself, even when its parent is the seed tenant.
  - **How long:** 62 days. The rows survive expiry, Reset and eviction, because nothing in them references the sandbox. An eval run deletes its own rows and then its tenant; the purge and the cap leave `is_eval` tenants out, because these rows hold them with `ON DELETE RESTRICT`. Each run first deletes test tenants older than one day, which a broken-off run left behind.
  - **What:** codes, counts and times. No text, no `err.message`, no IP hash, no lead, booking, listing, conversation or reference ID. `conversation_key` is a random number the server draws; it links the rows of one conversation to each other and to nothing else once the sandbox is gone. Neither it nor `trace_id` ever leaves the database: not in a token, an answer or a log line.
  - **How it's read:** totals by day, never rows, for the root tenant of the session. Percentiles are `percentile_disc`.
  - **Indexes:** `(root_tenant_id, created_at)`.
- **`tenants.counting_since`** is the day of a root tenant's first live conversation, written once. Insights compares with an earlier period only when counting had begun by its first day.
- `usage_counters` holds daily per-provider request and token counts. It feeds the budget breaker only: it has no tenant and no model.
- `eval_runs` and `eval_results` are written by `packages/evals`. A run carries its vertical, its number of cases and `suite` (`full` or `partial`); Insights shows full runs only.
