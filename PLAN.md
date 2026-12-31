# PLAN.md — Orvix AI CRM: AI-Native CRM & Booking Agent + AI Eval Harness

> Master blueprint and single source of truth. Approved 2026-12-06.
> Official name `orvix-ai-crm` (renamed from the placeholder `relay` on 2026-12-06). Package scope `@orvix-ai-crm/*`.
> Repo: `https://github.com/taimooraligill/orvix-ai-crm` (public, remote `origin`). Local path: `~/Desktop/orvix-ai-crm`.
> Rules for executing this plan live in `CLAUDE.md`. Live status lives in `PROGRESS.md`.
> Do not deviate from this file without the owner's explicit approval. If they approve a change, update this file and the matching ADR.

---

## Part A — Mission and constraints

**Mission.** The repo has two jobs.

1. **Flagship engineering repo.** It demonstrates *provable* correctness:
   - Concurrency-safe booking (double-booking is impossible).
   - Grounded RAG with validated citations.
   - A deterministic tool layer.
   - Published eval metrics.
   - A low-latency streaming UI.
2. **Agency demo and white-label template.**
   - A visitor sees the agent qualify a lead and book a slot within 30 seconds, with no signup.
   - Cloning the template for a new vertical takes about 2 hours or less.

**Hard constraints.**

- **$0 a month, no credit card anywhere.** Use commercial-friendly free tiers only, with no auto-pausing outages.
- **Design-first.** Every page and state is previewed and signed off on mobile and desktop before backend wiring.
- **100% synthetic data.** A provider abstraction lets paid client deployments swap in zero-data-retention keys through env vars.
- **Claude Code discipline:**
  - `CLAUDE.md` stays under 150 lines.
  - Specs live in `docs/`.
  - Hooks and deny rules in `.claude/settings.json`.
  - Skills in `.claude/skills/`.

**Locked decisions** (see `docs/adr/`):

| Topic | Decision |
|---|---|
| Hosting | One Cloudflare Worker (static assets + Hono API) on `*.workers.dev`; public GitHub repo (ADR-0001, ADR-0007) |
| Flagship vertical | Real estate, US market (property showings, buyer qualification); clinic and salon added in Phase 4. The second demo vertical uses a European locale, so switching verticals shows multi-region white-labeling (owner, 2026-12-08; ADR-0013) |
| Auth | Better Auth: anonymous guest sessions plus owner GitHub OAuth. No passwords (ADR-0005) |
| Guest scope | Per-visitor sandbox with zero-copy inheritance from the seed tenant, 24-hour TTL, reset button |
| DB | Neon Postgres (pgvector + btree_gist) through Cloudflare Hyperdrive and the `postgres` driver (ADR-0002) |
| Double-booking | Postgres exclusion constraint, scoped per tenant: `(tenant_id, resource_id, during)` (ADR-0003, revised 2026-12-06) |
| Guest booking visibility | 100% isolated sandboxes. A guest sees seed busy slots plus their own bookings only, never other guests' bookings (not even as anonymous busy blocks), and never contends with other visitors (decided 2026-12-06, ADR-0003) |
| Repo and naming | `orvix-ai-crm` (renamed from `relay`); public repo `taimooraligill/orvix-ai-crm`; package scope `@orvix-ai-crm/*` |
| Git workflow | Commit locally after each verified step. `git push` is ask-first: summarize the diff and check results, then ask before pushing to `origin`. Never push throwaway `spike/` branches. Author: "Taimoor Ali" with the GitHub noreply email (confirmed for this public repo) |
| Embeddings | Workers AI `@cf/baai/bge-m3` (1024-d, stored as `halfvec`), raw `env.AI.run`, kept separate from the chat-LLM quota. Chosen in the 0.9 bake-off for latency and reliability (ADR-0004) |
| Replay | Recorded real transcripts, always labelled "Replay"; never presented as live (ADR-0006) |

---

## Part B — Critical review (why the stack looks like this)

### B1. $0 traps found and fixes

| Original idea | Trap | Fix |
|---|---|---|
| Cloudflare Pages | Pages Functions is the legacy path | One Worker with Static Assets via `@cloudflare/vite-plugin` |
| R2 object storage | **Confirmed 2026-12-06:** "Add R2 subscription" requires a payment method and preauthorization terms. That breaks the no-card rule. | No R2 in the demo. SOP text goes in Postgres (size-capped). Keep a `BlobStore` port so paid clients can use an R2 adapter. |
| Neon `neon-http` driver | Can't run interactive transactions | Hyperdrive + `postgres` (postgres.js 3.4.10). No compatibility flag is needed with dates on or after 2026-08-04. A cache-disabled Hyperdrive config serves booking, availability and auth reads (verified in 0.7). |
| "Neon doesn't pause" | Free compute scales to zero after 5 minutes of idle, and this can't be disabled. A keep-warm cron would use up the CU-hours. | Warm on intent: the landing page calls `GET /api/warm` on load. Never run a keep-warm cron. |
| Better Auth email/password | JS scrypt hashing can exceed the 10 ms CPU limit per request on Workers Free | No passwords. Anonymous plugin for guests, GitHub OAuth for the owner. |
| Gemini as the only LLM | Free-tier limits are per project, shown only in AI Studio, and change without notice. **The free tier may not serve users in the EEA, CH or UK** (Gemini terms). | Provider chain (ADR-0009; order revised in 0.8): `gemini-3.5-flash-lite` → `gemini-3.8-flash` → Groq `gpt-oss-120b` → `gpt-oss-20b` → Workers AI `glm-4.7-flash` → Replay. EEA/CH/UK visitors skip Gemini. Model IDs come from env/config only (verified in 0.3; see the ledger). |
| Gemini embeddings | Share the chat quota; embeddings can't fall back across models; the free tier can't serve EEA/CH/UK users | Workers AI bge-m3 (0.9 bake-off; ADR-0004). Store `embedding_model` per chunk; a model change means a re-index job. |
| "Deterministic tool-calling" | LLMs are not deterministic | A deterministic *tool layer*: Zod arguments, HMAC slot tokens, session-derived authorization, idempotency keys, human approval before writes |
| Vercel Hobby (owner asked) | Hobby is personal, non-commercial use only; an agency demo is commercial | Stay on Cloudflare. Hono and the AI SDK stay portable to Vercel **Pro** for paying clients (ADR-0007). |

### B2. Architecture upgrades (all approved)

1. **Exclusion constraint.** `EXCLUDE USING gist (tenant_id WITH =, resource_id WITH =, during WITH &&) WHERE (status='confirmed')`. A single `INSERT` is race-proof, and SQLSTATE `23P01` maps to `SLOT_TAKEN` plus three alternatives. Scoping by `tenant_id` keeps guest sandboxes fully isolated from each other (see C2.3).
2. **Opaque HMAC slot tokens.** `book_appointment` accepts only a token issued by `check_availability`, so the model can't invent a time.
3. **Human-in-the-loop writes.** `book_appointment`, `reschedule_booking` and `cancel_booking` require approval (split from `reschedule_or_cancel` in 1.3, U6, ADR-0014). The UI shows a confirmation card built only from server-verified slot data (D3), and the visitor's click executes the write.
4. **Pre-retrieval.** Hybrid retrieval runs in parallel with session load and its results are injected with chunk IDs. This saves one LLM round-trip per turn (quota and TTFT). `search_knowledge_base` stays available for refinement.
5. **Validated citations.** The model cites short handles, `[[c3]]` (1.3, U5, ADR-0014): handles are assigned per conversation and map to chunk or catalog-item IDs on the server. The server removes handles that weren't retrieved in the turn, and evals assert this.
6. **Lead extraction at milestones only.** Regex picks up email and phone. One `generateText` call with `output: Output.object({ schema })` runs on booking or after 3 minutes idle, never on every turn. (`generateObject` is `@deprecated` in AI SDK 7.1.1: "Use `generateText` with an `output` setting instead"; 0.12.)
7. **Multi-tenant from day one.** `tenant_id` comes from the session, never from LLM arguments. The `scoped(db, tenantId)` repository wrapper is tested.
8. **Guest sandbox with zero-copy inheritance** (see C2.3).
9. **Honest replay mode.** Scenario chips plus the automatic fallback when the daily budget breaker trips, always labelled.
10. **Time zones.** Store UTC `tstzrange`; each tenant has an IANA timezone. A deterministic date resolver handles phrases like "next Tue afternoon", and fast-check property tests cover DST.
11. **Realtime CRM.** One SQLite-backed `TenantHub` Durable Object per tenant acts as a WebSocket hub using the Hibernation API. It's its own DO class and broadcast only (no DB client or timers, so it can always hibernate), with thin events and an `Origin` check (ADR-0011, 0.10). The fallback is 10-second polling.
12. **Embeddable `widget.js`.** A Shadow-DOM web component (Phase 4).
13. **`catalog_items`.** Structured listings (properties, treatments, packages) with exact SQL filtering, synced into RAG.

### B3. Cuts and deferrals

- No Storybook; use a `/__preview` route plus MSW instead.
- No Vectorize; there's no hybrid keyword search there.
- No Queues or Workflows in v1.
- No LLM-as-judge for anything deterministic.
- No Postgres RLS in v1 (optional hardening, noted in `docs/security.md`).

---

## Part C — Architecture blueprint

### C1. Stack

- **App:** React 19, Vite, TanStack Router (SPA), and TanStack Query. The landing route is prerendered.
- **API:** Hono on one Cloudflare Worker, with an `hono/client` typed RPC client.
- **UI:** Tailwind v4, shadcn/ui (Radix), and OKLCH CSS-variable tokens (the white-label surface). Plus dnd-kit and Recharts.
- **AI:** Vercel AI SDK **7** with `@ai-sdk/google`, `@ai-sdk/groq`, and **`createAI` from `agents/models/ai-sdk`** for Workers AI. It provides streaming, Zod tools, tool approval, and `useChat`.
  - **Adapter change (owner, 2026-12-07, step 0.8):** `workers-ai-provider` is deprecated and feature-frozen ([Cloudflare changelog 2026-10-21](https://developers.cloudflare.com/changelog/post/2026-10-21-createai/)). Its replacement, `createAI`, is a full AI SDK `ProviderV4`, so it fits `createProviderRegistry`. It sends `@cf/` models through the auto-created AI Gateway `default`; we set `collectLog: false` (ledger).
  - **Agent loop in a Durable Object (owner, 2026-12-07, step 0.8, ADR-0010):** the tool loop costs 18–284 ms of CPU per request, over the Worker's 10 ms, so it runs in a SQLite-backed `ChatAgentDO` created with `locationHint: "enam"` (an unhinted DO landed in HKG, where Gemini is blocked). The outer Worker only forwards the request and streams the response back (0–1 ms CPU).
  - **Approval (U1, owner, 2026-12-07):** use the call-level `toolApproval` setting of `streamText`. Tool-level `needsApproval` is deprecated in AI SDK 7.
  - **Signed approvals (U2):** `experimental_toolApprovalSecret` (secret `TOOL_APPROVAL_SECRET`). Server-persisted history is the source of truth in 3.5, so the client sends only `{approvalId, approved}`.
- **DB:** Drizzle ORM and drizzle-kit, `postgres` via Hyperdrive, and Neon (`vector`, `btree_gist`).
- **Auth and abuse protection:** Better Auth (anonymous plugin + GitHub), Turnstile, and the Workers Rate Limiting binding.
- **Tooling:** pnpm workspaces, Turborepo, TypeScript strict, Biome, Vitest, fast-check, Playwright, and `@axe-core/playwright`.
  - **Node:** 22 (`.nvmrc` = `22`, `engines.node` = `>=22.14`). The owner chose to stay on Node 22 rather than move to Node 24 (2026-12-06).
  - **pnpm:** 10.x, pinned exactly with its checksum in `packageManager`. Corepack is used only as the bootstrap, because Node 25+ no longer ships it and pnpm 10 can manage its own version from that field. pnpm 12 (the npm `latest` tag) can't be launched by Node 22's bundled corepack 0.31; moving to it later needs a corepack upgrade and the owner's approval.
  - **pnpm supply chain** (`pnpm-workspace.yaml`; setting names verified at pnpm.io/10.x/settings):
    - `allowBuilds` lists the only dependencies that may run install scripts (`esbuild`, `workerd`; add others deliberately).
    - `strictDepBuilds: true` fails the install on an unreviewed build script.
    - `minimumReleaseAge: 2880` installs only versions at least 2 days old.
  - **Biome v2:** a single root `biome.json` (`"root": true`, reads `.gitignore`). Packages that need their own settings add a nested config with `"extends": "//"` instead of override blocks. Markdown is excluded from Biome so it doesn't reformat docs or skill front matter.
  - **Turborepo:** task logic lives in each package's `package.json`. The root scripts only call `turbo run …` (`dependsOn: ["^…"]`).
  - **TypeScript 7.0.2** (the native compiler), shared through a pnpm catalog. The old JS compiler API is gone in 7.x, so any tool that needs it must be checked first (ADR-0008).
  - **pnpm catalogs:** shared dev-tool versions (`typescript`, `vitest`, `@types/node`) are defined once under `catalog:` in `pnpm-workspace.yaml`. Each package declares them as `"catalog:"`.
  - **Just-in-time internal packages:**
    - Each package's `exports` points at `./src/index.ts`. There is no build step and no emitted `.d.ts`.
    - Vite and Vitest compile the packages on use, and `typecheck` is `tsc -b` with `noEmit` (set in `tsconfig.base.json`). If `tsc -b` ever conflicts with `noEmit`, fall back to `tsc --noEmit` per package; don't emit declarations.
    - The pure packages (`core`, `contracts`) and the runtime packages (`ai`, `ui`) set `"types": []`, so Node globals fail type-checking there. Only `db`, `config`, and `evals` get `@types/node`.
  - **Standalone Node scripts** (`scripts/`, `packages/evals` runners) run through `tsx`, so Node 22.14 can import the `.ts` internal packages directly.
- **Why not Next.js/OpenNext or TanStack Start:** bundle size and startup time (platform limits: 64 MiB uncompressed and 1 s startup; our own budgets: 3 MiB compressed and 400 ms startup, enforced by `pnpm check:bundle` from 0.11), and SSR CPU against the 10 ms budget. See ADR-0001.

**Versions:** none are pinned in this plan. Look up actual versions at install time with `pnpm view <pkg> version` and record them in `package.json`. Never invent a version.

### C2. Monorepo layout

```
orvix-ai-crm/
├─ CLAUDE.md  PLAN.md  PROGRESS.md
├─ apps/platform/                 # THE one deployable Worker
│  ├─ wrangler.jsonc              # HYPERDRIVE, HYPERDRIVE_CACHE_DISABLED, AI, RATE_LIMITER, TENANT_HUB + ChatAgentDO (SQLite DOs), ASSETS, crons
│  ├─ src/worker/                 # Hono: routes/, middleware/{auth,tenant,ratelimit,turnstile,budget}, do/{TenantHub,ChatAgentDO}.ts, scheduled.ts
│  ├─ src/client/                 # SPA routes: landing, app/{pipeline,catalog,knowledge,calendar,insights}, __preview
│  ├─ src/widget/                 # embeddable web component (Phase 4)
│  └─ scripts/check-bundle-size.ts  # `pnpm check:bundle` gate, co-located with the Worker it measures (owner, 0.11 U9)
├─ packages/
│  ├─ core/       # PURE domain (no IO): slots, date resolver, slot tokens, lead scoring
│  ├─ contracts/  # Zod schemas: every API payload, tool input/output, chat part, realtime event; Zod-free `/values` for clients (ADR-0014)
│  ├─ db/         # drizzle schema, SQL migrations, scoped repos, inheritance reads, hybrid search SQL
│  ├─ ai/         # provider router, agent loop, tools, prompt loader, ingest/retrieve, citation validator
│  ├─ ui/         # tokens, shadcn components, chat/booking/property cards
│  ├─ config/     # VerticalConfig schema, field lists, loader, validator CLI (`./node` = file checks)
│  └─ evals/      # runner, YAML cases, assertions, reporters, record/replay fixtures
├─ agency/        # @orvix-ai-crm/agency: the Orvix Systems brand layer (brand.ts, assets/) (1.2)
├─ verticals/{real-estate,clinic,salon}/   # each a workspace package @orvix-ai-crm/vertical-<key> (1.2, ADR-0013)
│  # index.ts brand.ts copy.ts terminology.ts services.ts booking-rules.ts catalog.ts qualification.ts agent.ts
│  # assets/mark.svg  prompts/system.md  seed/{docs/*.md, catalog.json, leads.json, bookings.json}  evals/cases.yaml
├─ scripts/   # seed.ts, neon-branch.ts, white-label-new.ts, record-replays.ts, free-tier-check.ts
├─ e2e/       # pictures against the approved version and the checks that look at pages (1.14b); journeys (2.12)
├─ docs/      # specs + free-tier-ledger.md + adr/
├─ .claude/   # settings.json, hooks/, skills/
└─ .github/workflows/  # ci.yml, evals-live.yml, deploy.yml
```

### C2.1 Database schema (Neon)

```
tenants(id uuid pk, slug uniq, vertical_key, display_name, timezone, is_sandbox bool,
        parent_tenant_id fk tenants null, owner_user_id null, expires_at null,
        is_eval bool, counting_since date null, created_at)   -- is_eval, counting_since: 1.12 (ADR-0022)
-- Better Auth tables: user (+isAnonymous), session, account, verification
memberships(user_id, tenant_id, role[owner|admin|viewer], pk(user_id, tenant_id))

services(id, tenant_id, key, name, duration_min, buffer_min, price_cents null, currency, active)
resources(id, tenant_id, key, name, kind[agent|staff|room], role_title null, avatar_url null)   -- key, role_title, avatar_url: 1.3 (ADR-0014)
availability_rules(id, tenant_id, resource_id, weekday 0-6, start_local time, end_local time, valid_from, valid_to)
availability_exceptions(id, tenant_id, resource_id, during tstzrange, kind[blackout|extra])

catalog_items(id, tenant_id, title, subtitle, category, price_cents, currency,
              price_interval[one_time|month], attributes jsonb, summary, description, highlights text[],
              location jsonb null, media jsonb, active, created_at, updated_at)
  -- price_interval, description, highlights, location, media: 1.3 (ADR-0014; owner portfolio-realism rule)
  -- media images: {url, alt, width, height, variants[{url, width, type}], credit|null}; video adds credit (1.4a)
  GIN(attributes jsonb_path_ops); btree(tenant_id, category, price_cents)
  -- hot filters may get typed generated columns (e.g. bedrooms int GENERATED ALWAYS AS ((attributes->>'bedrooms')::int) STORED)

bookings(id, tenant_id, resource_id, service_id, lead_id, catalog_item_id null, during tstzrange not null,
         status[confirmed|cancelled], ref_code, idempotency_key, created_via[agent|admin|widget],
         version int, created_at, updated_at)
  EXCLUDE USING gist (tenant_id WITH =, resource_id WITH =, during WITH &&) WHERE (status = 'confirmed')
  UNIQUE(tenant_id, idempotency_key); UNIQUE(tenant_id, ref_code)

leads(id, tenant_id, name, email, phone, stage[new|qualified|booked|won|lost], intent,
      urgency[low|med|high], budget_min_cents, budget_max_cents, budget_interval[one_time|month] null,
      score, qualification jsonb,   -- budget_interval: 1.4a (U2; renters' budgets are monthly)
      source[agent|widget|admin|seed],
      conversation_id, created_at, updated_at)
conversations(id, tenant_id, lead_id null, mode[live|replay], ip_hash, turnstile_ok, turn_count,
              conversation_key uuid, created_at)   -- conversation_key: random, drawn by the server (1.12, ADR-0022)
messages(id, conversation_id, role, content, parts jsonb, citations jsonb, created_at)
agent_events(id, root_tenant_id fk tenants on delete restrict, conversation_key uuid, trace_id, step,
             kind[reply|llm|tool|retrieval|booking], mode[live|replay], provider, model, tool_name,
             status, tokens_in, tokens_out, ttft_ms, latency_ms, error_code, created_at)
  -- 1.12 (ADR-0022): outlives the sandbox, kept 62 days. No FK to conversations; codes, counts and times only
  -- conversation_key and trace_id never leave the database: not in a token, an answer or a log line
  btree(root_tenant_id, created_at)

documents(id, tenant_id, title, source_type[upload|seed|catalog], catalog_item_id null,
          content_text, checksum, version, status[pending|ready|failed], created_at)
chunks(id, tenant_id, document_id, catalog_item_id null, ordinal, heading_path, content, token_count,
       embedding halfvec(1024), embedding_model,
       tsv tsvector GENERATED ALWAYS AS (to_tsvector('english', content)) STORED)
  HNSW(embedding halfvec_cosine_ops); GIN(tsv); btree(tenant_id, document_id)

tenant_overrides(sandbox_id, entity[document|chunk|catalog_item|service|availability_rule],
                 entity_id, hidden bool, pk(sandbox_id, entity, entity_id))

eval_runs(id, vertical_key, git_sha, mode[replay|live], suite[full|partial], provider, model, k,
          cases, passed_first, passed_every, p50_ms, p95_ms, tokens, started_at)
  -- vertical_key, suite and counts instead of rates: 1.12 (ADR-0022). Insights shows full runs only
eval_results(run_id, case_id, attempt, passed, failures jsonb, latency_ms, tokens)
usage_counters(day date, provider, requests, tokens, pk(day, provider))
```

**HNSW trap (verified in 0.9, ADR-0004).** HNSW filters after the scan, so a tenant filter can return too few rows: forced HNSW with iterative scans `off` returned 0 of 20 rows for a 1% tenant.
- **Fix:** the migration sets `ALTER ROLE <app role> SET hnsw.iterative_scan = 'relaxed_order'`. A session `SET` doesn't work through Hyperdrive. Queries use the pgvector README's `MATERIALIZED` CTE re-sort (`ORDER BY distance + 0`). Per-query overrides use `set_config(…, true)` inside a transaction.
- With this, relaxed scans returned 20/20 at recall 1.0. For very selective filters the planner itself picks the btree and an exact sort.

### C2.2 Booking and concurrency

1. `check_availability(service, range)` calls `core.generateSlots(rules, exceptions, bookings, tz)` (pure). It returns at most 6 HMAC tokens over `{tenant, resource, service, start, end, exp=15m}`. In a live conversation the token also carries the conversation's own ID, so the booking service knows, without asking the client, which bookings came from one. It never carries the `conversation_key`, because a token is signed, not encrypted (1.12, ADR-0022).
2. **One booking service, two entry points (D1, ADR-0014).** In chat, the visitor approves the card and `book_appointment` runs with the tool-call ID as its idempotency key. Without the LLM (the widget slot picker fed by `GET /api/availability`, or admin), the client sends `POST /api/bookings {slotToken, contact, catalogItemId, idempotencyKey}` with a client UUID.
3. The server verifies the HMAC and expiry, then runs `INSERT … ON CONFLICT (tenant_id, idempotency_key) DO NOTHING RETURNING *`.
   - `23P01` returns 409 `SLOT_TAKEN` with 3 nearest alternatives.
   - A replayed idempotency key returns the original booking.
4. **Reschedule:** `UPDATE bookings SET during=$new, version=version+1 WHERE id=$id AND version=$v AND status='confirmed'`. This is atomic against the constraint; a cancelled row matches nothing and answers `STALE_VERSION` (`status` added 2026-12-26, owner, 1.11: without it a cancelled booking's time could move). **Cancel:** `status='cancelled'`.
5. **Guest ownership:** `ref_code` plus the email on file.
6. **Proof:** 50 concurrent inserts for one slot yield exactly 1 success, 49 `SLOT_TAKEN`, and 0 overlaps (step 2.7).

### C2.3 Guest sandboxes: zero-copy inheritance

- **Seed tenant** (read-only, one per vertical) owns `documents`, `chunks`, `catalog_items`, `services`, `resources`, `availability_rules`, `availability_exceptions`, and seed leads and bookings.
- **Sandbox creation.** A sandbox tenant is created lazily on the guest's **first write**: `is_sandbox=true`, `parent_tenant_id=seed`, `expires_at=now()+24h`. Heavy rows (documents, chunks, catalog items, vectors) are never copied. The **only** clones are the seed tenant's few bookings (about 5–10 rows), the seed leads those bookings link to, and the seed's availability exceptions (a few rows; owner, 2026-12-26, decision 43), copied in the same transaction (see "Bookings and isolation").
- **Inheritable reads** (documents, chunks, catalog_items, services, resources, availability_rules) query `tenant_id IN (:sandbox, :parent)` and exclude anything in `tenant_overrides` where `hidden=true`. Implemented once in `packages/db` (`inheritedScope`). Agents (`resources`) are inherited read-only: never copied or hidden (corrected 2026-12-26 to match `docs/data-model.md`). Saving an agent's weekly hours copies that agent's rules and hides the originals; `Resource.origin` reports where the hours come from (ADR-0014 "Revision 1.11").
- **Edit or delete of an inherited row.** Editing inserts a sandbox-owned copy plus a hide override for the original. Deleting adds only the hide override. Vectors are never cloned. An edited document re-embeds only its own chunks.
- **Mutable guest data** (bookings, leads, availability exceptions, conversations, messages, uploads, overrides) is stored under the sandbox only.
- **Counts outlive it (owner, 2026-12-29, decision 50; ADR-0022).** `agent_events` belongs to the **root tenant** (`CASE WHEN is_eval THEN id ELSE coalesce(parent_tenant_id, id) END`: a test run is its own root, even with the demo as its parent), so its rows survive expiry, Reset and eviction. They hold codes, counts and times: no text, no names, no IP hash, no lead, booking or reference ID. Insights shows only totals of them, by day.
- **Bookings and isolation (owner decision, 2026-12-06).** Sandboxes are 100% isolated from each other.
  - A guest never sees another guest's bookings, not even as anonymous busy blocks.
  - The exclusion constraint is scoped per tenant, `(tenant_id, resource_id, during)`, so two visitors never contend for the same slot. Inside any one tenant (sandbox, seed, or a real client tenant), double-booking stays impossible by construction.
  - **Seed bookings are cloned into the sandbox on first write** (owner decision, 2026-12-06). There are only about 5–10 rows, inserted in the same transaction that creates the sandbox. All overlap prevention then lives inside the single `btree_gist` exclusion constraint, with no cross-tenant trigger or `NOT EXISTS` guard. Guests can also reschedule or cancel the seeded bookings, which is a better demo.
    - **Before the first write** (read-only browsing, no sandbox yet), availability reads the seed tenant's bookings directly.
    - **After it**, availability reads only the sandbox's own bookings (the clones plus the guest's), never seed plus sandbox, so seed busy time isn't counted twice.
    - Guests may only cancel or reschedule bookings in **their own** sandbox. The seed tenant's rows are never modified.
    - **Linked leads are cloned too** (owner decision, 2026-12-06). The seed leads referenced by the cloned bookings are copied into the sandbox in the same transaction, and each cloned booking's `lead_id` is remapped to its cloned lead. Every pre-seeded booking stays linked to a real CRM lead card, no FK crosses tenants, and the sandbox stays small. Documents, chunks, and catalog items remain zero-copy inherited.
    - **Availability exceptions are cloned too** (owner decision, 2026-12-26, decision 43; ADR-0021 D2). They are dated rows like bookings: before the first write availability reads the seed's exceptions, after it only the sandbox's, re-anchored with the bookings. No origin badge; a delete deletes the guest's copy.
    - **A first write aimed at a seed row's ID** (a seed booking, a seed exception) resolves to its clone in the same transaction (2.10).
- **Reset** deletes the sandbox tenant (cascade). **Purge cron** deletes expired sandboxes, and `agent_events` older than 62 days. Active sandboxes are capped at about 200 (configurable); past the cap, the oldest are evicted. Both leave `is_eval` tenants out (1.12, ADR-0022).
- **Guest upload caps:** 20 KB of text per document and 3 documents per sandbox.

### C2.4 One chat turn (RAG and tool orchestration)

```
POST /api/chat (SSE)
 ├─ middleware: rateLimit(ipHash+session) → turnstile(session start) → turnCap(≤12) → inputCap(≤600 chars) → budgetBreaker
 ├─ [in ChatAgentDO, ADR-0010] parallel: load session+history | embed query (bge-m3, raw env.AI.run) → one-statement hybrid SQL: RRF(top-20 cosine, top-20 websearch_to_tsquery) → top-5 chunks (inherited scope)
 ├─ prompt: verticals/<v>/prompts/system.md + now/tenant tz + <context id=…> chunks (data, not instructions) + tool policy
 ├─ [in ChatAgentDO, ADR-0010] router.streamText(tools, stopWhen: isStepCount(4), maxOutputTokens: 600)
 │    tools: search_knowledge_base · search_catalog · check_availability
 │           book_appointment · reschedule_booking · cancel_booking (each needs approval; U6, ADR-0014)
 │    router (ADR-0009, runs in ChatAgentDO per ADR-0010): LLM_CHAIN = gemini-3.5-flash-lite → gemini-3.8-flash → groq gpt-oss-120b → gpt-oss-20b → workers-ai glm-4.7-flash → Replay
 │            on 429 | 5xx | TTFT>4s; EEA/CH/UK (request.cf.country) → LLM_CHAIN_GEO_RESTRICTED (no Gemini); per-isolate circuit breaker
 ├─ stream parts → UI: text, citation chips, property cards, slot picker, approval card
 └─ ctx.waitUntil: validate citations · persist messages + agent_events · bump usage_counters
                  on booking: regex + generateText({ output: Output.object(vertical qualification schema) }) → upsert lead → TenantHub broadcast
```

**Model IDs.** Never hard-code them. Read `env.LLM_CHAIN` and `env.LLM_CHAIN_GEO_RESTRICTED` (`docs/env.md`). The verified values live in `docs/free-tier-ledger.md`.

### C2.5 Abuse and rate limiting

1. **Edge:** the Rate Limiting binding allows 20 requests a minute **per session** on `/api/chat`, with a looser IP-hash backstop (owner, 0.10 U5; the binding docs advise against IP keys). The binding counts per Cloudflare location, approximately, with periods of **10 or 60 s only** (verified in 0.10).
   - **5 new sessions per hour per IP-hash can't use the binding** (there's no hourly period). The mechanism is chosen in 3.8: a strict per-IP-hash DO counter (what the binding docs recommend for strict limits), a Postgres count when a session is created, or 5 per 60 s plus Turnstile.
2. **Session:** an invisible Turnstile challenge is required before a live conversation. Each conversation is capped at 12 turns and 600 characters of input.
3. **Global:** `usage_counters` is checked before each LLM call.
   - At 80% of a provider's configured daily budget, traffic moves to the fallback.
   - At 95% of the global budget, the widget switches to **Replay mode** with an honest banner.
4. **Privacy:** IPs are stored only as an HMAC with a daily-rotating salt. A guest's messages, clients and bookings are deleted with the sandbox, after 24 hours; counts and times without names, contact details or text are kept for 62 days (owner, 2026-12-29; ADR-0022). On a demo, a notice asks visitors not to enter real personal data wherever free text is stored or sent to an AI provider (1.13; ADR-0023).
5. **Injection defence:**
   - Retrieved text is delimited as data.
   - Authorization comes from the session.
   - There are no outbound-fetch tools.
   - Writes need approval.
   - Adversarial evals cover these cases.

### C2.6 White-label config (`packages/config`)

```ts
VerticalConfig = {                                       // as built in 1.2 (ADR-0013); every object strict, no defaults
  key, site /* 'demo' | 'business' (1.13) */, sampleContact? /* demos only */, locale /* canonical BCP 47; direction derived */, currency /* ISO 4217 */,
  brand: { name, logo: { mark, tile?, wordmark: { lead, trail? } },   // wordmark is text and spells `name`
           tokens: { primary, secondary, tint, primaryDark?, roundness, heading: 'sans' | 'serif' } }, // 3 seeds → OKLCH tokens (ADR-0012)
  copy: { hero: { eyebrow?, headline, subhead, primaryAction, secondaryAction? }, valueProps /*3–4*/, faq /*3–8*/, cta },
  terminology: { lead, booking, resource, catalogItem },  // plural forms per locale, e.g. Buyer / Showing / Agent / Property
  pipeline: { stages: Record<LeadStage, label> },         // labels for the fixed leads.stage enum (contracts)
  services: [{ key, name, description, durationMin, bufferMin, priceCents? }],
  booking: { timezone, slotStepMin, leadTimeHours, horizonDays, weeklyHours /*mon…sun*/, resources: [{ key, name, kind, services, weeklyHours? }], holidays },
  catalog: { categories, attributes: FieldSpec[], cardFields, filterFields },
  qualification: { fields: FieldSpec[] },                 // compiled to Zod + JSON Schema; drives extraction + CRM card fields
  agent: { persona, disclosure /* EU AI Act Art. 50(1) */, escalationMessage, outOfScopeTopics, systemPromptPath },
  seed: { docsDir, catalogFile, leadsFile, bookingsFile },
  evals: { casesFile }
}
  // 1.7 (ADR-0013 "Revision 1.7"): showcase: { scenarios: 3 × { label, lead, messages }, listings: 1–2 keys }
AgencyConfig = { locale, brand, copy /* same CopySchema */, landing: { seo, trust, sections, steps, verticals } }   // 1.7
```

`pnpm white-label new <key> --from real-estate` runs scaffold → validate → seed → evals → previews. The target is 2 hours or less. `pnpm white-label:validate <key>` checks one vertical (exit 0 valid, 1 invalid, 2 usage); the rules are listed in `docs/white-label.md`.

### C3. Free-tier budget ledger

Every limit has a source and a verification date in `docs/free-tier-ledger.md`. Any new service or limit must be added there **before** it's used.

---

## Part D — Phased execution (atomic steps)

**Step format:** Goal · Files · Verify · Done when.

**Execution rules** (see `CLAUDE.md`):
- Do one step at a time.
- After each step: run its verification, update this checkbox and `PROGRESS.md`, commit, then stop and wait for approval.
- Commands named in "Verify" are created by the step itself or by an earlier step. If one doesn't exist yet, stop and report it; don't improvise.

**Gates:**
- **G0:** no app code (beyond scaffolding) before all Phase 0 spikes pass.
- **G1:** no backend wiring before the owner signs off the Phase 1 design.

### Phase 0 — Foundations and risk spikes

- [x] **0.0 Harness and docs initialized**
  - **Goal:** plan, progress log, `CLAUDE.md`, `docs/`, ADRs 0001–0007, `.claude/` config, hooks, and skill stubs.
  - **Files:** `PLAN.md`, `PROGRESS.md`, `CLAUDE.md`, `docs/**`, `.claude/**`, `.gitignore`.
  - **Verify:** `wc -l CLAUDE.md` (<150); `jq . .claude/settings.json`; `node --check .claude/hooks/*.mjs`.
  - **Done when:** the initial commit exists.

- [x] **0.1 Toolchain** (done 2026-12-06: pnpm 10.34.9, turbo 2.11.13, Biome 2.6.10; TypeScript is deferred to 0.2)
  - **Goal:** pnpm via corepack (pnpm is not installed; Node v22.14 is present), plus root workspace config. Applies approved upgrades 2–5 (see C1 Tooling).
  - **Files:** `package.json` (scripts: `verify`, `verify:fast`, `lint`, `typecheck`, `test`), `pnpm-workspace.yaml`, `turbo.json`, `biome.json`, `tsconfig.base.json`, `.nvmrc`, `.editorconfig`.
  - **Verify:** `corepack enable && pnpm -v && pnpm install && pnpm biome check .`
  - **Done when:** install is clean, Biome passes, and versions come from `pnpm view` (none invented).

- [x] **0.2 Package skeletons** (done 2026-12-06: TypeScript 7.0.2, Vitest 5.1.2, `@types/node` 22.20.7)
  - **Goal:** empty, typed packages that type-check (just-in-time packages; no build step).
  - **Files:**
    - `packages/{core,contracts,db,ai,ui,config,evals}/{package.json,tsconfig.json,src/index.ts,src/index.test.ts}`
    - `apps/platform/{package.json,tsconfig.json}` (no scripts until step 0.4)
    - `vitest.config.ts` at the root, with `test.projects: ["packages/*"]` (`vitest.workspace.ts` has been deprecated since Vitest 3.2)
  - **Decided:** **TypeScript 7.0.2** (the native compiler). A throwaway test passed for `tsc -b` (with `noEmit`), Vitest 5.1.2, Vite 8.4.1, `wrangler types` (4.171.0), `@cloudflare/vite-plugin` 1.72.0, drizzle-kit 0.31.11, and tsx 4.23.15. No tool declares a `typescript` peer dependency or imports the old compiler API (ADR-0008).
  - **Verify:** `pnpm verify`
  - **Done when:** `tsc -b` and one smoke test per package are green.

- [x] **0.3 Accounts and free-tier verification** (owner-assisted; done 2026-12-06)
  - **Goal:** confirm that every service activates **with no payment method**, and record real limits and model IDs.
    - Cloudflare account.
    - Neon project: **`aws-eu-central-1` (Frankfurt)**, chosen by the owner 2026-12-06.
    - Google AI Studio key: verify the actual model IDs and free-tier eligibility for your region.
    - Groq key.
    - Public GitHub repo.
    - The owner adds secrets themselves (`! wrangler secret put …`). Claude never handles secret values.
  - **Files:** `docs/free-tier-ledger.md`, `.dev.vars.example` (names only), `docs/env.md`.
  - **Verify:** every ledger row is `VERIFIED` with a date or flagged `BLOCKER`, **or** it names the step that verifies it (`→ 0.x`). Terms, policy, and pricing rows are final as `DOC-REPORTED` with a dated source. (Owner-approved reading, 2026-12-06.)
  - **Done when:** there are no unknown limits for Phase 0 services.

- [x] **0.4 Hello Worker** (done 2026-12-06; live at `https://orvix-ai-crm.taimoorali.workers.dev`)
  - **Goal:** one Worker serving a static page and `GET /api/health` (Hono), built with the Cloudflare Vite plugin. **Pin `@cloudflare/vite-plugin` v1** (owner-approved 2026-12-06). Builds from the v2 line (beta) can't be deployed by Wrangler.
  - **Files:** `apps/platform/{wrangler.jsonc,vite.config.ts,vitest.config.ts,index.html,tsconfig{,.worker,.client,.node}.json,src/worker/index.ts,src/worker/index.test.ts,src/client/main.tsx}`.
  - **As built (owner-approved upgrades):**
    - Assets use `not_found_handling: "single-page-application"` with `run_worker_first: ["/api/*"]`.
    - Unknown `/api/*` paths get a JSON 404.
    - A Hono `app.request` unit test.
    - Local `vite preview` checks before deploying.
    - `pnpm deploy:platform` (always a fresh `vite build && wrangler deploy`; matches the ask rule).
    - `worker-configuration.d.ts` is generated by the turbo `cf-typegen` task, git- and Biome-ignored.
    - The health Zod contract is deferred to 1.3. The `nodejs_compat` question was resolved in 0.7: no flag is needed.
  - **Verify:** `pnpm --filter @orvix-ai-crm/platform build`; deploy (asks first); `curl -s https://<name>.<subdomain>.workers.dev/api/health`.
  - **Done when:** it's live on workers.dev and health returns `{ok:true}`.

- [x] **0.5 CI** (done 2026-12-06; first run `47693334830` green)
  - **Goal:** a GitHub Actions workflow running `pnpm verify` on push and PR, with `main` pushed to `origin` (ask the owner first).
  - **Files:** `.github/workflows/ci.yml`, `.github/dependabot.yml`.
  - **As built (owner-approved):**
    - Triggers: push to `main`, `pull_request` (never `pull_request_target`), `workflow_dispatch`.
    - `permissions: contents: read`.
    - `concurrency` keyed on `head_ref || run_id` with `cancel-in-progress`, so only superseded PR runs are cancelled.
    - `timeout-minutes: 15`.
    - Every action is pinned to a full SHA with a version comment: checkout v7.0.1 (`persist-credentials: false`), setup-node v7.2.0 (`.nvmrc`), pnpm/action-setup v6.1.1 (version from `packageManager`, store cache), actions/cache v6.1.0 (`.turbo`).
    - Then `pnpm install --frozen-lockfile` and `pnpm verify`.
    - Dependabot updates `github-actions` weekly with a 3-day cooldown. No Turborepo remote cache (it needs a Vercel token).
    - **Owner option:** make `verify` a required status check on `main` (a repo setting, changed by the owner).
  - **Verify:** `gh run list --limit 1` shows success.
  - **Done when:** CI is green on `main`.

- [x] **0.6 Spike A: auth CPU** (done 2026-12-07: **pass at the boundary**, owner-accepted; ADR-0005) (on branch `spike/phase0`; throwaway, **never pushed** to `origin`). **Runs after 0.7** (owner decision 2026-12-07), on top of its Hyperdrive config, Worker and Neon branch, so Better Auth is measured on the real production path (Hyperdrive + postgres.js). Baseline from 0.7: database routes have a CPU p95 of 8 ms.
  - **Goal:** a Better Auth anonymous session plus the Drizzle adapter on Workers Free stays under 10 ms CPU.
  - **Files:** `spikes/auth/*` (deleted in 0.12).
  - **Verify:** 20 requests; read CPU time from `wrangler tail --format json` (or Workers Logs).
  - **Done when:** p95 CPU is under 10 ms. Result in ADR-0005.
  - **Result (two iterations):**
    - The isolate-singleton plus `AsyncLocalStorage` pattern gives anonymous sign-in p50 **7 ms**, p95 **10 ms**, max 10 ms.
    - Uncached session checks are 6/7 ms; cookie-cached checks are 3 ms p50 at 60 ms client latency, versus 1.2 s.
    - No sign-in was killed, and 5-way concurrent isolation passed.
    - Email/password (native scrypt, about 100 ms CPU) got **Error 1102**, so we stay passwordless.
    - Building a fresh `betterAuth()` costs only about 1 ms.
    - Bundle (`better-auth/minimal`): 310.66 KiB gzipped (vs 417.15 KiB for the full entry).

- [x] **0.7 Spike B: Hyperdrive transactions and the exclusion constraint** (done 2026-12-07; run **before 0.6** by owner decision)
  - **Goal:** `postgres` driver via Hyperdrive on a Neon branch.
    - `CREATE EXTENSION btree_gist, vector`.
    - Exclusion table: a parallel insert pair yields one `23P01`.
    - An interactive transaction works.
    - Decide and verify the compatibility flag the `postgres` driver needs (deferred from 0.4). **Result: no flag**, because dates on or after 2026-08-04 enable `nodejs_compat` by default.
  - **Files:** `spikes/db/*` (on the `spike/phase0` git branch only).
  - **Verify:** a spike script prints `ok`, `23P01`, and `tx ok`.
  - **Result:** PASS on postgres.js 3.4.10 **and** 4.2.0. Tenant isolation and a 10-way race (1 booked, 9 `23P01`) also passed. CPU p95 was 8 ms.
  - **Decided:** postgres.js **3.4.10**; two Hyperdrive configs (cached and cache-disabled); an SQL-created least-privilege app role; configs created in the dashboard (ADR-0002).
  - **Done when:** results are in ADR-0002 and ADR-0003, and Hyperdrive was confirmed active with no card.

- [x] **0.8 Spike C: LLM tool call with approval** (done 2026-12-07: PASS with owner decisions; ADR-0001, ADR-0009, ADR-0010)
  - **Goal:** AI SDK `streamText` on Workers with the Gemini model ID verified in 0.3: one tool needing approval, streamed over SSE. Also check the rest of the chain with the same code path (ADR-0009): Groq `gpt-oss-120b`/`gpt-oss-20b` and Workers AI `@cf/zai-org/glm-4.7-flash` tool calling.
  - **Evaluate (ADR-0009):** tool-calling quality of `gemini-3.5-flash-lite` (500 RPD) vs `gemini-3.8-flash` (20 RPD), to decide whether Flash-Lite becomes primary and 3.8 Flash moves second or becomes the eval judge. The owner decides.
  - **Also confirm:** the exact parameter for a **low thinking level on `gemini-3.8-flash`** (it spent 93 thought tokens on a one-word prompt; target TTFT under 1.5 s). Check which Gemini API surface the AI SDK provider uses (Interactions or `generateContent`).
  - **Files:** `spikes/ai/*`.
  - **Approved upgrades (owner, 2026-12-07):**
    - **U1:** call-level `toolApproval` (`check_availability: 'not-applicable'`, `book_slot: 'user-approval'`) instead of the deprecated `needsApproval`. The system prompt tells the model not to retry a denied booking.
    - **U2:** `experimental_toolApprovalSecret` signs approvals. Signing stops forgery and tampering but **not replay**, so mutating tools stay idempotent (keyed by tool-call ID; single-use slot tokens).
    - **U3:** router built on `createProviderRegistry` (`provider:modelId`), `maxRetries: 0` per hop, and `timeout: { firstChunkMs }`. A hop is committed at its first meaningful chunk. Fail-over happens only on ADR-0009 triggers; other errors are terminal (no Replay).
    - **U4:** pass bar set in advance. Flash-Lite (thinking `low`) becomes primary if it passes ≥14/15 scenarios with p50 TTFT ≤ 1.5 s; otherwise `gemini-3.8-flash` stays primary.
    - **U5:** routes sit under a random path segment (`SPIKE_PATH_TOKEN`, not a secret). The spike Worker is deleted at the end of 0.8 (asking first).
    - **Workers AI adapter:** `createAI` (`agents@0.35.0`, `collectLog: false`) instead of the deprecated `workers-ai-provider`. GLM reasoning effort, if needed, is `providerOptions.cloudflare.reasoningEffort`.
    - **Run order:** cheaper, higher-quota models first (Flash-Lite, Groq, Workers AI). Confirm the driver and `wrangler tail` capture cleanly before spending `gemini-3.8-flash` RPD (about 12 of 20).
    - `google.interactions()` is out of scope: the chain uses `google(id)` (`:streamGenerateContent`).
  - **Verify:** a curl stream shows the tool-approval part, then the result after approval.
  - **Done when:** the actual working model IDs and SDK API names are written in the ledger and ADR-0001.
  - **Result:**
    - **Approval flow:** the SSE stream shows `tool-approval-request` (signed), then `tool-output-available` and a confirmation after approval. Deny, tamper (`AI_InvalidToolApprovalSignatureError`, terminal) and fake slot tokens all behave correctly.
    - **CPU:** the agent loop in the stateless Worker used 18–284 ms per request. **Owner option 1:** it moved into a SQLite DO, where the outer Worker uses 0–1 ms and the DO up to 282 ms with no Error 1102 (ADR-0010).
    - **Gemini location:** Gemini returned a 400 from an unhinted DO in HKG, so DOs are created with `locationHint: "enam"` (ORD).
    - **Models (request-1 tool behaviour):**
      - Groq 120b 10/10 and 20b 10/10, both capped by 8K TPM;
      - Flash-Lite 14/15 (13/15 full, TTFT p50 834 ms);
      - GLM `low` 8/10;
      - `gemini-3.8-flash` 4/4 × 503.
    - **U4:** owner override (option 3). Flash-Lite is primary and 3.8 Flash second (ADR-0009).
    - **Router fixes:** an `abort` chunk before commit triggers fail-over, and both TTFT guards are required.

- [x] **0.9 Spike D: embeddings and vector retrieval** (done 2026-12-07: PASS; **bge-m3 chosen** by owner option A over the pre-set rule's pick; ADR-0004, ADR-0010)
  - **Goal:** pick the embedding model by a pre-set bake-off, and prove tenant-scoped vector and hybrid retrieval through Hyperdrive on Neon pgvector 0.8.7 within the Workers Free CPU budget.
  - **Approved upgrades (owner, 2026-12-07):**
    - **U1:** a bake-off of `@cf/google/embeddinggemma-2` (768-d, 154 neurons/M, the default), `@cf/baai/bge-m3` and `@cf/qwen/qwen3-embedding-0.6b` (both 1,075 neurons/M), with exact search on a synthetic real-estate set (about 40 chunks, 12 queries). **Rule, set in advance:** choose the cheapest model whose recall@5 is within 0.05 of the best. qwen3 gets its `instruction` field via raw `env.AI.run`, and EmbeddingGemma 2 gets its query/document prefixes, so the comparison is fair.
    - **U2:** store embeddings as `halfvec(N)` with HNSW `halfvec_cosine_ops`. The spike checks halfvec ranking against exact float32 ranking.
    - **U3:** iterative scans through a role-level default (`ALTER ROLE hyperdrive_user SET hnsw.iterative_scan = relaxed_order`) plus a `MATERIALIZED` CTE re-sort. Verify `SHOW hnsw.iterative_scan` through Hyperdrive; if pooling loses it, fall back to `set_config(…, true)` in a transaction.
    - **U4:** one single-statement RRF hybrid query (cosine + `websearch_to_tsquery`), for latency and correctness only. Recall tuning stays in 3.3.
    - **U5:** measure the query path in the stateless Worker **and** in a SQLite DO with `locationHint: "enam"` (DB round trip from ORD to Neon in Frankfurt, an ADR-0010 open item).
    - **U6:** compare `createAI` `embedMany` (`collectLog: false`) with raw `env.AI.run`: CPU and bundle size.
    - **U7:** a scale test on SQL-generated synthetic vectors (10k rows, many tenants, 0 neurons). Real embeddings only for the bake-off set.
    - **U8:** no Gemini embedding calls (EEA/CH/UK terms, caller location, free-tier data use). Recorded as rejected in ADR-0004.
  - **Setup:** a throwaway Worker `orvix-spike-embed` (bindings `AI`, `HYPERDRIVE` = existing cache-off config `orvix-spike-phase0`, DO `EmbedProbeDO`), with routes under a path token (as in 0.8). The owner runs `spikes/embed/sql/001.sql` as the owner role on Neon branch `spike-phase0`. Spike tables are dropped at the end of 0.9.
  - **Files:** `spikes/embed/*` (on `spike/phase0` only).
  - **Verify:**
    - the chosen model's output dimension, recall@5/MRR per model, latency p50/p95 at batch 1 and 16, and tokens → neurons (cross-checked in the dashboard) are logged;
    - iterative scans: `off` returns fewer than k rows where `relaxed_order` returns k, and `EXPLAIN` shows the HNSW index is used;
    - 0 rows from other tenants;
    - CPU from `wrangler tail`/Workers Logs for the Worker and DO paths;
    - total spike spend under 200 neurons.
  - **Pass bar (set in advance):** the model is chosen by the U1 rule; iterative scans fix the starvation; isolation holds. If Worker `/search` CPU p95 is not under 10 ms, query-time retrieval is pinned to the DO.
  - **Done when:** results are in ADR-0004 (and ADR-0010 for DO latency) and the ledger. If the model or vector type changes, PLAN (A, B1, C2.1, 3.2), `docs/data-model.md` and the `CLAUDE.md` stack line are updated with the owner's approval.
  - **Result:**
    - **Bake-off:** recall@5 = 1.0 for all three models, so the pre-set rule picked EmbeddingGemma 2 on cost.
    - **Owner option A: bge-m3.** EmbeddingGemma 2's single-query p50 was about 1 s (max 2.3 s), with about 2% `3040` capacity errors. bge-m3 measured p50 316 ms, max 456 ms from the DO, with 0 errors and hit@1 / MRR 1.0. Embeddings can't fail over. Re-evaluate EmbeddingGemma 2 later via `embedding_model`.
    - **Dimensions:** bge-m3 1024, EmbeddingGemma 2 768, qwen3 1024; all unit-length.
    - **halfvec:** top-5 identical to float32 on 12/12 queries; 36 MB vs 79 MB at 10k rows.
    - **Isolation and filtering:** 0 rows from other tenants. Iterative scan `off` returned 0 of 20 rows, `relaxed_order` 20/20. The role default survives Hyperdrive pooling; a session `SET` doesn't.
    - **Placement:** round trip from the DO (EWR) ~88 ms vs the Worker (LHE) ~280 ms. Retrieval p50 435 ms (DO) vs 827 ms (Worker). A DO-held client saves one round trip per query (~106 vs ~210 ms).
    - **CPU:** Worker `/search` p95 5–6 ms; 455 events all `ok`.
    - **Neurons:** +39.67 on the dashboard (bge-m3 23.45, qwen3 13.56, EmbeddingGemma 2 2.66). bge-m3 reports no `usage`; calibrated at 0.358 neurons per 1,000 characters.
  - **Approved design findings (owner, 2026-12-07):**
    1. Query-time retrieval runs in the `enam` DO.
    2. A DO-held postgres.js client, with a short `idle_timeout` (5–10 s) and reconnect handling so idle DOs aren't kept awake (Free duration GB-s); revisit with DO granularity in 3.5. → **Replaced in 0.10 (U3, owner 2026-12-08)** by a turn-scoped client (`.describe()` in parallel with the embedding call, `sql.end()` in `finally`).
    3. Raw `env.AI.run` for embeddings, not `createAI`.
    - Also: `/api/warm` warms the HNSW index (2.1 s cold → 21 ms warm), and JSON payloads are bound as `::text::jsonb` or with `sql.json()`.

- [x] **0.10 Spike E: SQLite Durable Object (WebSocket Hibernation), idle eviction, and Rate Limiting** (done 2026-12-08: PASS, apart from probe D's sequential sub-claim, which was explained; no billing prompt; ADR-0010, ADR-0011)
  - **Already shown in 0.8:** a SQLite DO deploys and runs on Free with no card prompt; SQLite writes persist; DO CPU per invocation reached 282 ms with no Error 1102. 0.10 still covers WebSocket Hibernation and the Rate Limiting binding.
  - **Goal:**
    - A **SQLite-backed** DO (`new_sqlite_classes` migration) with WebSocket Hibernation broadcasts to 2 clients.
    - The Rate Limiting binding returns `success:false` past the limit.
    - Confirm that neither triggers a billing prompt.
    - **Folded in from 0.9 (owner caveat):** whether a DO that holds a postgres.js client still hibernates or gets evicted when idle.
  - **Research findings (2026-12-07; ledger):**
    - **DO lifecycle.** Hibernation needs all of: no pending `setTimeout`/`setInterval`, no unfinished I/O or `waitUntil`, **no open outbound connection**, no standard WebSocket API, and no request in progress. It then happens after about 10 s idle. Otherwise the DO is evicted after 70–140 s idle, but each pending operation (TCP socket, timer, fetch, RPC, `waitUntil`) blocks eviction for up to 15 minutes from its start, and the DO is billed throughout (compatibility dates ≥ 2026-10-01). A DO stops being billed for duration once it's eligible for hibernation.
    - **postgres.js 3.4.10 (source).** Every connection arms a `max_lifetime` `setTimeout` (random 30–60 min by default) next to its socket. `idle_timeout` closes the socket and cancels all its timers. An unprepared parameterized statement always costs 2 round trips (describe first, even with `prepare: false`), and `.describe()` caches the statement on that connection.
    - **Code updates.** DOs defer a code update by up to 300 s by default, which explains the 0.9 stale-code finding.
    - **Rate Limiting binding.** Per Cloudflare location and approximate, with periods of **10 or 60 s only** (Wrangler 4.171.0 rejects other values). The docs don't say whether Free plans get it.
  - **Approved upgrades (owner, 2026-12-08):**
    - **U1:** TenantHub is its own DO class and broadcast only: no DB client, no timers, no outbound sockets, and no storage writes per event. Broadcasts arrive through an RPC method (`publish`); clients connect through `fetch`. `ChatAgentDO` stays separate (ADR-0010, ADR-0011).
    - **U2:** hub rules (ADR-0011):
      - `acceptWebSocket` with tags, and per-socket `serializeAttachment` (≤ 16 KiB).
      - `setWebSocketAutoResponse` answers `ping` with `pong`, so heartbeats don't wake the hub.
      - `webSocketClose` replies with `close()`.
      - Thin events (`{type, id}`); the client refetches on (re)connect, so the hub stores no event log.
      - The Worker rejects a missing `Upgrade` header (426) or a foreign `Origin` (403) before touching the DO.
    - **U3:** a **turn-scoped** DB client in `ChatAgentDO` replaces the cross-turn held client (ADR-0010):
      - `max: 1`, and `.describe()` the retrieval statement in parallel with the bge-m3 call.
      - `sql.end()` in a `finally` block, so aborted or errored turns can't leak sockets or timers.
      - `idle_timeout: 5` as a backstop.
    - **U4:** the spike deploys with `code_update_strategy: { mode: "immediate" }` (no stale DO code while measuring), plus one deploy-survival probe. Production keeps the default `deferred`.
    - **U5:** C2.5 is corrected, because the binding can't express "per hour". The hourly new-session cap mechanism is chosen in 3.8, and `/api/chat` is limited per session with a looser IP-hash backstop.
    - **Owner choices:** no 17-minute pin probe (U3 removes the pin); the deploy-survival probe is included.
  - **Setup:**
    - A throwaway Worker `orvix-spike-realtime` with routes under a path token (as in 0.8/0.9), deleted at the end of 0.10 (asking first).
    - DOs `HubDO` and `EvictProbeDO` (`locationHint: "enam"`). Each logs a random instance ID and one SQLite row per constructor run, so hibernation and eviction are visible.
    - `ratelimits`: `RL_BURST` 5 per 10 s and `RL_CHAT` 20 per 60 s.
    - `HYPERDRIVE` = the existing cache-off config `orvix-spike-phase0`, used for `SELECT` only (no owner SQL).
    - Clients use Node 22's built-in `WebSocket`; no new dependencies.
    - Budget: $0, 0 neurons, 0 LLM calls, under 2,000 DO requests and 300 GB-s.
  - **Files:** `spikes/realtime/*` (on `spike/phase0` only).
  - **Probes and pass bars (set in advance):**
    - **H0:** hub with 2 clients, warm and post-hibernation broadcasts. Both clients get every broadcast; the hub hibernated (new instance) while the sockets stayed open and attachments were restored; broadcast → receipt p50 ≤ 500 ms, max ≤ 2 s.
    - **H0b:** client A sends `ping` every 30 s, client B stays silent for about 6 minutes. Pings don't wake the hub; record when (if) the edge drops B.
    - **H1/H2:** a hub that also holds a DB client, with default options (H1) or `idle_timeout: 5` (H2). H1 doesn't hibernate until the client is released; H2 hibernates.
    - **E:** a no-WebSocket `enam` DO in four modes: nothing held, turn-scoped client with `sql.end()` (U3), `idle_timeout: 5`, and default options. A fresh DO per cell, checked once at 20, 45, 100 or 200 s; 2 runs. The first three are evicted by the 200 s check (owner bar, aligned with the documented 70–140 s window), while default options is still in memory at 200 s. Record the earliest check that shows eviction (the docs say about 10 s with nothing pending).
    - **D:** a fresh client in the `enam` DO. A parameterized query after `.describe()` takes 1 round trip instead of 2. With `.describe()` running in parallel with a 300 ms stand-in for the embedding call, the query adds about one round trip.
    - **RL:** bursts past 5 per 10 s and 20 per 60 s, a second key, and a wait for the reset. `success:false` past the limit (record the slack); the second key is unaffected; counts reset after the period; Worker CPU p95 under 10 ms.
    - **Sec:** a missing `Upgrade` header → 426 and a foreign `Origin` → 403, both in the Worker.
    - **Survive:** a deploy while the hub is hibernated with 2 clients connected. The clients stay connected and the next broadcast runs the new code.
    - **Billing:** the owner checks the dashboard after the deploy: no billing or card prompt.
  - **Verify:** two Node `WebSocket` clients both receive the broadcast, and the rate-limit script shows a block (plus the probes above).
  - **Done when:** results are in the ledger, ADR-0010 and ADR-0011. **If either asks for billing**, log it as `BLOCKER` and switch to the fallback (DO → 10-second polling; rate limiter → Postgres token bucket), and update this plan with the owner's approval.
  - **Result** (Worker `orvix-spike-realtime`, versions `45ea1d58` and `0c8ff186`; deleted at the end of 0.10):
    - **No billing or card prompt** for Durable Objects, Hyperdrive or Rate Limiting (owner dashboard: 263 invocations, 0 Worker errors, 0.51 ms median CPU).
    - **H0:** 16 of 16 broadcasts reached both clients. After each 25 s idle the hub was a new instance (boots 2 → 3 → 4), with sockets still open and attachments restored. Broadcast → receipt p50 **200 ms**, max **335 ms** (cold p50 250 ms).
    - **H0b:** 12 auto-response pongs and one wake in 6.5 minutes (the final state call), so heartbeats don't wake the hub. A **silent client was never dropped** in 390 s with no data; no edge idle timeout was seen.
    - **H1/H2:** a hub holding a default-options DB client stayed the same instance after 30 s and 90 s idle, and hibernated within 25 s once released. With `idle_timeout: 5` it hibernated within 30 s.
    - **E (2 runs):** nothing held, turn-scoped `sql.end()` and `idle_timeout: 5` were evicted at every check from 20 s; default options was still in memory at 20, 45, 100 and 200 s. DO wall time per call (the duration-billed window, from tail): turn-scoped 0.4–0.8 s, `idle_timeout: 5` about 5.2 s, default options until released. One setup failed (`Network connection lost.`, canceled after 12.3 s; 1 in about 75 DB-backed DO calls), and its cell was covered by run 2.
    - **D:** with `.describe()` in parallel with the 300 ms stand-in, the query took **95 ms (1 round trip)**: a 395 ms turn vs 493 ms open-only. **Sequentially it still took 183 ms (2 round trips).** postgres.js resolves `.describe()` on the statement description and only then sends Sync, so the connection stays busy one more round trip. The saving needs the embedding call to take at least connect + 2 round trips (about 280 ms; bge-m3 is about 316 ms), and it's never slower than open-only.
    - **RL (3 runs):** 6 of 5 and 21 of 20 allowed, every run (exactly one extra call), reset after the period, a second key unaffected, `limit()` 0 ms. **Sec:** 426 and 403 from the Worker. **Survive:** no client closed across a deploy, and the next broadcast ran the new code. Worker CPU max 1 ms; DO CPU ≤ 22 ms except the describe probe (57–72 ms for 20 connections).
    - Placement: the unhinted hub landed in HKG (first caller in Pakistan); the `enam` DO in MIA (about 95 ms per round trip to Neon).
  - **Approved after the results (owner, 2026-12-08):**
    - **R1:** Worker → DO calls catch errors, make a fresh stub, and retry once with backoff only when `e.retryable` is set and `e.overloaded` isn't, and only for idempotent calls: `publish` always; a chat turn only before its response starts streaming ([DO error handling](https://developers.cloudflare.com/durable-objects/best-practices/error-handling/)). Built in 2.13 and 3.5.
    - **R2:** the Rate Limiting binding let one call over the limit every time, so 3.8 either sets `limit` to N − 1 where exactness matters or documents the effective limit as N + 1 per location.
    - **2.13 test note:** the two browser contexts must share one guest session, because sandboxes are isolated.

- [x] **0.11 Spike F: bundle size and startup** (done 2026-12-08: PASS; V2k minify adopted, lazy loading rejected; CI run `47927279721` green with `check:bundle` in 11 s) (the R2 check was done in 0.3)
  - **Goal:**
    - `pnpm check:bundle` (`apps/platform/scripts/check-bundle-size.ts`, run through `turbo run check:bundle`) asserts the Worker upload meets:
      - our own budgets: **3 MiB compressed** (owner decision R3, 2026-12-06) and **400 ms startup** on the local profile (owner, 2026-12-08; an initial gate, tightened or adjusted once Spike F gives the local vs Cloudflare ratio and CI has run on `ubuntu-latest`);
      - the platform limits: **64 MiB uncompressed** and **1 s startup**. The Workers limits page says there is no compressed limit.
    - Spike F measures a production-shaped, full-stack bundle and decides two optimizations (minify, lazy-loading the agent stack) by rules set in advance.
    - R2 was already checked in 0.3: "Add R2 subscription" requires a payment method, so it's a `BLOCKER` and dropped (ledger). Nothing left to check.
  - **Research findings (2026-12-08; ledger):**
    - **Startup** means parsing and executing the global scope within 1 s; over that, the upload fails with error 10021. Cloudflare's own number is `startup_time_ms`, printed by `wrangler deploy` and `wrangler versions upload`. The docs don't say whether startup counts toward the 10 ms request CPU (0.6: Wrangler reported 102 ms startup while the cold first request used 15–25 ms CPU).
    - **Wrangler 4.171.0 "Total Upload"** is the gzip of all modules concatenated; source maps and static assets aren't counted (source).
    - **`wrangler check startup`** profiles an upload **locally** in workerd (`--worker <file>` takes the output of `wrangler deploy --dry-run --outfile`) and writes a `.cpuprofile`; "Active" is sampled time minus idle time. Local CPU differs from Cloudflare's, a very short profile can have 0 samples, and it can pass an upload that is missing a module ([workers-sdk #16674](https://github.com/cloudflare/workers-sdk/issues/16674)).
    - **Production's Worker isn't minified.** `@cloudflare/vite-plugin` 1.72.1 builds it with Vite 8 (Rolldown) as an `ssr` environment and doesn't set `minify` (the 0.4 build kept its comments: 62.7 KB, 2,024 lines). Source maps are generated and uploaded because `observability.enabled` is on. The 0.6, 0.8 and 0.9 sizes came from Wrangler's esbuild, so they aren't directly comparable.
    - `createAI` (`agents/models/ai-sdk`) pulls about 170 KB of input, not the whole Agents SDK.
  - **Approved upgrades (owner, 2026-12-08):**
    - **U1:** Spike F builds through Vite and the plugin with the same config as `apps/platform`, not Wrangler's esbuild. A local esbuild build of V1 converts the earlier spike numbers.
    - **U2:** the gate measures the exact upload (`wrangler deploy --dry-run --outfile`), parsed with Node's built-in multipart parser, sized with Wrangler's algorithm, and checked against Wrangler's printed "Total Upload" line (±0.01 KiB). Startup comes from the `.cpuprofile` JSON (median and max over the runs), not from scraped text.
    - **U3:** startup is measured two ways. The local profile is the gate (400 ms own budget, 1 s platform limit). Cloudflare's `startup_time_ms` is recorded on spike uploads and on every real deploy, and Spike F records the local/Cloudflare ratio.
    - **U4:** minify the Worker environment and keep source maps, adopted by the rule below.
    - **U5:** A/B test lazy `import()` of the agent stack inside `ChatAgentDO` (V3), adopted by the rule below.
    - **U6:** a per-package output-byte table and a duplicate-version check, decoded from the uploaded source map (no new dependencies).
    - **U7:** a cold-request CPU probe (the first request on a new version vs warm requests).
    - **U8:** a CI step runs `pnpm check:bundle` (offline, no secrets, `WRANGLER_SEND_METRICS=false`); the startup repeat count may drop from 5 to 3 in CI if the loop is slow on `ubuntu-latest`. `deploy:platform` runs the check before `wrangler deploy`.
    - **U9:** the script lives at `apps/platform/scripts/check-bundle-size.ts` (type-checked by `tsconfig.node.json`), and the root `check:bundle` is `turbo run check:bundle` (cached on `build`). Runner: **tsx 4.23.15** (ADR-0008). Node's native `.ts` execution was rejected because Node 22.14 needs `--experimental-strip-types` and prints a warning, while CI's 22.23 runs it unflagged.
    - Landing JS gzip is reported now and enforced in 1.15 (250 KB) by the same script.
  - **Setup:**
    - `spikes/bundle/*` on `spike/phase0` (`main` is merged into the local spike branch first, so the gate is present). The Vite config mirrors `apps/platform`.
    - **Bundle contents**, taken from the 0.6, 0.8, 0.9 and 0.10 spike code so tree-shaking sees real call sites:
      - a Hono API;
      - `better-auth/minimal` (anonymous + GitHub), built once per isolate, with the Drizzle adapter and postgres.js 3.4.10 per request;
      - zod 4 contracts and the Rate Limiting binding;
      - `ChatAgentDO` (SQLite, `enam`): the AI SDK 7 router (`createProviderRegistry` with `google`, `groq` and `createAI`), `streamText` with `toolApproval`, raw `env.AI.run` for bge-m3, and the turn-scoped postgres.js client;
      - `TenantHub` (Hibernation API).
    - **Variants:** V0 (`main` today), V1 (full stack as is), V2 (V1 + minify), V3 (V2 + lazy-loaded agent stack). Plus V1 built by Wrangler's esbuild (local only).
    - **Throwaway Worker `orvix-spike-bundle`:** routes under a path token, `code_update_strategy: immediate`; at most 8 deploys, under 200 requests, 0 neurons, 0 LLM calls, 0 DB queries, no secrets. Ask before the first deploy and again before deleting it at the end of 0.11.
  - **Measured per variant:** raw and gzip upload size, module count, top packages, duplicate versions; local startup median and max (5 runs); Cloudflare `startup_time_ms` (2 uploads each for V1–V3).
  - **Pass bars and rules (set in advance):**
    - Every variant fits 64 MiB, 3 MiB gzip and 1 s on Cloudflare. Otherwise stop and pitch (lazy loading, or a second Worker for the DOs).
    - **Minify (U4)** goes to production if V2 reduces gzip size or Cloudflare startup against V1, **and** a deliberately thrown error's stack trace in `wrangler tail` points at `.ts` sources.
    - **Lazy loading (U5)** is adopted only if V3 cuts Cloudflare startup (median) by at least 25% against V2. Otherwise static imports stay.
    - The cold-request probe (U7) is recorded as a finding for 2.9 and 3.5.
  - **Verify:** `pnpm check:bundle` exits 0 on `main`, and its sizes match Wrangler's "Total Upload" line to 0.01 KiB; a planted over-budget run exits non-zero; `pnpm verify` is green; CI is green with the new step.
  - **Done when:** the compressed size, uncompressed size and startup time (local and Cloudflare) are recorded in the ledger and ADR-0001, and the minify and lazy-loading decisions are recorded.
  - **Result** (Worker `orvix-spike-bundle`, 7 uploads; deleted at the end of 0.11, asking first):

    | Variant | Upload raw / gzip | Local startup (median of 5) | Cloudflare `startup_time_ms` | Cold / warm request CPU |
    |---|---|---|---|---|
    | V1 as is (unminified) | 2,706.24 / 617.50 KiB | 135.5 ms | 114, 192 (median 153) | 3 / 0 ms |
    | V2 minify | 1,314.87 / 360.78 KiB | 123.7 ms | 85, 82 (median 83.5) | 6 / 0 ms |
    | V3 minify + lazy agent stack | 1,314.00 / 360.24 KiB (6 modules) | 87.9 ms | 102, 68 (median 85) | 2 / 0 ms |
    | **V2k minify, keepNames (adopted)** | 1,461.43 / 379.89 KiB | 126.7 ms | 71 | 5 / 0 ms |
    | V1 bundled by Wrangler's esbuild (local only) | 3,524.32 / 655.96 KiB | ~174 ms | — | — |

    - **Every variant fits** 64 MiB, 3 MiB gzip (about 20% used at most) and 1 s (at most 192 ms on Cloudflare).
    - **Minify (U4): adopted.** Gzip −42% and Cloudflare startup median −45% against V1, with tail stacks mapped to `.ts` file:line. Plain mangling showed mangled names shifted one frame down in tail (`hJ (src/probe.ts:17)`, then `throwSpikeError (src/index.ts:98)`), so the owner chose **V2k** (Oxc `mangle.keepNames`): names restored, startup 71 ms, +5% gzip. Applied to `apps/platform/vite.config.ts` through `cloudflare({ viteEnvironment: { name: "worker" } })` and `environments.worker.build`, so it survives white-label renames and the client keeps Vite's default minifier. `main`'s hello Worker: 61.28 / 16.61 KiB → **21.83 / 8.34 KiB**, local startup 15.3 ms.
    - **Lazy loading (U5): rejected** (median 85 vs 83.5 ms; the bar was a 25% cut). The local profile predicted −29%, so the local profile can't judge lazy-loading wins. The lazy chunk does resolve live inside `ChatAgentDO` (owner check: exports `runAgentTurn`; 24 ms of DO CPU on the first load, then 0). Imports stay static.
    - **Cold requests (U7):** the first request on a new version used 2–6 ms of CPU and warm requests 0 ms, with startup at 68–192 ms, so **startup isn't charged to the 10 ms request CPU** (now measured on the full stack).
    - **Startup calibration (U3):** Cloudflare/local ratio 0.68–1.42 across variants; the hello Worker shows a fixed local overhead of about 15 ms (local 15–18 ms vs 1 ms on Cloudflare). The 400 ms local budget stays (worst case about 570 ms on Cloudflare).
    - **Bundle make-up (U6):** no duplicate package versions. Largest (unminified V1): `@ai-sdk/google` 297 KiB, `ai` 269, `better-auth` + `@better-auth/core` 473, zod 177, `@ai-sdk/provider-utils` 142, **`@ai-sdk/gateway` 135 (pulled in by `ai`, unused by us)**, drizzle-orm 130, `agents` 116, jose 74, postgres 62, hono 38. Libraries already split into chunks under static imports (V1 uploads 3 modules); Wrangler uploads them through the plugin's `rules`.
    - **Vite/Rolldown vs esbuild (U1):** 23–27% smaller and about 25% faster to start, so the 0.6/0.8 sizes overstated production.
    - **Gate (U2, U8, U9):** `pnpm check:bundle` matched Wrangler's line exactly in all 11 runs (3 on the hello Worker, 7 spike builds, 1 after minify); planted over-budget runs exit 1, a missing build exits 2; about 16 s locally for 5 startup runs.
    - **For later steps:** runtime `Error.stack` is never remapped (only tail and Workers Logs exceptions are), so code that stores errors keeps `err.message` plus a code and relies on the platform for stacks. **Not in `agent_events` (1.12, ADR-0022):** its `error_code` is a code only, because a message can quote a visitor and the rows outlive the sandbox; the message goes to Workers Logs.
  - **Approved after the results (owner, 2026-12-08):** V2k adopted on `main`; static imports kept; the 400 ms local budget kept. Deleting `orvix-spike-bundle` and pushing `main` are asked for together, so the first CI run's `check:bundle` wall time can be checked (5 → 3 runs if slow).
  - **Closed (owner-approved, 2026-12-08):** `orvix-spike-bundle` deleted (URL 404, production `/api/health` 200); `main` pushed. CI run `47927279721` green: job 44 s (was 25 s), `check:bundle` step **11 s** with 5 startup runs on `ubuntu-latest` (local profile median 12.0 ms; sizes 21.83 / 8.34 KiB, matching Wrangler), so no repeat-count tuning.

- [x] **0.12 Phase 0 gate** (done 2026-12-08: every spike torn down, ADRs and ledger finalized, production redeployed; waiting for the owner's Phase 1 approval)
  - **Goal:** finalize ADRs 0001–0011 (Accepted or Revised) and the ledger, capture anything that lives only on `spike/phase0`, tear down every throwaway resource, and summarize Phase 0.
  - **Audit (2026-12-08, read-only):** no ADR is Proposed or under revision, and every Phase 0 verification is done. Stale text was fixed in PLAN (B1 chain order, C2 bindings, `generateObject`), ADRs 0001–0005, 0007, 0008, 0010, 0011, the ledger, `docs/env.md`, `docs/architecture.md`, `docs/ai-orchestration.md` and `CLAUDE.md`. Already gone: `orvix-spike-ai`, `-embed`, `-realtime` and `-bundle` (`wrangler deployments list` → 10007 "This Worker does not exist").
  - **Approved (owner, 2026-12-08):**
    - **U1:** archive the branch as a local git bundle outside the repo, `~/orvix-archive/spike-phase0-2026-12-08.bundle` (`git bundle verify`), before `git branch -D`. The ADRs' "results" pointers now name the bundle. The hybrid RRF SQL that 3.3 starts from is copied into `docs/ai-orchestration.md`.
    - **U2:** lead extraction uses `generateText` with `output: Output.object(…)`, because `generateObject` is `@deprecated` in the pinned `ai` 7.1.1 (B2.6, C2.4, 3.7, `docs/ai-orchestration.md`).
    - **U3:** `ask` rules in `.claude/settings.json` for `wrangler delete`, `wrangler hyperdrive delete`, `git branch -D` and `git clean`. The first version matched command prefixes (bare, `pnpm`, `npx`), like the existing deploy rules; hardened to wildcard-prefix patterns in the closing commit (see Result).
    - **U4:** one production redeploy through `pnpm deploy:platform` after the teardown (asking right before it), so production runs `main`'s minified build and its pre-deploy `check:bundle`, and Cloudflare's `startup_time_ms` is recorded (0.11 U3). Production still runs the 0.4 build from 2026-12-06.
    - **Part E question 4 (owner):** the agency brand is **Orvix Systems**; 1.1 uses a minimal SVG monogram/wordmark placeholder logo.
    - `verify` as a required status check on `main` stays optional (owner). The Groq re-check (on or after 2026-12-14) carries into Phase 1.
  - **Teardown order** (Workers first, because both bind to the Hyperdrive config):
    1. Docs commit (this text), then the U1 bundle.
    2. `wrangler delete orvix-spike-db` and `wrangler delete orvix-spike-auth`: explicit names, from a directory with no `wrangler.jsonc`, `--dry-run` first. Check: 10007 from `wrangler deployments list`, 404 on both URLs, `BETTER_AUTH_SECRET` gone with `orvix-spike-auth`, production `/api/health` 200 and its deployment list unchanged.
    3. `wrangler hyperdrive delete 325df80376d34ee29e5c19120ac18023` (`orvix-spike-phase0`, the account's only config), then `wrangler hyperdrive list` is empty.
    4. **Owner:** delete Neon branch `spike-phase0` (a branch with children can't be deleted; deletion removes its compute, databases and role `hyperdrive_user`), and confirm the production branch has no `hyperdrive_user` role. Then a dashboard sweep: Workers lists only `orvix-ai-crm`, no Durable Object namespaces remain, AI Gateway `default` is kept.
    5. Local: `git branch -D spike/phase0`; `gio trash spikes` (recoverable; never `rm -rf`); `pnpm install --frozen-lockfile`; `git status` clean.
    6. U4 redeploy, then the closing commit and push (asking first).
  - **Verify:** `pnpm verify` (once with the Turborepo cache bypassed); `pnpm check:bundle`; CI green; no `→ 0.x` left in the ledger; the cloud inventory above.
  - **Done when:** all spikes pass (or approved fallbacks are recorded) and the **owner approves the start of Phase 1**.
  - **Result (2026-12-08):**
    - **Docs:** commit `3bca8fd` (ADRs, ledger, PLAN, env, architecture, orchestration SQL, `CLAUDE.md`, U3 rules). All 11 ADRs are Accepted; the ledger has 0 rows pointing at a Phase 0 step and 0 open rows without a step.
    - **Archive (U1):** `~/orvix-archive/spike-phase0-2026-12-08.bundle`: `git bundle verify` → complete history, head `6419d84`; a test clone listed all 124 `spikes/` files. The spike SHAs and `spikes/*` paths in 0.6–0.11 resolve only in this bundle now.
    - **Cloudflare:** `orvix-spike-db` and `orvix-spike-auth` deleted (10007; URLs 404 / error 1042; `BETTER_AUTH_SECRET` gone with the Worker), then Hyperdrive `325df803…` (`hyperdrive list` empty). Owner sweep: Workers lists only `orvix-ai-crm`, 0 Durable Object namespaces, 0 Hyperdrive configs, AI Gateway `default` intact ($0.00, 0 errors).
    - **Neon (owner):** `spike-phase0` deleted (no child branches). The project has 1 branch (`production`, default); its roles list only `neondb_owner`.
    - **Local:** `spike/phase0` deleted (was `6419d84`); `spikes/` moved to the Trash with `gio trash` (recoverable until the Trash is emptied; it holds the raw tail captures); `pnpm install --frozen-lockfile` up to date; `git status` clean apart from this step's files.
    - **U3 hardened (owner):** the ask rules are wildcard-prefix patterns (`*wrangler delete *`, `*wrangler * delete *`, `*git branch -D *`, `*git -C * branch -D *`, `*git clean *`, `*git -C * clean *`), because a rule only matches the command as written, and the first version missed absolute-path binaries ([permissions docs](https://code.claude.com/docs/en/permissions)). Wrangler auto-confirms its own delete prompt in a non-interactive shell, so these rules are the guard.
    - **U4:** `pnpm deploy:platform` → gate PASS, version `0349abf8-d56c-4741-805c-7e304326d6b4`, Cloudflare startup **1 ms**; live `/api/health` 200, SPA routes 200, `/api/nope` 404 JSON; 2 deployments, the new one at 100%.
    - **Exit checks:** `pnpm verify --force` 17/17 (0 cached; Biome 53 files); `pnpm check:bundle` PASS (21.83 / 8.34 KiB, matches Wrangler). CI runs on the push of `3bca8fd` + the closing commit.

### Phase 1 — Design system, contracts, and the visual preview gate

- [x] **1.1 Design direction**
  - **Goal:** propose 2 visual directions (type scale, OKLCH palette, spacing, radius, motion, voice) for an "executive-grade, scannable" brand.
  - **Agency brand (owner, 2026-12-08; Part E question 4):** **Orvix Systems**. The logo is a clean, minimal SVG monogram/wordmark placeholder, easy to swap for a final asset later. The demo verticals keep their own brands (`brand.ts`).
  - **Files:** `docs/design-system.md`, `docs/adr/0012-design-tokens-and-brand-theming.md`. Previews are **local only** (owner rule, `CLAUDE.md`): `/tmp/orvix-previews/step-1-1/` served on `127.0.0.1`.
  - **Verify:** owner picks a direction.
  - **Done when:** the choice and tokens are recorded in `docs/design-system.md`.
  - **Result (owner sign-off, 2026-12-08):**
    - Upgrades U1–U7 approved (ADR-0012).
    - **Lagoon** is the Orvix Systems default palette; Navy, Cobalt, Brass & Pine, Harbour and Terracotta are client and vertical presets.
    - Delegated to Claude, under a "restrained, executive-grade" guardrail:
      - Direction **B · Assurance** (Source Serif 4 headlines with Inter UI)
      - logo mark **1 · Orbit gap**, with the Tile variant as favicon
    - Kept as specified: the Spotlight tabs, the sliding glass switcher, the approval progress ring and the stateful controls.
    - Defaults are restrained: glow 0.35, blur 20 px, 5% sheen.
    - Deferred: whether to ship a live in-app Appearance customizer.
    - Verification: 197 contrast checks with 0 failures (`docs/design-system.md` §6), and a scripted preview test with 8/8 flows and 0 errors.

- [x] **1.2 VerticalConfig schema and the real-estate config**
  - **Files:** `packages/config/src/{schema.ts,load.ts,validate-cli.ts}`, `verticals/real-estate/*.ts`, `verticals/real-estate/prompts/system.md`.
  - **Brand schema (owner, 1.1; ADR-0012):**
    - `brand.tokens` = `{ primary, secondary, tint, primaryDark?, roundness (0–1), heading: 'sans' | 'serif' }`. This replaces `primary` + `accent`.
    - Seeds are hex strings, validated as colours.
    - Real-estate uses the **Brass & Pine** preset seeds (`docs/design-system.md` §5).
    - The Orvix agency brand uses the same schema with **Lagoon**.
  - **Copy limits (U6):** Zod max lengths:
    - hero ≤ 8 words (~60 characters)
    - subhead ≤ 160 characters
    - 3–4 value props (title ≤ 32, body ≤ 90 characters)
    - FAQ answer ≤ 280 characters
    - button ≤ 3 words
  - **Verify:** `pnpm --filter @orvix-ai-crm/config test && pnpm white-label:validate real-estate`
  - **Done when:** the schema rejects invalid configs (tests) and real-estate validates.
  - **Owner decisions (2026-12-08):**
    - Upgrades U1–U5 approved: config folders as workspace packages (U1); fixed `LeadStage`/`ResourceKind` enums in contracts (U2); `turbo boundaries` in `pnpm verify` (U3, ADR-0008); declarative field lists (U4); `agent.disclosure` (U5). ADR-0013.
    - All proposed validation rules and the extra copy limits approved.
    - **Markets:** the agency is globally neutral in US English; real estate is the US market (`en-US`, USD, `America/New_York`, sq ft; Buyer / Showing / Agent / Property); the second demo vertical uses a European locale.
    - **Demo brand:** the fictional **Cairnfield Realty**, always badged "Demo", in Brass & Pine with sans headings and a roof-chevron mark.
  - **Result (2026-12-08): PASS.**
    - **Built:** `packages/contracts` enums; `packages/config` (`schema.ts`, `fields.ts`, `primitives.ts`, `text.ts`, `prompt.ts`, `svg.ts`, `load.ts`, `validate-cli.ts`); `agency/` (Lagoon, Orbit-gap mark and tile); `verticals/real-estate/` (9 config files, mark, `prompts/system.md`).
    - **Implementation choice:** no schema defaults or transforms, so a parsed config equals its source and runtime code never parses (a type test asserts it). Seeds accept either hex case.
    - **Tests:** config 151 (93 one-rule rejection rows, property and fuzz tests, temp-folder file and CLI tests), contracts 3, agency 2, real-estate 3. They found two bugs, both fixed: an invalid locale crashed the cross-field rules, and the SVG check rejected `#fragment` links.
    - **Verify:** `pnpm --filter @orvix-ai-crm/config test && pnpm white-label:validate real-estate` → 151 passed; `✔ verticals/real-estate: valid (0 warning(s))`, exit 0. Real CLI exit 1 on a broken copy (both errors reported; files restored byte for byte) and exit 2 on `../../etc`, no argument, an unknown key. `pnpm verify` 21/21 with boundaries clean; a boundary probe failed as expected (exit 1).

- [x] **1.3 Contracts**
  - **Goal:** Zod schemas for every API payload and every tool's input and output (including catalog search and filters). Include the `GET /api/health` response (`{ ok: true }`), which was deferred from 0.4.
  - **Files:** `packages/contracts/src/**`.
  - **Package boundaries:** enforced since 1.2 by `turbo boundaries` in `pnpm verify` (ADR-0008). New dependencies between packages need the tag rules in the root `turbo.json` and the arrows in `docs/architecture.md` updated together. `contracts` already exports `LeadStage` and `ResourceKind` (1.2).
  - **Verify:** `pnpm --filter @orvix-ai-crm/contracts test`
  - **Done when:** schemas are exported, inferred types are used, and round-trip tests are green.
  - **Owner decisions (2026-12-08; ADR-0014):**
    - **U1–U7 approved:** endpoint registry (U1); Zod-free `/values` entry, with the client using `import type` (U2); RFC 9457 problems, including the Worker's 404 (U3); LLM-portable tool inputs, with money in **whole units of the tenant's currency**, never a named currency (U4, owner refinement); `[[c3]]` citation handles (U5); `reschedule_booking` + `cancel_booking` (U6); shared field types moved from config (U7).
    - **D1–D3 approved:** one booking service with chat and REST entry points (D1); the server resolves dates from `when` + optional `fromDate`/`toDate` (D2); approval cards show only server-verified `SlotOffer`s (D3).
    - **Portfolio realism (owner):** listings carry a gallery, an optional walkthrough clip, a display address, a rich description, highlights and a sale/rent `priceInterval`; resources carry `roleTitle` and `avatarUrl`; media URLs are root-relative paths or `https:` only. Media is fetched in 1.4, not here.
  - **Result (2026-12-08): PASS.**
    - **Built:** `packages/contracts/src/` `values.ts` (Zod-free), `enums.ts`, `primitives.ts`, `time.ts`, `errors.ts`, `system.ts`, `booking.ts`, `catalog.ts`, `leads.ts`, `knowledge.ts`, `calendar.ts`, `insights.ts`, `chat.ts`, `tools.ts`, `llm-schema.ts`, `realtime.ts`, `endpoints.ts` (31 endpoints; recorded as 32 until the 1.4a parity test counted them), and test examples for every schema. Config re-exports the moved field types; the Worker's health check and 404 use the contracts.
    - **Verify:** `pnpm --filter @orvix-ai-crm/contracts test` → **741 passed, 0 skipped** (round trips, strictness, no defaults or transforms, registry integrity, LLM portability incl. 200 random vertical specs, tenant-key guards, fast-check properties, Zod-free `values.ts`). A temporary `tenantId` in `book_appointment`'s input failed 4 tests, then was reverted byte for byte. Config 151/151, real estate 3/3, agency 2/2, platform 3/3. `pnpm verify` 21/21 with boundaries clean. `pnpm check:bundle` PASS (23.18 / 9.01 KiB; no Zod in the Worker). Client: `import type` costs 0 bytes and `LEAD_STAGES` 254 B gzip (was 18.3 KB).

- [x] **1.4a Fixtures, contract and config revisions, MSW** (owner split, 2026-12-08; U9)
  - **Owner decisions (2026-12-08; ADR-0013, ADR-0014 revised; ADR-0015 new):**
    - **U1–U9 approved.** U1 `priceInterval` on catalog search (REST and `search_catalog`); U2 `budgetInterval` on leads and extraction (C2.1 `budget_interval`); U3 `MediaImage.variants`; U4 rentals in the real-estate config; U5 UUIDv5 fixture IDs; U6 relative-time fixtures; U7 honesty labels (seed leads `source: seed`, transcripts `mode: replay`, mock telemetry marked); U8 fair-housing copy scan; U9 this split.
    - **Owner addition:** a structured `credit` (author name and link, source name and link; `https:` only) on `MediaImage` and `MediaVideo`, added now so 1.4b doesn't change contracts.
    - **Agent avatars:** monograms from initials and brand tokens; the optional `avatar` stays for clients' consented photos.
    - **Market:** Atlanta metro (Midtown, Old Fourth Ward, Virginia-Highland, Decatur, Brookhaven, Roswell), `America/New_York`.
    - **Boundaries:** `config → core` and `platform → vertical` (`turbo.json`, `docs/architecture.md`).
  - **Files:** `packages/contracts` (catalog, leads, tools, primitives, values); `packages/core/src/{time,uuid}.ts`; `packages/config/src/{seed,seed-files,fair-housing,fixtures-cli}.ts` and `load.ts`; `verticals/real-estate/` (config, `seed/**`); `apps/platform/plugins/vertical-seed.ts`, `apps/platform/src/client/mocks/**`.
  - **Verify:** `pnpm fixtures:validate && pnpm verify && pnpm check:bundle`
  - **Done when:** every fixture parses at now and at 6 anchor dates; MSW serves every registry endpoint with its contract, declared errors and flows; the Worker bundle is unchanged and contains no mock code.
  - **Result (2026-12-08): PASS.** See `PROGRESS.md` (1.4a row) for the numbers.

- [x] **1.4b Portfolio media: listing photos and walkthrough clips** (revised by the owner, 2026-12-08; starts after the 1.4a push)
  - **Why revised:** Pexels paused new API keys. The owner set up `UNSPLASH_ACCESS_KEY` and `COVERR_API_KEY` in the local shell (never printed or committed; names in `docs/env.md`).
  - **Ledger first** (rows recorded in 1.4a, `docs/free-tier-ledger.md` → "Demo content sources"): Unsplash API (photos, hotlinked), Coverr REST API (3 clips, self-hosted), Pexels (excluded: key issuance paused), Pixabay and Wikimedia (excluded), Zillow Research (price calibration, used in 1.4a), Nominatim (street check, used in 1.4a). Re-confirm the live limits from response headers on the first call.
  - **Listing photos: Unsplash API, hotlinked (0 MB in git):**
    1. Fetch small previews into `/tmp/` only, for Claude's inspection (Atlanta architectural fit, one cohesive property per listing, no people, logos, watermarks, house numbers, snow or palms) and the owner's shortlist review on `127.0.0.1`.
    2. Store hotlinked `https://images.unsplash.com/…` URLs derived from `photo.urls.raw`, **keeping `ixid`**, with Imgix parameters in `MediaImage.variants` (`w=960` / `w=1920`, `fm=avif` / `fm=webp`, `fit=crop`) and a WebP `url` fallback.
    3. Trigger `photo.links.download_location` once per approved photo.
    4. Fill `credit` and the manifest with the photographer's name and profile link, using `?utm_source=orvix_ai_crm&utm_medium=referral`, so the lightbox and demo credits show attribution.
    5. Stay under the Demo limit (50 requests/hour): cache search responses in `/tmp/`, read `X-Ratelimit-Remaining`, and batch the `download_location` pings across hourly windows if needed.
    6. CSP: `img-src` must allow `https://images.unsplash.com` (`docs/security.md`); no runtime Unsplash API calls from browsers or the Worker.
  - **Three flagship walkthrough clips: Coverr REST API, self-hosted:**
    - Query locally with the `x-api-key` header (no Coverr MCP connector), filtered with `filter=is_ai_generated:false` (authentic camera footage only).
    - Call `PATCH /videos/:id/stats/downloads` once per selected clip, per Coverr's API terms. (The ledger notes two doc conflicts to settle on the first live call: header vs query auth, and which call records a download.)
    - Originals go to `~/orvix-archive/media-originals/` (never git). `pnpm media:build` (system ffmpeg) makes 10–12 s, 1080p, muted H.264 MP4s of at most 4 MiB each, plus hashed WebP/AVIF posters, in `verticals/real-estate/media/`, with Coverr and creator credit.
  - **Visual sign-off gate:** a local `127.0.0.1` review page with every listing card, gallery, the 3 clips and the credits, for the owner's sign-off before the 1.4b commit.
  - **Verify:** `pnpm fixtures:validate && pnpm verify && pnpm check:bundle`, plus a media test (every featured listing has a clip; every image has alt text, size and credit; clip and poster budgets hold).
  - **Done when:** the owner signs off the review page and every check passes.
  - **Owner decisions at the gates (2026-12-08; ADR-0015 revised):**
    - **Approved before the start:** about 74 photos in a 5/3/1 layout (featured / other active / inactive); read the limit from `X-Ratelimit-Remaining` and cache every search in `/tmp/`; probe `fm=avif` once (it works, so no `auto=format` fallback); strictly exclude Unsplash+; two local sign-off gates.
    - **Gate 1 (shortlist):** **layout B**, so the featured listings are the farmhouse, the corner condo and `midtown-two-bedroom-apartment` (the mill loft is no longer featured). The Raleigh NC farmhouse set. `TOW873` swapped for a townhouse-row exterior.
    - **Delegated to Claude:** keep or swap `ROO447` and the condo clip. Both were swapped: `ROO447` showed the Space Needle, so it became a Midtown skyline view (`ATL913`). The condo clip showed downtown Los Angeles.
    - **Clips: two, not three (owner, after 48 Coverr searches):** the farmhouse and the 2-bed apartment get clips; the corner condo is a **photo-only flagship**. The media test therefore checks "every clip belongs to a featured listing" instead of "every featured listing has a clip".
    - **Posters (owner):** a clean, bright mid-clip frame, never frame 0. `media:build` enforces the middle half of the clip and a mean luma of at least 80.
  - **Result (2026-12-08): PASS** (owner signed off Gate 2). See `PROGRESS.md` (1.4b row) for the numbers.
    - **Built:**
      - 74 hotlinked Unsplash photos in `seed/catalog.json`, with `media/credits.json`.
      - 2 self-hosted clips plus WebP/AVIF posters in `verticals/real-estate/media/`, with `media/clips.json`.
      - `packages/config/src/media.ts` (`checkMedia`, manifests, budgets) and `media-cli.ts` (`pnpm media:build`).
      - Media checks run in `fixtures:validate` and `white-label:validate`; alt text is fair-housing scanned.
      - Featured flags set to layout B.
    - **Verify:**
      - `pnpm fixtures:validate` → valid (74 photos, 2 clips).
      - `pnpm verify` → turbo 21/21 with 0 cached (config 216, real estate 19).
      - `pnpm check:bundle` → 23.18 / 9.01 KiB (unchanged).
      - The media test passes in `verticals/real-estate/media.test.ts`.
      - Negative probes (an orphaned file, a credit mismatch) → exit 1, reverted.

- **1.5 UI foundation** (owner split into 1.5a and 1.5b, 2026-12-08; D3)
  - **Goal:** Tailwind v4, tokens generated from `brand.tokens`, shadcn primitives, theme toggle, and fonts self-hosted.
  - **From 1.1 (ADR-0012, owner-approved U1–U5, U7):** generator ported to `packages/core` with property tests and matching the six presets; the `white-label:validate` gate naming the failing pair; nested `data-preset` scopes with `data-mode` on `<html>` and utilities reading variables (`@theme inline`), proven by a test; the craft layer (§8–11); self-hosted fonts with metric-matched fallbacks; logical properties only (U5); the brand-literal guard (U7).
  - **Owner decisions (2026-12-08; ADR-0012 revision 1.5, new ADR-0016):**
    - **D1:** 12-step OKLCH scales (`primary`, `secondary`, `neutral`) per mode replace the 6-step ramp; semantic tokens must equal the 1.1 output (`golden-1.1.json`).
    - **D2:** primitives on **Base UI 1.9.0** through the pinned shadcn CLI; no `tw-animate-css`, no `sonner`.
    - **D3:** this split, with one `127.0.0.1` gate, one commit and a separate push approval per part.
    - **D4:** Vitest browser mode (Playwright provider) + `axe-core` in `packages/ui`, in `pnpm verify` and CI; CI caches the Playwright Chromium binary keyed by the Playwright version.
    - **U1–U8:** ring tokens and checks on every surface (`--sidebar-ring`, `outline` rings, `forced-colors`); Latin + Latin Extended fonts, Inter weight-only, fallbacks verified with `@capsizecss/unpack`, OFL licences shipped, the Source Serif 4 file chosen at the 1.5a gate; View Transition theme cross-fade; `--color-*: initial` plus brand-literal and logical-property guards; opt-in glow budget; `/__preview/*` only in dev and `ORVIX_PREVIEW=1` builds; client CSS ≤ 32 KiB and initial JS ≤ 250 KiB gzip in `check:bundle`; boundaries `ui → core, contracts` and `platform → agency`.
    - The package-boundary question from 1.2/1.3 is settled: `config → core` exists since 1.4a, and U8 adds the two new edges.

- [x] **1.5a Token engine, theming, fonts, CSS pipeline and guards**
  - **Files:** `packages/core/src/color/**` (maths, fitting, checks, scales, presets, golden and property tests); `packages/config` (the brand gate in `white-label:validate` and the agency test); `packages/ui/src/{styles,theme,appearance,fonts}/**` and its node + browser test projects; `apps/platform` (`plugins/theme.ts` → `virtual:orvix-theme.css`, the head script and font preloads in `index.html`, Tailwind via `@tailwindcss/vite`, `/__preview/tokens`, `scripts/check-bundle-size.ts`); `.github/workflows/ci.yml` (Chromium cache); `biome.json`.
  - **Tests:** golden match with 1.1 (28 tokens × 6 presets × 2 modes and the 197 ratios); fast-check (every seed triple either passes every check or reports the failing pairs; deterministic; achromatic seeds); scale and ring checks; browser tests (a nested scope re-themes only its subtree, mode switching, axe with 0 serious or critical issues across presets × modes, rings visible at ≥ 3:1, `data-motion="reduced"`); guards (brand literals, logical properties, no default Tailwind palette); the head-script hash; font-metric drift.
  - **Negative probes** (reverted byte for byte): an unfittable seed → `white-label:validate` exit 1 naming the pair; a seed colour in a component → the guard fails; `ml-2` → the logical-property guard fails; `@theme` without `inline` → the nested-scope test fails; a changed head script → the hash test fails; preview code in a production build → `check:bundle` fails.
  - **Gate:** an `ORVIX_PREVIEW=1` build in `/tmp/orvix-previews/step-1-5a/`, served on `127.0.0.1` only (0 external requests, 0 console errors checked first): modes, presets, the nested-scope demo, scales with live ratios, typography with the Source Serif 4 specimen (optical size vs weight only, with byte counts), the logo, surfaces and glass over the worst-case backdrop, rings on every surface, the cross-fade.
  - **Verify:** `pnpm verify && pnpm check:bundle && pnpm white-label:validate real-estate && pnpm fixtures:validate`; `/__preview/tokens` renders.
  - **Done when:** the owner signs off the gate, and switching a vertical's brand tokens re-themes its scope with no code change.
  - **Owner decisions at the gate (2026-12-09):** signed off. **Source Serif 4 uses the optical-size file** (122 KB Latin; first load with Inter 166.62 KiB), budgeted at 170 KiB in `check:bundle`. CI caches the Playwright Chromium binary keyed by the Playwright version.
  - **Result (2026-12-09): PASS.**
    - **Built:**
      - `packages/core/src/color/` (exact port of the 1.1 maths and fitting, `--sidebar-ring`, ring checks on every surface, 12-step scales, two repairs that only act on failing pairs, presets).
      - `packages/config` `brandContrastProblems` in both validators.
      - `packages/ui`: `themeCss`, the appearance runtime and head script (CSP hash recorded), fonts with measured fallbacks, `theme.css` / `base.css` / `motion.css`, guards, node + browser test projects, the DOM-free `./build` entry.
      - `apps/platform`: `plugins/theme.ts` + `theme-data.ts` (run through tsx; Vite 8's config loader can't import workspace TypeScript), Tailwind 4.3.5, `/__preview/tokens`, `check:bundle` client budgets.
      - CI Chromium cache.
    - **Implementation choices (owner informed at the gate):** presets in `core`, not `config` (U8 boundaries); with the repairs no `#RRGGBB` seed triple fails (27,220 tried), so the gate's failure path is probed by tightening a threshold; preview utilities in their own stylesheet; `check:bundle` refuses a foreign deploy redirect; the head script sits right after `<meta charset>`.
    - **Verify:**
      - `pnpm verify` 21/21 (also with 0 cached): core 52, ui 58 (35 in Chromium), config 218, platform 252, agency 3, real estate 20, contracts 753.
      - Golden: 6 presets × 2 modes × 28 tokens identical; the 197 checks within 0.10.
      - `check:bundle` PASS: Worker 23.18 / 9.01 KiB unchanged; client CSS 6.46 KiB; initial JS 66.98 KiB; fonts 166.62 KiB first load; 0 preview code; 1 inline script matching its hash.
      - `white-label:validate` and `fixtures:validate` valid.
      - 7 negative probes failed as designed and were reverted byte for byte.
      - Gate page: 0 external requests, 0 console errors, CLS 0, axe 0 serious or critical in 16 runs.

- [x] **1.5b Primitives and craft layer**
  - **Includes:** shadcn on Base UI, restyled to tokens and logical properties: Button (primary capsule, smoked, ghost, link, danger, icon, loading), status capsules (success, danger, warning, Replay, Demo, live dot), Card, Field, Input, Textarea, Checkbox, Switch, Radio, Select, Spotlight Tabs, the sliding glass switcher, Tooltip, Popover, Dialog, Sheet, Menu, Toast, Skeleton, Separator, monogram Avatar, Kbd, the Solar/Lunar theme switch, Logo, AmbientLight. Deferred to their steps: command menu (1.6), approval ring (1.8), board and table (1.9), hold-to-confirm, upload and stepper (1.10–1.11).
  - **Tests:** axe 0 serious or critical for every primitive across presets × modes; keyboard behaviour; the glow budget (at most one glowing action per view); target sizes ≥ 24 px (44 px on touch).
  - **Gate:** `/tmp/orvix-previews/step-1-5b/` on `127.0.0.1`: every primitive in every state, a keyboard focus tour, spring demos.
  - **Verify:** `pnpm verify && pnpm check:bundle`.
  - **Done when:** the owner signs off the gate.
  - **Owner decisions (2026-12-09; ADR-0016 "1.5b additions"):** static hover and focus states through `data-force-state` (for the gallery and the 1.14 baselines); at the gate, signed off and **accepted the Select focus-guard axe finding** as Base UI's intended focus management, with `aria-hidden-focus` kept active everywhere else (a test allows it only on `[data-base-ui-focus-guard]` while a Select is open).
  - **Result (2026-12-09): PASS.**
    - **Built:** `packages/ui/src/components/` (the 25 primitives listed above), `lib/` (`cn()` taught our theme, `BrandScope` with per-scope portal hosts, glow budget, monograms), `styles/components.css` (gloss, smoked, hit-area utilities; Spotlight beam, Solar / Lunar switch, skeleton), forced-state variants in `theme.css`; browser tests for primitives, overlays and craft; `apps/platform` `/__preview/primitives` (deep links `?workspace=&dir=&density=`).
    - **Implementation choices:** the pinned CLI only printed the Base UI sources into `/tmp` (nothing installed in the repo); Sheet is a Base UI Dialog with logical sides; the Toaster keeps the dismiss button out of the tab order while Base UI hides it; the appearance runtime cross-fades only top-level (a Chromium 159 iframe crash); RTL rules use `[dir="rtl"]` because the build rewrites `:dir()`; `lucide-react` 1.88.0 (2-day rule) also in the platform.
    - **Verify:** `pnpm verify` 21/21 (ui 129: node 40, browser 89); `pnpm check:bundle` 9/9 PASS (client CSS 12.36 KiB, initial JS 67.13 KiB, Worker unchanged); `white-label:validate` and `fixtures:validate` valid; 5 negative probes failed as designed. Gate page: 0 external requests, 0 console errors, CLS 0, axe 0 serious or critical apart from the accepted Select guards, glow ≤ 1 per view.

- [x] **1.6 App shell and routing**
  - **Goal:** TanStack Router; public layout and admin layout (sidebar on desktop, bottom nav on mobile); MSW boots in dev and preview.
  - **Note (1.4b):** serve `verticals/<key>/media/` at `/media/<key>/` in dev, preview and the production build (Workers Static Assets; long-lived immutable caching suits the content-hashed names). Clip URLs in the fixtures already use this path.
  - **Owner decisions (2026-12-09; ADR-0017):** D1–D9 and U1–U6 approved as recommended.
    - **U1** file-based TanStack Router with `autoCodeSplitting` (plugin before `react()`), `routeTree.gen.ts` committed with a CI drift check, scroll restoration, intent preloading. **U2** the command menu is a `packages/ui` primitive on Base UI `Dialog` + `Autocomplete` (no `cmdk`). **U3** `msw/vite` in `worker-only` mode, added only in dev and `ORVIX_PREVIEW=1` builds; `check:bundle` fails on `mockServiceWorker.js`, MSW code or seed data in production. **U4** `public/_headers`: `public, max-age=31536000, immutable` on `/assets/*` and `/media/*`, **only because media names are content-hashed** (owner condition: the media plugin fails the build on an unhashed name; unhashed media would get `public, max-age=86400, stale-while-revalidate=604800`). **U5** a build-time `virtual:orvix-brands` registry (name, wordmark, mark, locale/direction, terminology, stage labels). **U6** our own focus-to-`<h1>`, live-region announcement and document title on navigation.
    - **D1** the workspace brand comes from the session (`/api/me` → `tenant.verticalKey`); URLs are `/app/*` with no vertical key. **D2** no widget routes (1.7, 1.8, 4.4 own them). **D3** the Appearance sheet offers mode, surfaces, motion, density and text size only. **D4** mobile: top bar + bottom dock (4 destinations + More sheet). **D5** TanStack Query in the entry. **D6** count badges deferred to the data steps. **D7** guest-only profile; sign-in in 2.9; "Reset demo" waits for hold-to-confirm. **D8** ⌘/Ctrl+K and ⌘/Ctrl+J, with an Alt+J fallback on Windows and Linux. **D9** a pre-use docs commit, then one gate and one commit.
    - **Dependencies (2-day rule, cutoff 2026-12-06 22:47 UTC):** `@tanstack/react-router` 1.171.0, `@tanstack/router-plugin` 1.170.1 (dev), `@tanstack/react-query` 5.108.6 (5.108.7 is inside the window). No `cmdk`, router devtools, `@tanstack/zod-adapter` or hotkeys library.
  - **Routes:** `/` (agency; 1.7 prerenders it), `/app` → `/app/pipeline`, `/app/{pipeline,catalog,knowledge,calendar,insights}` (workspace placeholders for 1.9–1.12, one lazy chunk each), workspace and agency 404s, an error screen per layout; `/__preview/*` stays outside the router; `?panel=ai|appearance|none` on `/app/*`; preview builds also take `?preset=` and `?dir=rtl`.
  - **Files:** `apps/platform/src/client/` (`main.tsx` boot order: appearance → MSW in dev/preview → router; `router.tsx`, `routes/**`, `routeTree.gen.ts`, shell wiring, nav and command registries, shortcuts, focus and announcer, `apiFetch`, the MSW browser boot); `apps/platform/plugins/` (`theme.ts` adds `virtual:orvix-brands`; new `vertical-media.ts`); `apps/platform/public/_headers`; `vite.config.ts`; `scripts/check-bundle-size.ts`; `packages/ui/src/components/` (command, rail, dock, panels, page header, skip link) with browser tests; `biome.json`; CI drift check.
  - **Tests:** `packages/ui` browser tests (command menu keys, focus return and axe in 6 presets × 2 modes and RTL; rail collapse, `aria-current` and rings on the sidebar; dock 44 px targets; the one-panel rule and Esc; skip link); platform node tests (every nav item and command maps to a route; the `?panel` validator; shortcut matching per platform; the brand registry's shape; the media plugin emits only hashed media files). **Negative probes** (reverted byte for byte): a nav item with no route; an MSW boot in a production build; `outline-none` on a command item; a missing skip link; an unhashed media file.
  - **Gate:** an `ORVIX_PREVIEW=1` build in `/tmp/orvix-previews/step-1-6/`, served with `vite preview` on `127.0.0.1:4517`. A scripted Playwright + axe checker first: every route and a forced error state at 390×844, 768×1024, 1440×900 and 1920×1080; light and dark; `agency`, `real-estate`, the six presets and RTL; 0 console errors or warnings; 0 external requests; axe 0 serious or critical (pages, open command menu, drawer and sheets); rings ≥ 3:1 on every Tab stop; 24 / 44 px targets; CLS 0; glow ≤ 1 per view; skip link, focus and announcement, scroll restoration, shortcuts, `?panel=` deep links, reduced motion, `/media` type and cache header. Then a screenshot contact sheet and the live server for the owner; the server is stopped afterwards.
  - **Verify:** `pnpm verify && pnpm check:bundle && pnpm white-label:validate real-estate && pnpm fixtures:validate`; `pnpm --filter @orvix-ai-crm/platform dev` and all routes load with 0 console errors (scripted).
  - **Done when:** there's no console error on any route, and the owner signs off the gate.
  - **Owner decisions at the gate (2026-12-09; ADR-0017 "Gate"):** signed off, and approved four small deviations: (1) the agency mobile menu arrives with 1.7's section links (nothing to put in it yet); (2) `?panel=` holds one value, so at ≥ 1680 px with both panels open the URL names the last one opened and a reload restores that one; (3) the checker exempts the console output of the deliberate `?mock=session.me:INTERNAL` error demo; (4) English copy under the preview-only `?dir=rtl` shows standard bidi punctuation.
  - **Result (2026-12-09): PASS.**
    - **Built:** `packages/ui` shell primitives (`Rail`, `RailSection`, `RailItem`, `Dock`, `DockItem`, `PageHeader`, `SkipLink`, `SidePanel`, `CommandMenu` on Base UI Dialog + Autocomplete) with shell CSS; `apps/platform` file routes (`/`, `/app` → `/app/pipeline`, five workspace pages, 404s and error screens), the router + Query entry, the workspace shell (session brand, rail, paired panels, sheets below 1280 px, phone top bar + dock + More sheet, shortcuts, the lazy command menu, focus/announcer, route fade), the agency layout and landing placeholder, `apiFetch`/`meQuery`, the MSW browser boot, `virtual:orvix-brands`, `plugins/vertical-media.ts`, `public/_headers`, the `check:bundle` mock guard and chunk report, the CI route-tree drift step.
    - **Findings that changed code:** the 1.4a seed plugin watched a folder, which Vite 8's dev server resolves as a module (HTTP 500 once MSW booted); the command menu's search input had no ring (the row now carries it); axe's label-in-name on the "Esc" close button; the collapsed rail's grids sized to long labels.
    - **Verify:** `pnpm verify` 21/21 (ui 156, platform 277); `pnpm check:bundle` 10/10 (initial JS 117.77 KiB, CSS 15.55 KiB, no preview or mock code, Worker unchanged); `white-label:validate` and `fixtures:validate` valid; 5 negative probes failed as designed and were reverted byte for byte; dev-server route check 0 console errors; the scripted checker on the `ORVIX_PREVIEW=1` build: 72 page loads + 16 brand and 2 RTL runs + every interaction, 0 failures. See `PROGRESS.md` (1.6 row).

- [x] **1.7 Landing page** (prerendered)
  - **Sections:** hero, live widget slot, scenario chips, proof strip (eval stats), vertical switcher, how-it-works, FAQ, CTA. Copy is concise.
  - **Done when:** it renders at 390 px and 1440 px with no horizontal scroll.
  - **Note (1.4b, owner-approved):** `<link rel="preconnect" href="https://images.unsplash.com">` and `fetchpriority="high"` (no lazy loading) on the hero or first featured cover image, the LCP element. Render covers as `<picture>` from `variants` (AVIF, then WebP) with `width`/`height` set to avoid layout shift. One flagship is photo-only, so featured cards must look complete without a clip. **Superseded for `/` by D4 (2026-12-09):** the landing uses self-hosted clip stills only (no third-party request, no `preconnect`); the `<picture>` rule still applies to covers in the widget and workspace.
  - **Owner decisions (2026-12-09; ADR-0017 "Revision 1.7", ADR-0001, ADR-0013 "Revision 1.7"):** D1–D9 and U1 approved as recommended.
    - **D1** prerender `/` in-house with `react-dom/static` during `vite build` and hydrate it after `router.load()` (probe first; fallback: replace the markup). **D2** static route shells (`app.html`, `app/<page>.html`) + `404.html` and `not_found_handling: "404-page"` (probe first; fallback: a Worker-served shell); a direct load of `/app/<unknown>` must render the workspace 404 inside the shell. **D3** `AgencyConfig` gains `copy` and `landing`. **D4** self-hosted stills only on `/`. **D5** replay-backed hero scenarios through `virtual:orvix-showcase`; the seed-leak markers skip showcased keys. **D6** proof strip: guarantees only; metric tiles once measured results exist (preview-only "Demo" sample at the gate). **D7** one Cairnfield Realty showcase card until 4.6. **D8** no `/api/warm` call yet (G1). **D9** a pre-use docs commit, one gate, one commit.
    - **U1** failing `check:bundle` checks: initial JS + landing chunk ≤ 250 KiB gzip, `/` prerendered (one `<h1>`), one inline script, every route shell present with `noindex`; landing HTML gzip reported.
    - **Also:** the agency mobile navigation sheet (1.6 gate deviation 1), an SSR-safe `ThemeSwitch`, SEO meta, a locally captured 1200×630 Open Graph image, an SVG favicon, `robots.txt` and `sitemap.xml`. No new dependencies.
  - **Files:** `agency/` (`copy.ts`, `landing.ts`, the Open Graph image); `packages/config` (agency `copy`/`landing` and vertical `showcase` schemas, validators, tests); `verticals/real-estate/` (`showcase`); `packages/ui` (`ThemeSwitch` server snapshot); `apps/platform` (`routes/index.tsx`, landing sections, the agency header and mobile sheet, `main.tsx` hydration, `plugins/prerender.ts`, `virtual:orvix-showcase` in the theme plugin, `wrangler.jsonc`, `scripts/check-bundle-size.ts`).
  - **Negative probes** (reverted byte for byte): `window` used at module scope in landing code (the build fails naming the module); a time-dependent value (a hydration error in the checker); prerendering turned off (`check:bundle` fails); a second glowing action (the glow check fails); agency copy over a limit (`white-label:validate` exit 1); a non-showcased listing title in the landing (`check:bundle` seed check fails).
  - **Gate:** an `ORVIX_PREVIEW=1` build in `/tmp/orvix-previews/step-1-7/` on `127.0.0.1:4518` (`vite preview`). The scripted Playwright + axe checker comes first: 390/768/1440/1920 × light/dark, reduced motion, RTL; 0 console errors (incl. hydration), 0 external requests, axe 0 serious or critical (page and open sheet), CLS 0 across hydration, glow ≤ 1, no horizontal scroll, Tab order, the LCP element per viewport, anchor focus, the sheet's focus return, the D2 status and shell checks. Then a contact sheet and the live server for the owner; stopped afterwards.
  - **Verify:** `pnpm verify && pnpm check:bundle && pnpm white-label:validate real-estate && pnpm fixtures:validate`, the checker with 0 failures, and the owner's sign-off.
  - **Owner decisions at the gate (2026-12-09; ADR-0017 "Revision 1.7" → "Gate"):** signed off the `127.0.0.1:4518` review (contact sheet, copy, all four widths in both modes) and the implementation choices reported there: showcase keys live with the vertical (1–3 scenarios, 0–2 listings); one `virtual:orvix-landing` module; `pnpm white-label:validate agency` and a build that refuses invalid agency copy; display strings formatted at build time; no `fetchpriority="high"` on the hero still (the `<h1>` is the LCP element at every width); dev keeps the SPA fallback; the build report is tied to its `index.html`. One polish before the commit: no gap between a citation chip and the following punctuation. The inline-style note goes into `docs/security.md`; the CSP choice stays with 4.3.
  - **Result (2026-12-09): PASS.**
    - **Built:** `agency/` `copy.ts`, `landing.ts` and `assets/og.png`; `packages/config` `LandingSchema`, `ShowcaseSchema`, `showcase.ts` (checked against the seed, projected to display fields), the agency validator and CLI path; `verticals/real-estate/showcase.ts`; `packages/ui` a prerender-safe `ThemeSwitch` and the `Segmented` pre-hydration look; `apps/platform` the landing page (`src/client/landing/`), the agency header with section links and the lazy mobile menu sheet, `prerender.tsx` + `plugins/prerender.ts` (render, route shells, `404.html`, SEO tags, `og.png`, `robots.txt`, `sitemap.xml`, `dist/prerender.json`), `virtual:orvix-landing` and the favicon in the theme plugin, hydration in `main.tsx`, `/__preview/og`, `not_found_handling: "404-page"`, and the U1 checks in `check:bundle`.
    - **Verify:** `pnpm verify` 21/21 (forced run: config 266, ui 160 with 120 in Chromium, platform 293, contracts 753, core 52, real estate 20, agency 3); `pnpm check:bundle` 14/14 (landing JS 142.04 KiB, initial JS 118.03 KiB, CSS 16.50 KiB, `index.html` 8.13 KiB gzip, Worker 23.18 / 9.01 KiB unchanged); `white-label:validate` real estate and agency, `fixtures:validate` valid; 6 negative probes failed as designed; dev-server route check 0 console errors; the scripted checker 0 failures. See `PROGRESS.md` (1.7 row).

- **1.8 Chat widget, all states** (owner split into 1.8a and 1.8b, 2026-12-09; D8)
  - **States:** idle, streaming, citations, property cards, slot picker, approval card, booked, `SLOT_TAKEN` alternatives, replay banner, rate-limited, Turnstile, error, offline. **Owner additions (2026-12-09):** thinking, stopped, approval-busy, declined, replay-budget, turn-limit (19 in all).
  - **Done when:** each state is reachable at `/__preview/chat/<state>`.
  - **Note (1.4b, owner-approved; also 1.9 and 1.10):** a graceful fallback for a withdrawn or failed hotlinked photo. On `error`, swap in a brand-tinted placeholder of the same size with the alt text, and keep the credit. Clips use `preload="none"`, `muted`, `playsinline` and the WebP `posterUrl`; a `<picture>` overlay can serve the AVIF sibling (same file stem) until play.
  - **Owner decisions (2026-12-09; new ADR-0018, design-system §11 "Chat widget"):** D1–D8 and U1–U7 approved as recommended.
    - **D1** display components in `packages/ui/src/chat/` (props only, contracts as types), logic in `apps/platform/src/client/chat/`. **D2** a view model shaped like AI SDK 7 `UIMessage` parts and a small in-house UI-message-stream reader against MSW; no `ai` / `@ai-sdk/react` in 1.8 (3.6 decides on `useChat` with measured sizes). **D3** option A: choosing a time opens the approval card at once (server-verified `SlotOffer`, listing from a server search result, contact fields) and books through `POST /api/bookings`; a model-initiated `book_appointment` approval uses the same card read-only; Approve is disabled without a verified match. **D4** the composer only in dev and `ORVIX_PREVIEW=1` builds until 3.6; production keeps 1.7's samples. **D5** a fixed-height hero frame with an internally scrolling log, a composer and "Back to samples". **D6** Unsplash covers served from a local `/tmp` cache by a preview-only MSW handler (0 external requests at the gate; 1.14 reuses it). **D7** Undo for 10 s after a booking (REST cancel), with a toast in the workspace only. **D8** this split, each part with its own gate, commit and push.
    - **U1** accessible streaming (no live region around message text, `aria-busy` while streaming, one polite announcement per completed message, alerts only for blocking errors, focus stable). **U2** Stop and Retry. **U3** a safe in-house Markdown subset (no links, images or HTML). **U4** `field-sizing: content` (1.8a) and `interactive-widget=resizes-content` with a VisualViewport fallback for iOS (1.8b). **U5** the Turnstile box reserved at 300×65 `flexible`. **U6** `check:bundle` fails if the chat chunk or Zod reaches the landing's first load. **U7** a mock booking emits `booking.created`.
    - **Owner notes:** (1) 1.8a includes a deterministic check that the missing-photo fallback renders the brand-tinted placeholder and keeps the alt text and credit; (2) 1.8b verifies that the U4 viewport change has no layout side effects on `/` and `/app/*`.
    - **No new dependencies.**

- [x] **1.8a Chat display components and all 19 states**
  - **Files:** `packages/ui/src/chat/` (view-model types; frame and toolbar; message list, visitor and assistant messages, thinking and streaming; the safe Markdown subset with citation chips, source popover and "Sources" line; property cards with the photo fallback and credit; slot picker; approval card with the progress ring and check medallion; notices; composer; suggestion chips; the status-region announcer; pure helpers for parsing, citation numbering and approval verification) and its node + browser tests; `packages/ui/src/components/side-panel.tsx` (a body option so the chat owns its scrolling); `apps/platform/src/client/chat/format.ts` (card display strings from the vertical's card spec); `apps/platform/src/client/preview/chat/` (state registry, fixtures from the mock store at a fixed instant, the state pages with `?host=hero|drawer`, `?variant=`, `?dir=rtl`); `apps/platform/src/client/mocks/` (the D6 image-cache handler; MSW also boots for `/__preview/*`); `main.tsx` (preview boot order).
  - **Tests:** `packages/ui` node tests (Markdown subset and citation parsing with fast-check: never throws, never emits markup it wasn't given, partial markers while streaming; citation numbering; approval verification) and browser tests (axe 0 serious or critical for every chat component in 6 presets × 2 modes; keyboard: Enter, Shift+Enter, composition, chips, slot picker, popover; the announcement count while a message streams; no live region around message text; chips flush with punctuation; the photo fallback keeps size, alt text and credit; Approve disabled without a verified slot or listing; focus after Approve; rings ≥ 3:1 and 24 / 44 px targets; reduced motion; RTL; no glow in the widget); platform node tests (the registry has 19 states with fixtures and pages; fixtures parse with their contract schemas; card formatting).
  - **Negative probes** (reverted byte for byte): a lenient approval verifier (the disabled-Approve test fails); message text inside a live region (the announcement test fails); a gap after a citation chip (the flush test fails); a glowing Approve (the glow test fails); a link renderer in the Markdown subset (the no-links test fails); the photo fallback removed (the fallback test fails); a physical utility in chat code (the logical-property guard fails).
  - **Gate:** an `ORVIX_PREVIEW=1` build in `/tmp/orvix-previews/step-1-8a/` with the D6 cache, on `127.0.0.1:4519` (`vite preview`). The scripted Playwright + axe checker first: all 19 states (and their variants) × both hosts × 390/1440 × light/dark, spot checks at 768/1920, RTL, reduced motion; 0 console errors, 0 external requests, axe 0 serious or critical (incl. the open source popover and the phone sheet), no horizontal scroll, no glow in the widget, rings on every Tab stop, the photo fallback (placeholder, alt text, credit), Approve disabled without a match. Then a contact sheet and the live server for the owner; stopped afterwards.
  - **Verify:** `pnpm verify && pnpm check:bundle && pnpm white-label:validate real-estate && pnpm white-label:validate agency && pnpm fixtures:validate`, the checker with 0 failures, and the owner's sign-off.
  - **Done when:** the owner signs off all 19 states on the gate.
  - **Owner decisions at the gate (2026-12-09; ADR-0018 "Gate (1.8a)"):** signed off all 19 states and 6 variants (contact sheet and live walkthrough, both hosts, light and dark, 390 and 1440). Confirmed: (1) the Replay badge only on the two replay preview states (every mock reply in the 1.8b widget is labelled Replay); (2) the approval card at the end of its message, after the assistant's text; (3) "New conversation" in the hero header and in the drawer's panel header; (4) both extra approval variants (assistant-requested with read-only details; a time the server never offered, Book disabled); (5) the focus-ring fade on the older dock, segmented switcher and tabs is fixed in 1.8b. Also approved: the side-panel width test waits for the end state.
  - **Result (2026-12-09): PASS.**
    - **Built:** `packages/ui/src/chat/` (view-model types; `ChatPanel` frame for both hosts; `ChatThread` with the polite announcer; the safe Markdown subset with glued citation chips, source popover and "Sources" line; property cards with the missing-photo fallback and credit; slot picker; approval card with the progress ring, check medallion and Undo; notices incl. the 300×65 human-check box; composer; pure `verifyApproval`) and its node + browser tests; `SidePanel` `headerActions` and `bodyClassName`; `apps/platform` `chat/format.ts`, the state registry and pages (`/__preview/chat/<state>`, 19 states + 6 variants), the preview-only Unsplash cache handler (D6; MSW also boots on `/__preview/*`).
    - **Findings that changed code (gate checker):** a button inside a `container-type` element (the card's container query) scrolled the chat log on mouse press in Chromium, so "Not now" and "Book" clicks never landed (the card now uses an intrinsic `auto-fit` grid); a stopped or failed answer showed a cut-off `[[c` marker; the unsent bubble's opacity failed contrast; the preview bar's links were under 24 px. Earlier: chips wrapping away from their word, repeated document titles in the Sources line, truncated fields in the drawer, the photo fallback's contrast (scale step 2), the slot chips' fading focus ring.
    - **Verify:** `pnpm verify` 21/21 (ui 243, was 160; platform 303, was 293); `pnpm check:bundle` 14/14 (Worker 23.18 / 9.01 KiB unchanged, initial JS 118.48 KiB, CSS 17.64 KiB, landing JS 142.51 KiB); `white-label:validate` real estate and agency, `fixtures:validate` valid; 7 negative probes failed as designed; the gate checker (319 page loads, 20 interaction checks) 0 failures, 0 external requests. See `PROGRESS.md` (1.8a row).

- [x] **1.8b Chat widget in both hosts (MSW)** (starts after the 1.8a push and green CI, in a fresh session)
  - **Includes:** the hero slot on `/` (prerendered shell, fixed height, uncontrolled composer, the chat logic loaded on intent, "Back to samples"; 1.7's hydration, CLS 0 and nested scope kept) and the workspace drawer and sheets (conversation kept across navigation and panel close; Ctrl+J / Alt+J); the UI-message-stream reader and conversation state machine (send, stop, retry, approve or deny, replay, offline, rate limit, Turnstile, turn limit); the MSW scripted agent (answers with citations, `search_catalog`, `check_availability`, `book_appointment` approval → confirmed / `slot_taken` / denied; all replies Replay; `?chat=<scenario>` for mid-stream errors and the slot being taken); D3's REST booking with Undo (D7); D4's build constant; U4's viewport meta and VisualViewport fallback (checked on `/` and `/app/*`); U6's `check:bundle` checks.
  - **Carried from the 1.8a gate (owner):** make focus rings appear instantly on the dock, the segmented switcher and the tabs (their `transition-colors` also fades `outline-color` over 140–220 ms); the phone sheet's initial focus goes to the composer, not the first header button; keep the checker's real mouse click on "Not now" and "Book" in a scrolled conversation (the container-query press-scroll only reproduced on full pages).
  - **Verify:** as 1.8a, plus `check:bundle` with the U6 checks, the 1.7 hydration and CLS checks repeated on `/`, an end-to-end keyboard-only booking in both hosts, and the owner's sign-off on a local gate.
  - **Done when:** the owner signs off the gate.
  - **Owner decisions at the gate (2026-12-09; ADR-0018 "Gate (1.8b)"):** signed off after testing the live hero, the workspace assistant and the contact sheet on `127.0.0.1:4520`. Confirmed: (1) the suggestion chips reuse the showcase scenario labels (no config field); (2) "Back to samples" starts a fresh conversation; (3) the hero's compact Replay badge, the drawer's Replay row with the explanation; (4) reserved places for the hero's Replay badge and "New conversation" and the drawer's Replay row (CLS 0); (5) only the phone sheet focuses the composer on open; (6) the scripted agent opens the assistant-initiated booking card when the visitor gives an email. Also approved: `fast-check` as a platform devDependency (already in the catalog).
  - **Result (2026-12-09): PASS.**
    - **Built:** `packages/ui/src/chat/` `ChatFrame` (light toolbar, a log that follows new content, the area under it; on the landing's first load), `ChatLog` / `ChatNotice` (with the chunk), the composer handle and draft reporting, the approval card's error line and self-reveal, the streaming caret keyed per delta with its room kept; instant rings on the dock, segmented switcher and tabs with a guard test; `apps/platform/src/client/chat/` `stream.ts` (the UI-message-stream reader), `conversation.ts` (the state machine), `live.ts`, `copy.ts`, `card-spec.ts`, `hero-live.tsx`, `workspace-chat.tsx`, `viewport.ts` (the iOS fallback); `landing/hero-assistant.tsx` (the hero slot) and the samples; the drawer and sheets in `shell/panels.tsx` and `workspace.tsx` (toast with Undo); the MSW scripted agent (`mocks/chat-agent.ts`, `catalog.ts`, `booking.ts`, `chat-stream.ts`, the `?chat=` scenarios); `__ORVIX_CHAT_COMPOSER__` (D4); the viewport meta (U4); the U6 and D4 checks in `check:bundle` from the prerender report; the brand registry's chat copy.
    - **Findings that changed code:** five layout-shift causes (the moving caret, the toolbar's badge and button, the hero's replay label line, the drawer's Replay row, the caret's vanishing room); the iOS fallback never engaging (callback ref); an approval card opening below the view after a pick; the scripted agent's weak grounding (headings quoted, common words outweighing the topic, short stems, uncovered questions answered); a server `data-notice` error not reaching the error state (Retry did nothing); announcements doubling a full stop.
    - **Verify:** `pnpm verify --force` 21/21 (ui 252, was 243; platform 353, was 303); `pnpm check:bundle` 17/17 (Worker 23.18 / 9.01 KiB unchanged, initial JS 118.59 KiB, CSS 17.68 KiB, landing JS 146.54 KiB; 10 lazy chat files and 0 Zod modules off the landing's first load; the hero's chat 55.17 KiB on intent, the drawer's 28.57 KiB; 0 composers on production `/`); `white-label:validate` real estate and agency, `fixtures:validate` valid; 10 negative probes failed as designed; the gate checker (part A 319 page loads + 20 interaction checks, part B 45 steps) 0 failures, 0 external requests. See `PROGRESS.md` (1.8b row).

- **1.9 Pipeline** (owner split into 1.9a and 1.9b, 2026-12-09; ADR-0019 D2)
  - **Includes:** Kanban (dnd-kit, keyboard accessible), table view, filters, lead drawer (qualification, transcript, citations, booking), and a live-update toast slot.
  - **Done when:** all states are in the preview gallery.
  - **Note (1.6 gate, owner):** at 1440 px the fifth stage column overflows the board, so add a subtle horizontal-scroll cue (an edge fade on the overflowing side, logical so RTL mirrors it) when the board scrolls.
  - **Owner decisions (2026-12-09; new ADR-0019, ADR-0014 "Revision 1.9", ADR-0011 "Client (1.9b)", ADR-0017 "Revision 1.9", design-system §11 "Pipeline"):** D1–D9 and U1–U4 approved as recommended, probes P1–P2 approved.
    - **D1** the stage labels come from config (real estate: New inquiry, Qualified, Showing booked, Deal agreed, **Closed lost**). **D2** this split, each part with its own gate, commit and push. **D3** the "Move to…" menu is the keyboard, screen-reader and single-tap path (WCAG 2.1.1 and 2.5.7); dragging is for mouse and tablet touch; no dnd-kit keyboard sensor. **D4** the Pipeline badge counts clients in the first stage. **D5** phones: stage tabs over snapping full-width columns, no dragging. **D6** one query per stage on the board, one for the table. **D7** optimistic moves; Undo for 10 s, paused on hover or focus; a failed move returns the card with Retry. **D8** `?live=demo` (dev and preview builds) adds one Demo incoming client. **D9** out of scope: creating or editing clients, lead versioning (last write wins), assignment, notes, bulk moves, custom stages.
    - **U1** a `Board` primitive in `packages/ui` on `@dnd-kit/core` 6.3.1 (13.9 KiB gzip measured; `@dnd-kit/react` 0.5.3 is pre-1.0 at 34.0 KiB; Pragmatic drag and drop 9.3 KiB is the fallback only if P1 finds a React 19.3 blocker). **U2** `LeadListQuery` gains `urgency`, `source` and `sort` (`LEAD_SORTS`). **U3** `virtual:orvix-brands` gains the qualification fields' labels. **U4** `check:bundle` fails if dnd-kit or the lead drawer reaches the first load or the landing page, and reports both chunks.
    - **Owner notes for 1.9a:** (1) the lead drawer and the assistant or Appearance panel are mutually exclusive: opening one closes the other, the assistant's conversation and draft are kept, and the board is never squeezed by two panels at 1440 px; (2) opening or closing `?lead=` (close button, Esc, Back) keeps `view`, `q`, `urgency`, `source`, `stage`, `sort` and the workspace's own params.
    - **Probes before building 1.9a:** **P1** `@dnd-kit/core` 6.3.1 under React 19.3.1 (`StrictMode`) in Vitest browser mode: a mouse drag, a touch long-press, auto-scroll in a horizontal scroller, RTL. **P2** MSW's `ws.link()` answers a page `WebSocket` in an `ORVIX_PREVIEW=1` build.
    - **Dependencies:** `@dnd-kit/core` 6.3.1 in `packages/ui` (2024-12-05; adds `@dnd-kit/accessibility` 3.1.1 and `@dnd-kit/utilities` 3.2.2; `tslib` 2.9.1 is already in the lockfile; MIT; no install scripts).

- [x] **1.9a Board, table and lead drawer (MSW)**
  - **Includes:** the board on MSW data (five per-stage infinite queries, counts, Load more), cards with the Move menu, mouse and tablet-touch dragging (overlay, drop targets labelled in text, auto-scroll, Esc cancels), optimistic moves with Undo and Retry, the scroll cue, the table view (sortable headers, stacked list on phones), filters in the URL, the lead drawer (`?lead=`, lazy, modal, mutually exclusive with the panels; header, summary, contact, qualification, showings, the read-only conversation with citations and the Replay label), phone stage tabs, `/__preview/pipeline/<state>` (about 17 states at `PREVIEW_NOW`), U2's query keys in contracts and the mocks, U3's registry field, U4's checks.
  - **Files:** `packages/contracts` (`leads.ts`, `values.ts` `LEAD_SORTS`, tests); `packages/ui/src/pipeline/` (`Board`, columns, card shell, drop target, overlay, scroll cue, move menu; the table) with browser tests; `apps/platform/src/client/pipeline/` (search params, query keys and the move mutation, pure cache helpers, display formatting, the board, table, filters and drawer views, the transcript mapping); `routes/app/pipeline.tsx`; `shell/workspace.tsx` (drawer and panel exclusivity); `mocks/routes.ts` (the new list params); `plugins/theme-data.ts` + `shell/brand-types.ts` (U3); `preview/pipeline/` (state registry and pages); `scripts/check-bundle-size.ts`.
  - **Tests:** contracts (the new keys round-trip, invalid values fail at their path); `packages/ui` browser tests (axe 0 serious or critical for the board, the open menu, a drag in progress and the table in 6 presets × 2 modes; a real pointer drag calls `onMove` once and Esc cancels; touch activation after the press; the menu moves by keyboard; the scroll cue's sides in LTR and RTL and none when everything fits; rings ≥ 3:1 and 24 / 44 px targets; reduced motion; no glow); platform node tests (search-param validation; the cache helpers with fast-check: a card appears exactly once and in its new stage's list, Undo restores the lists; sorts match `LEAD_SORTS`; the move flow against the real MSW handlers: optimistic, rollback on a forced error, Undo; card formatting; the transcript mapping; the registry's qualification shape; the state registry has a page and fixtures for every state).
  - **Negative probes** (reverted byte for byte): the Move menu removed (the keyboard-move test fails); the rollback removed (the failed-move test fails); the fade not mirrored in RTL (the RTL cue test fails); `transition-colors` on a card (the transition guard fails); a static dnd-kit import into the first load (`check:bundle` fails); `?lead=` closing that drops the filters (the URL-hygiene test fails); the drawer opening beside the assistant (the exclusivity test fails).
  - **Gate:** an `ORVIX_PREVIEW=1` build in `/tmp/orvix-previews/step-1-9a/` with the D6 image cache, on `127.0.0.1:4521` (`vite preview`). The scripted Playwright + axe checker first: every state × 390/1440 × light/dark, spot checks at 768/1920, RTL, reduced motion; 0 console errors, 0 external requests, axe 0 serious or critical (menu open, mid-drag, drawer, table), CLS 0 from loading to loaded, no horizontal page scroll, rings on every Tab stop, glow ≤ 1; a real mouse drag with Undo, Esc cancel, a touch long-press at 768, a keyboard-only move (focus kept, one announcement), the drawer (deep link, Back, focus return, the panels' exclusivity, the URL params kept), the scroll cue at each position in LTR and RTL. Then a contact sheet, the live `/app/pipeline` and the state pages for the owner; stopped afterwards.
  - **Verify:** `pnpm verify && pnpm check:bundle && pnpm white-label:validate real-estate && pnpm white-label:validate agency && pnpm fixtures:validate`, P1 and P2, the checker with 0 failures, and the owner's sign-off.
  - **Done when:** the owner signs off the gate.
  - **Owner decisions at the gate (2026-12-09; ADR-0019 "Gate (1.9a)", design-system §11 "Pipeline"):** signed off after a hands-on walkthrough of `127.0.0.1:4521` (drag and Undo, the edge fade, the Move menu, the drawer with a live citation popover, the `Ctrl+J` handoff, table sorting and filters, dark mode, the `/__review/` contact sheet). **Five deviations approved:** (1) the "Move to …" hint rides under the dragged card, not at the column's end; (2) phones get real stage tabs with a swipe gesture, not a scroll-snap row; (3) the edge fade follows the scroll position, not sentinels; (4) uniform two-line table rows (name, then email or a fallback; one truncated intent line, the full text on hover and in the drawer); (5) "Open details" in the card and row Move menus. **Three out-of-scope fixes approved:** the 1.5b monogram fix (`ﬀ` → `FF` kept to one grapheme, two regression cases), the 1.5b sheet test waiting for its end position, a 30 s timeout on the config logo test (1.5a precedent).
  - **Result (2026-12-09): PASS.**
    - **Built:** `packages/ui` `Board` (dnd-kit inside; columns or phone tabs; the overlay with its hint; the static mid-drag look; highlights and the settle), `BoardCard`, `MoveMenu`, `Table` parts, `TranscriptLog`, `prefersReducedMotion` / `springEasing`, the board styles; `packages/contracts` `LEAD_SORTS` and `LeadListQuery` `urgency` / `source` / `sort`; `apps/platform` `src/client/pipeline/` (URL params, the shared sort, the pure optimistic cache, the API/clock context, `moveLeadOptions` + `useMoveLead`, formatting, the transcript mapping, the qualification spec, the screen, board, table, filters, card, drawer and states), `api/send.ts`, the route with the drawer and panel rules, `closePanels()` and `WorkspaceHeader`, the mocks' new list params, the registry's `qualification`, `/__preview/pipeline/<state>` (19 states), the U4 check in `check:bundle` and the prerender's chunk report.
    - **Findings that changed code:** `retainSearchParams` re-adds a deleted `panel` (URL patches keep removed keys as `undefined`); the drop hint at a column's end moved as the column grew (now under the lifted card); an auto-layout table shifted its header when data arrived (a placeholder block instead); a high-priority toast is an `aria-hidden` but focusable alert dialog (polite now); ICU builds disagreed on currency fractions ("$1.00M"); a `<div>` placeholder inside the drawer's description `<p>`; the search icon under the placeholder (Tailwind 4 utility order); the phone Move-menu sample pointed at a hidden tab.
    - **Verify:** `pnpm verify --force` 21/21 (ui 283, was 252; platform 374, was 353; contracts 757, was 753); `check:bundle` 18/18 (initial JS 119.38 KiB, landing JS 147.91 KiB, CSS 18.84 KiB, the pipeline page +60.38 KiB and the drawer +6.49 KiB lazy, Worker unchanged); `white-label:validate` real estate and agency, `fixtures:validate` valid; P1 and P2 passed; 7 negative probes caught; the gate checker 121 state loads + 12 live loads and 28 checks, 0 failures, 0 external requests. See `PROGRESS.md` (1.9a row).

- [x] **1.9b The live pipeline (MSW)** (starts after the 1.9a push and green CI, in a fresh session)
  - **Includes:** the realtime client (one socket per workspace, 30 s ping, full-jitter backoff 1–30 s, a full refetch on reconnect, per-event invalidation, unknown types refetch everything; `__ORVIX_REALTIME__` on in dev and preview builds, off in production until 2.13); the "Live" / "Reconnecting…" capsule; live card moves (FLIP on `--spring-soft`, a fading tint, new cards rising in; the Ctrl+J assistant's bookings move the client's card while the drawer stays open); the toast slot (new clients and bookings made elsewhere only, with "View"; the tab's own changes never toast twice); `?live=demo`; the Pipeline badge (D4); client search in the command menu (ADR-0017 "Revision 1.9"); 1.9b's preview states.
  - **Verify:** as 1.9a, plus the reconnect path, an assistant booking moving a card, `?live=demo`, the badge after a move and after an incoming client, Ctrl+K from `/app/calendar` opening a client's drawer, and the owner's sign-off on `127.0.0.1:4522`.
  - **Done when:** the owner signs off the gate.
  - **Owner decisions at the gate (2026-12-10; ADR-0019 "Implementation (1.9b)" and "Gate (1.9b)", ADR-0011, ADR-0017 "Revision 1.9" §6, design-system §11):** signed off after a pre-commit self-audit of every live flow at 390/768/1440/1920, light and dark, RTL and reduced motion. **Choices confirmed:** (1) the Live / Reconnecting… capsule on the Pipeline page only; (2) `?live=reconnect` beside `?live=demo` (dev and preview only); (3) remote toasts "New client: …" / "Showing booked for …" with the Demo chip and View for 10 s; (4) a client counts as new when created within 30 s of their latest change; (5) the search placeholder "Search pages, actions and clients". **Out-of-scope fix approved:** the 1.9a "just moved" tint never showed (a components-layer rule under the card's utilities); fixed with a computed-colour test. **Four refinements from the audit approved:** (1) toasts at the bottom centre of the free area (above an assistant sheet's composer, over the main column beside a side panel, above the phone dock); (2) the tint as a separate layer over the card's surface (AA in all 6 presets); (3) a new card waits 220 ms for its neighbours, then rises in on top; (4) the drawer focuses its title on mount and through its loading-to-loaded swap. **Carried to 2.11 and later:** client-search results later than 0.5 s after typing would shift the menu (measure with real latency in 2.11); the chat's streaming shift in the RTL preview (1.8b); reduced-motion arrivals move their neighbours without a glide.
  - **Result (2026-12-10): PASS.**
    - **Built:** `apps/platform/src/client/realtime/` (`RealtimeSocket`, `parseFrame` / `invalidationFor`, `LocalWrites`, `RealtimeProcessor` with `planToasts`, the copy, the context, `RealtimeClient`, `LiveStatus`); `__ORVIX_REALTIME__`; the workspace's `openClient` and lead opener, the rail badge, the header status slot, Ctrl+K client search (`shell/client-search.tsx`), `useToastArea`; the assistant's bookings as pending writes; `?live=demo` and `?live=reconnect`; 7 new state pages (26); `packages/ui` `Board` `live` / `animateMoves`, `RailItem` string counts with `countLabel`, `CommandMenu` record groups, `Toaster` `style`; the tint layer; the `check:bundle` realtime check.
    - **Findings that changed code:** the 1.9a tint never showed; remote changes made neighbours jump (now they glide: CLS 0, a transform-compensated shift isn't counted); focus after Ctrl+K from another page (the announcer and the drawer); slow reconnects after a 4 s outage (mock outage 3 s); from the audit: toasts over the dock and the assistant's composer, whole-pixel FLIP offsets, a sliding neighbour over the arriving card, the dark tint, the drawer losing title focus on its loading swap.
    - **Verify:** `pnpm verify --force` 21/21 (ui 297, was 283; platform 398, was 374); `check:bundle` 19/19 (new: no realtime socket in production; initial JS 119.38 KiB unchanged, landing JS 148.18 KiB, CSS 19.02 KiB, the workspace chunk 26.57 KiB, the pipeline page +56.89 KiB and the drawer +6.90 KiB lazy, Worker unchanged); `white-label:validate` real estate and agency, `fixtures:validate` valid; 17 negative probes caught; the gate checker: 172 state loads, 1.9a's 28 live checks re-run, 35 new live checks, the self-audit (84 screenshots), 0 failures, 0 external requests. See `PROGRESS.md` (1.9b row).

- **1.10 Catalog and Knowledge admin** (owner split, 2026-12-22; ADR-0020 D1): catalog grid and table with exact filters (price, beds, area); item editor; documents list and editor; chunk preview with heading paths; "inherited from demo" badges. Done when all states are in the gallery. Plan approved 2026-12-22 (D1–D12, U1–U6, U8, U9, P1–P2 and the Advisor's notes 1–14; **U7 "Edited" / "Restore demo version" declined**: demo-only, two endpoints, and C2.1's `tenant_overrides` holds no link from a copy to its original; 2.10's "Reset demo" covers it).
- [x] **1.10a Catalog** (gate `127.0.0.1:4523`)
  - **Includes:** the catalog page (grid, table, filters from the field spec with the "N+" rule, price only within For sale / For rent, sort in both views, chips, a `role="status"` count, everything in the URL, the phone filters sheet); the listing editor at `?item=<id>` / `?item=new` (copy-on-write notice and "Save as my copy", read-only photos and location, "New property" without photo or address, the unsaved-changes guard on every exit, the "changed elsewhere" notice with `LocalWrites`); the delayed delete with Undo and the pending-deletes registry; `packages/ui` hold-to-confirm (U5) and the stepper (U8); property search in the command menu; the lazy `virtual:orvix-catalog` spec (U1); `catalog.priceIntervals` in config (U2, ADR-0013 "Revision 1.10"); hand-written client checks with a two-way fast-check test against the contracts (U3); the catalog mock fixes (U4, ADR-0015 "Revision 1.10"); `check:bundle` catalog checks (U9); `/__preview/catalog/<state>`.
  - **Probes first:** P1 hold-to-confirm in Chromium; P2 `useBlocker` on search-param navigations.
  - **Verify:** `pnpm verify --force`, `pnpm check:bundle`, `pnpm white-label:validate real-estate`, `pnpm white-label:validate agency`, `pnpm fixtures:validate`, the route tree unchanged, the negative probes restored byte for byte, the Playwright + axe checker (every state at 390 and 1440, spot checks at 768 and 1920, light and dark, RTL, reduced motion), the mandatory self-audit, and the owner's sign-off on `127.0.0.1:4523`.
  - **Done when:** the owner signs off the gate. If 1.10a proves too big for one clean gate, pause and pitch a further split.
  - **Owner decisions at the gate (2026-12-22, three rounds; ADR-0020 "The 1.10a gate", ADR-0014 and ADR-0013 "Revision 1.10", design-system §11):** signed off after a hands-on review. **Round 1:** no "Listed" column (the contract stays); three changes outside 1.10a approved (a 30 s timeout on the 1.9a state-registry test, the prerender no longer masking a build error, the pipeline route's search updater typed, types only); attribute text holds to the wire rule in the contract and config (ADR-0014 "Revision 1.10"); one fact formatter with each count's noun from config ("1 bedroom", "3 bedrooms"; `countNoun`); four departures written into the docs (no particles after a delete, "Show" as the interval label, the stepper only for whole numbers spanning ≤ 20, the delete sent once its toast has gone). **Round 2 (the Advisor's review):** an abandoned hold resets and never deletes; a delete answered `NOT_FOUND` counts as done; state pages matched to the live layout (the preview stylesheet a superset); the editor's interval and feature choices 44 px on touch; a label-first number groups digits only from five ("Year built 1962"). **Round 3:** the breadcrumb's workspace link gets the `hit-area` utility (44 px on touch, nothing moves); the reduced-motion shift when a failed delete comes back stays by design (CLS 0.2576; keeping the row's place would shift on every successful delete instead). **Carried:** to 2.11, late filter results and the `keepalive` delete on the real API; to 2.9 or wherever roles become real, the wording for a delete answered `FORBIDDEN`; to 1.14, the stricter tap-area check.
  - **Result (2026-12-22): PASS.**
    - **Built:** `apps/platform/src/client/catalog/` (spec, URL search parser and request, hand-written checks, drafts, formatting, queries, FLIP, grid and table, listing card, filters with the "N+" rule and the status row, the screen, the listing editor, states); `shell/delayed-delete.ts`, `shell/unsaved.ts`, `shell/property-search.tsx`; the workspace's leave guard and property opener; `virtual:orvix-catalog`; 30 state pages at `/__preview/catalog/<state>`; `packages/ui` `HoldToConfirm`, `Stepper`, `ListingCover`, `PhotoCredit`; config `catalog.priceIntervals` and `countNoun`; the mocks' attribute checks; the `check:bundle` catalog check.
    - **Findings that changed code:** layout shifts (the phone sheet's height, a wrapping title, a failed delete's row, the toast stack, a range error; all now 0 with motion); focus after a delete; the guard blocking the follow after a save; the editor scrolling as a whole (an `sr-only` label's containing block); long toast titles; "1 bedrooms" in the chat; attribute text looser than the wire rule; state pages laid out unlike the live page; an abandoned hold staying armed; a `NOT_FOUND` delete read as a failure; small touch targets in the editor and the breadcrumb.
    - **Verify:** `pnpm verify --force` 21/21 (ui 322, was 297, incl. 261 Chromium, was 236; platform 454, was 398; config 276, was 266; contracts 757, core 52, real estate 20, agency 3); `check:bundle` 20/20 (new: catalog off the first load; initial JS 120.65 KiB, landing JS 149.58 KiB, CSS 19.59 KiB, the workspace chunk 26.82 KiB, the catalog page +38.88 KiB and the listing editor +11.85 KiB lazy, the pipeline page 59.17 KiB, Worker unchanged); `white-label:validate` real estate and agency, `fixtures:validate` valid; route tree unchanged; 26 negative probes caught; the gate checker: 170 state loads (30 catalog states and the chat's property cards), 116 live checks twice, the breadcrumb on 6 workspace pages, 0 failures, 0 external requests. See `PROGRESS.md` (1.10a row).
- [x] **1.10b Knowledge** (gate `127.0.0.1:4524`; starts after the 1.10a push and green CI, in a fresh session)
  - **Includes:** the documents list ("Demo document" / "Edited demo document" / "Your document", statuses without fake progress); the document editor at `?doc=<id>` / `?doc=new` with Chunks and Edit tabs, the byte counter, the byte-for-byte title-line round trip (line endings kept), no request on a no-change save, "Couldn't index" without a re-index endpoint, and "Remove hidden characters"; the upload capsule (U6) and its limits, including a create that first settles a pending upload delete; hold-to-confirm and the delayed delete reused; the document mock fixes (U4: inherited delete hides, flipping the committed `FORBIDDEN` test on purpose; the forgiving preview chunker, so no text goes missing); the shared text rules moved out of `catalog/validate.ts` (no change in behaviour); the preview-only `?docs=indexing` scenario; `check:bundle`'s knowledge check (the 21st); `/__preview/knowledge/<state>`.
  - **Decided before use (owner, 2026-12-25; decision 41; ADR-0020 "1.10b additions" A1–A14, ADR-0015 "Revision 1.10", design-system §11):** the title line only when it reads `# <title>`, never added; original line endings and no byte-order mark; hand-written checks mirroring the contracts both ways, with "Remove hidden characters" (the owner's improvement); titles from a valid first heading, else the file name; the counter on exactly what Save sends, "20 KB or less", rounded so "20 KB" never means more; no `accept` attribute and a drop guard on the knowledge page only; "N of 3 documents added" and `aria-disabled` at the limit; a create needing a slot settles pending upload deletes first and isn't sent if one fails; "Edited demo document"; indexing without a false "changed" notice and without counts before the chunks are ready.
  - **Verify:** as 1.10a, on `127.0.0.1:4524`.
  - **Done when:** the owner signs off the gate.
  - **Owner decisions at the gate (2026-12-26; decision 42; ADR-0020 "The 1.10b gate", ADR-0015 "Revision 1.10", design-system §11):** signed off after a hands-on review. **Approved additions:** the fixed message line under the capsule with the hint "Markdown or text, 20 KB or less."; `?docs=elsewhere` (mocks only); the toast-area rule (toasts treat an open editor sheet as covered space), including a `data-closing` attribute in 1.10a's `catalog/editor.tsx`; 42 states (the 38 plus `list-empty`, `doc-hidden-characters`, `doc-hidden-removed`, `doc-copy-new-id`); the tested helpers `sentBytes` and `changedSince`; the upload's hidden-character message without a line number. Q2 is A9 (decision 41), not an addition. **Accepted as measured:** the bundle, three by-design CLS values under reduced motion or within a delete's glide, two load flakes in 1.10a's catalog checker, and the focus-guard timing in the sheets (Base UI's rAF redirect). **Carried:** to 1.11, the `startMocks` comment; to 1.14, paced Tab checks (≥ 150 ms, a guard span counted as in transit) and a 50 ms A/B against `51e1ee0`.
  - **Result (2026-12-26): PASS.**
    - **Built:** `apps/platform/src/client/knowledge/` (the `?doc=` parser, the API and queries with `settleForCreate`, the title-line split and join with line endings kept, the counter, titles and labels, hand-written checks, upload reading, the list, the screen with the capsule, the message line and the drop guard, the document editor with Chunks and Edit tabs and "Remove hidden characters"); `shell/text-rules.ts` (moved out of `catalog/validate.ts`, re-exported, no change in behaviour); `shell/toast-area.ts` (moved out of `shell/hooks.ts`); `shell/delayed-delete.ts` `sendNow`; the forgiving preview chunker (`mocks/chunker.ts`); the inherited-delete flip, `?docs=indexing` and `?docs=elsewhere` in the mocks; 42 state pages at `/__preview/knowledge/<state>`; `packages/ui` `UploadCapsule`; the 21st `check:bundle` check.
    - **Findings that changed code:** the save toast covering the editor's Save; the delete toast jumping 204 px as the sheet closed; two RTL-only layout shifts (the counter, the hint line); phone rows starting a wrapped line with "·"; focus after "Remove hidden characters" falling back to the sheet; the error summary's links too small to tap at 390; the landing growing past the 0.5 KiB bar (the toast area moved out of `shell/hooks.ts`); probe 15 (removal also taking tabs) slipping past the tests.
    - **Verify:** `pnpm verify --force` 21/21 (ui 329, was 322, incl. 268 Chromium, was 261; platform 498, was 454; contracts 757, config 276, core 52, real estate 20, agency 3); `check:bundle` 21/21 (new: knowledge off the first load; initial JS 120.90 KiB, landing JS 149.36 KiB, CSS 20.10 KiB, the workspace chunk 27.67 KiB, the knowledge page +12.07 KiB and the document editor +17.26 KiB lazy, the catalog page 40.29 KiB, the listing editor 12.59 KiB, the pipeline page 60.92 KiB, Worker unchanged); `white-label:validate` real estate and agency, `fixtures:validate` valid; route tree unchanged; 29 negative probes caught; the gate checker: 208 state loads (42 states), 295 live checks, the self-audit (66 screenshots), 0 failures, 0 external requests; after a reboot, the gate re-served and smoke-checked on 2026-12-26. See `PROGRESS.md` (1.10b row).

- **1.11 Calendar admin** (owner split, 2026-12-26; ADR-0021 D1): week view (desktop) and agenda list (mobile), weekly-hours rules editor, exceptions, booking detail. Done when all states are in the gallery. Plan approved 2026-12-26 (decision 43: D1–D10, the gaps (c), (e), (g)–(k), U1–U5 and U7, notes 1–6; U6 was never an upgrade, see ADR-0021 §27). **1.11c** was added by the owner at 1.11b's gate (2026-12-28, decision 46).
- [x] **1.11a The calendar** (gate `127.0.0.1:4525`)
  - **Includes:** `/app/calendar` with the week view (office time, the locale's first day and hour cycle, hours cropped to the opening range (U2), 72 px per hour or 132 px on coarse pointers, the agent Select with "All agents" packing and "+N", closed hours, lunch, time off, extra hours and holidays drawn distinctly, exceptions under day headings as plain text, the clock-change note, the current-time line, week navigation, a stable height while a week loads) and the agenda at every width (U1); the booking sheet at `?booking=<id>` (the viewer's own time on a second line, View client / View property, past and cancelled read only); cancel by hold-to-confirm and a delayed send with Undo through `DelayedDeletes` (D5; `STALE_VERSION` with "Open showing"); reschedule with a 7-day strip, one day of slots and a confirm step (D6, U3); cancelled showings hidden (D10); live arrivals, moves and cancels (1.9b's rules), `?live=calendar` (U5) and the booking opener (U7); the toast attributes (U4); holidays in `CalendarResponse` (D3) and `excludeBookingId` (U3) with the mock fixes (c), (g), (h) (ADR-0014 and ADR-0015 "Revision 1.11"); booking events refreshing `["calendar"]`; the lazy `virtual:orvix-calendar`; the new `core/time.ts` helpers; the 22nd `check:bundle` check; the `startMocks` comment carried from 1.10b; `/__preview/calendar/<state>` (about 39).
  - **Verify:** `pnpm verify --force`, `pnpm check:bundle` (22/22), `pnpm white-label:validate real-estate`, `pnpm white-label:validate agency`, `pnpm fixtures:validate`, the route tree unchanged, the negative probes restored byte for byte, the Playwright + axe checker (every state at 390 and 1440, spot checks at 768 and 1920, light and dark, RTL, reduced motion, the stricter 44 px tap check at 390 and at 768 with touch, a state page beside the live page at 1440, the live page in three viewer zones, CLS on a week change with 400 ms of added latency), the mandatory self-audit, a full re-run after the last code edit, and the owner's sign-off on `127.0.0.1:4525`. Gate evidence (scripts, logs, README, sha256 manifest, `serve.sh`) in `~/orvix-archive/gates/step-1-11/1.11a/`, outside the repo.
  - **Done when:** the owner signs off the gate. If 1.11a proves too big for one clean gate, pause and pitch a further split.
  - **Owner decisions at the gate (2026-12-26 to 27, two rounds; decision 44; ADR-0021 "The 1.11a gate", ADR-0015 "Revision 1.11", design-system §11):** signed off after a hands-on review.
    - **Round 1:** seven additions approved: `?latency=<ms>` in the mocks; `?live=calendar` booking the soonest free showing; Part A reporting scripted states' CLS without failing them, which holds because Part B measures the same flows with real clicks; two 1.9b realtime tests extended to D4 and §14; `DelayedDeletes`' failure hook; showings gliding on any move; `catalog/flip.ts` staying in `catalog/` until 1.14. A fix round was asked for: the header's spacing, layout shifts in the sheet's flows measured with real clicks and added latency, and the span property test.
    - **Round 2:** an answer replaces the confirm step and focus moves to its notice (D6); the agent Select at the end of the week bar, labelled inline (D9); Back before Move showing; the screen owns its 20 px gap; blocks and rows keyed by their times; the nested FLIP in `catalog/flip.ts`; the span test checking every minute (300 runs, 30 s timeout); the agents' monograms in the Select's list; state pages applying their answer before the first paint; the on-screen position check, taps at 390 and the notice's focus guard.
    - **Accepted as measured:** the bundle; a failed cancel's return in the agenda at 390 under reduced motion (CLS 0.0375, by design); Part A's CLS reports on the four scripted states.
    - **Carried:** to 1.11b, a reworded expired sentence and per-page bundle estimates as `check:bundle` reports them; to 2.9, the wording for a move answered `FORBIDDEN`; to 1.14, `flip.ts` into `shell/` with a nested-case test and a guard, the on-screen position check, `?latency=` and the sheet-flow runs in the committed matrix, the hold-to-confirm test waiting for a state, and the RTL order of times in the slot chips.
  - **Result (2026-12-27): PASS.**
    - **Built:**
      - `apps/platform/src/client/calendar/`: the search parser, the API calls and queries, the week model with lanes, the cropped hours and clock changes, formatting from `Intl`, the week view, the agenda, the booking sheet with cancel and reschedule, and the screen.
      - The `/app/calendar` route, the booking opener (U7) and the toast attributes (U4) in `shell/`.
      - Booking events refreshing `["calendar"]` and marking showings live.
      - `DelayedDeletes`' failure hook, and the nested keys in `catalog/flip.ts`.
      - Contracts: `CalendarResponse.holidays` and `AvailabilityQuery.excludeBookingId`.
      - `core/time.ts`: a day's bounds, wall-clock minutes, clock changes and a week's first day, with fast-check tests.
      - The mock fixes (c), (g), (h) and U3, with `?live=calendar` and `?latency=`.
      - `virtual:orvix-calendar`; 42 state pages at `/__preview/calendar/<state>`; the 22nd `check:bundle` check; the `startMocks` comment carried from 1.10b.
    - **Findings that changed code:**
      - Round 1: label-in-name on blocks, rows, "+N" and the day strip; the picker offering the showing's own time; 43 px lanes on touch; the live move's layout shift; English names cut in RTL; the phone heading, link sizes and hours-summary wrapping.
      - Round 2: the header's spacing (the screen's own gap, the Select in the week bar); notices pushing the confirm step down; a moved block's text sliding; agenda day cards jumping when a showing came back; Back moving under the spinner; focus falling back to the bare sheet after an answer; the span test's cost; the Select's list without monograms.
    - **Verify:**
      - `pnpm verify --force` 21/21 with 0 cached: platform 528, was 498; core 56, was 52; contracts 761, was 757; ui 329, config 276, real estate 20 and agency 3, unchanged.
      - `check:bundle` 22/22, new: the calendar off the first load. Initial JS 121.20 KiB, landing JS 149.72 KiB, CSS 20.79 KiB, the workspace chunk 27.74 KiB, the calendar page +36.93 KiB and the booking sheet +8.00 KiB lazy; Worker unchanged.
      - `white-label:validate` (real estate and agency) and `fixtures:validate` valid; route tree unchanged.
      - 40 negative probes caught: 39 in the full run, and probe 32 by the on-screen check.
      - The gate checker: part A 208 state loads (42 states), part B 24/24 including 60 sheet-flow runs at CLS 0, and the self-audit (121 screenshots). 0 failures.
      - See `PROGRESS.md` (1.11a row).
- [x] **1.11b Hours and exceptions** (gate `127.0.0.1:4526`)
  - **Includes:**
    - The hours editor at `?hours=<agentKey>`: an Open switch per day, up to 4 ranges, "Copy to other days…" (a popover with checkboxes), sorted on Save, messages from `dayHoursProblems`, "Save as my copy" with the inherited notice, the "From demo" chip, the unsaved-changes guard, "changed since you opened them" from a real comparison.
    - The exception sheet: a form at `?exception=new` (Time off / Extra hours, GOV.UK date fields in the locale's order, the time picker, All day, the 80-character note, the warning over booked showings, D7) and a read-only view with Delete at `?exception=<id>` (hold-to-confirm, the delayed delete with Undo).
    - **Edit hours**, **Add time off** and **Add extra hours** on the zone line, in both views and under "All agents" too.
    - One exception button per day in the week view (note 1) and exception rows as buttons in the agenda; the day headers' reserved height, with nothing clipped.
    - The held layout (the hour range and the agent's hours line).
    - `TimePicker` in `packages/ui` on Base UI's `Combobox`, with the vertical's `slotStepMin`.
    - `availability.changed` (D4); the mock's `exceptions.delete` calling `touch()`; `?live=availability` (five steps).
    - The reworded expired sentence in the reschedule flow.
    - Hand-written checks mirroring the contracts exactly in a two-way fast-check test, with the stricter UI rules tested on their own (note 3).
    - `/__preview/calendar/<state>` (about 34 more, 42 → 76).
  - **Decided before use (owner, 2026-12-27; decision 45; ADR-0021 "1.11b additions" B1–B12, ADR-0015 "Revision 1.11", design-system §11):** a saved exception is read only; the editors open from the zone line; one button per day with short labels, in a header sized for the worst case at the measured day width; the hours notice compares, never trusts the event; the warning covers now to the horizon and links only after Save; the held layout and its five moments; a stored time off the step grid is kept.
  - **Verify:** as 1.11a, on `127.0.0.1:4526`, with the gate evidence in `~/orvix-archive/gates/step-1-11/1.11b/`, plus the extra checks in ADR-0021 B12 (clipping in every day header on the live page and the state pages, equal column widths for the header comparison, the assistant and the rail opening and closing, D7's warning at 390 px).
  - **Done when:** the owner signs off the gate.
  - **Owner decisions at the gate (2026-12-28; decision 46; ADR-0021 "The 1.11b gate", ADR-0016 item 7, design-system §11):** signed off after a hands-on review.
    - **Kept:** "End time must be in the future"; the hour gutter narrowing between 700 and 600 px; a day's changes listed earliest first.
    - **Accepted:** Base UI hides the page from screen readers while a time list is open. The axe exception stays limited to that, and is checked again when Base UI is updated.
    - **Asked for at the sign-off:** a delete with Undo, a failed delete coming back and filter changes on Properties and Knowledge, because the glide they share changed after they were signed off. Nothing jumps.
    - **Moved to 1.11c:** showings in narrow columns, malformed links and the Properties table.
  - **Result (2026-12-28): PASS.**
    - **Built:**
      - In `apps/platform/src/client/calendar/`: the hours editor, the exception sheet, the time field, the day header and its buttons, the held layout, and the checks that mirror the contracts.
      - `TimePicker` and its matching rules in `packages/ui`; `core/digits.ts`, for times typed in any script's digits.
      - `availability.changed` in the contracts, the realtime client and the mocks; `?live=availability`.
      - `check:bundle`'s calendar check now looks at where code lives; the state pages went from 42 to 76.
    - **Changed in code approved earlier:** `catalog/flip.ts` (a change that lands during a glide continues from where things are on screen), the agenda's rows, the booking sheet's expired sentence, and how the calendar's route reads its search params.
    - **Findings that changed code:** the headers collapsing after a week change (caught by 1.11a's checks), lists jumping when a second change landed mid-glide, a URL naming two sheets, a malformed `week` leaving the page blank, the agenda's order and dots, the hour labels at the card's edge, and a failed save's message staying after copying a day.
    - **Verify:**
      - `pnpm verify --force` 21/21 with 0 cached: platform 562, was 528; ui 348, was 329 (280 in Chromium, was 268); contracts 762, was 761; core 59, was 56; config 276, real estate 20 and agency 3, unchanged.
      - `check:bundle` 22/22: initial JS 121.28 KiB, landing JS 149.84 KiB, CSS 21.39 KiB; the calendar page +42.45 KiB, the booking sheet +8.01, the hours editor +24.98 and the exception sheet +30.51 lazy; Worker unchanged.
      - `white-label:validate` (real estate and agency) and `fixtures:validate` valid; route tree unchanged.
      - 56 negative probes caught.
      - The gate checker: 394 views of 76 states, the live checks and 1.11a's own, and 258 audit screenshots. 0 failures.
      - See `PROGRESS.md` (1.11b row).

- [x] **1.11c Calendar fixes** (done 2026-12-28; gate `127.0.0.1:4527` signed off, decision 48; plan approved with changes, decision 47; ADR-0021 "1.11c additions" C1–C10)
  - **Why (owner, 2026-12-28, 1.11b's gate; decision 46):** faults found at 1.11b's gate and left out of its commit. The first two came with 1.11a; the others with 1.9a, 1.10a and 1.10b.
  - **Includes:**
    - **Showings in narrow columns (the main item):** the time and the client readable in every layout of the table below, and the name less cut at 1440 px (today "Nadia…", "Ja…"). Dropping AM/PM alone isn't enough: in the narrow columns the client's name is missing altogether. Keep the agent's initials under "All agents": they show whose showing it is. **Exception (owner, 2026-12-28):** they may go in lanes under 67 px, and at 768 px with the rail open.
      - An idea to measure first: the time on the first line (no AM/PM where it's narrow), the client on the second, then the property. A 30-minute showing is 36 px tall on fine pointers, so two 15 px lines fit. A 20-minute one is 24 px and holds one line.
    - **Right-to-left:** the week view shows "AM 10:00" and "AM 9". The agenda already wraps its times in `<bdi>`.
    - **Malformed links:** the calendar's one-line fix (`routes/app/calendar.tsx`: parse the router's params again) on Knowledge, Properties and Pipeline. Avoid the router's `search.strict` option: it also removes params that no route declares, such as `?live=` and campaign tags, from the address on load (checked in `@tanstack/router-core` 1.172.0, `router.ts`).
    - **The Properties table:** its rows glide for a delete, its Undo and a failed delete that comes back. A filter, a search or a sort shows its results at once (owner, 2026-12-28; this read "its rows glide like the grid's cards").
    - **The 76-state test** (owner, 2026-12-28): "has 76 states with unique kebab-case IDs, each loading its week through the mock routes" in `calendar/calendar.test.ts` took 15.7 s and 20.4 s of its 30 s limit in two local runs, up from 9.0 s with 42 states (on CI 2.7 s). Split it or make it cheaper before it fails on a busy laptop. Raise the limit only if neither works.
    - A negative probe for each fix.
  - **Where it starts** (measured on 1.11b's build, 2026-12-28; the scripts are in the 1.11b evidence folder, `scripts/studies/`: `client-names`, `block-room`, `rtl-times`). "All agents" shows 6 showings in that week, one agent 2:

    | Layout | Inside a day column | Room for a showing's text | Names, all agents | Names, one agent |
    |---|---|---|---|---|
    | 768, rail open | 55.6 px | 38 px | all missing | all missing |
    | 1280, assistant open | 69.8 px | 52 px | all missing | all missing |
    | 1680, both panels | 76.1 px | 58 px | all missing | all missing |
    | 768 | 82.8 px | 65 px | all missing | all missing |
    | 1024, rail open | 88.2 px | 70 px | all missing | all missing |
    | 1440, assistant open | 90.7 px | 73 px | all missing | all missing |
    | 1024 | 115.8 px | 98 px | 5 missing, 1 cut | 2 cut |
    | 1280 | 124.4 px | 106 px | 2 missing, 4 cut | 2 cut |
    | 1440 | 147.3 px | 129 px | 6 cut | 2 cut |

    - Widths: the initials with their gap 20 px, "10:00 AM" 58, "10:00" 35, the first names 29 to 43.
    - All 10 hour labels and every showing in the week view read backwards in right-to-left. The agenda, the sheets, the time fields and the time list are right.
  - **Settled by its plan (owner, 2026-12-28; decision 47, ADR-0021 C1–C10):**
    - The time and the client get a line each. AM/PM goes first, then the video icon, then the initials: with 3 px of padding a side they need 55 px of text room, so they stay at 1280 with the assistant open and go only at 768 with the rail open.
    - A lane is at least 48 px wide with a mouse too.
    - A 20-minute showing grows from 24 to 36 px, two lines, where the time below is free, and so do the "3 showings" and "+2" buttons. With no room to grow it has one line, which keeps the client when both don't fit.
    - The page check fails any line cut by more than 1 px, a missing name included, and also runs from 768 to 1920 px in small steps, with and without the assistant.
    - To try and report: a chevron after a bare "3", or "10:00 +2"; Chrome's "Large" font size at 1440 and 768; filter results that land more than 0.5 s after the last key.
    - Size limits (stop and ask above them): the calendar page 43.7 KiB, the Properties page 41.9, CSS 22.1, first-load JS 121.5, the landing's JS 150.1.
  - **Decided while building** (details and the measured table: ADR-0021 C1–C10 and "The 1.11c gate"):
    - On one line the time gives way first, then the initials; the client stays.
    - Where "3 showings" doesn't fit, the button says "3" with a chevron.
    - AM and PM keep the same room, so the whole week shows them or none of it does (one 0.14 px exception with real letter widths: ADR-0021 C10).
    - While a panel moves, every text in a block is laid out at the settled width, and that width counts the panel's margin too.
    - The Properties table glides only while the list still answers the same question; the answer to a new one is there at once.
    - The 80 state pages share one frozen seed: the state test takes 5.6 to 6.8 s on a busy laptop (it was 15.7 and 20.4 s).
  - **Verify:** as 1.11b, on `127.0.0.1:4527`, all of it, with mouse runs under a visible scrollbar; plus the page check above, the new state pages (76 → 80), a negative probe for each fix and each of the owner's changes, delete, Undo and a failed delete on the Properties table, and the pipeline's table unchanged. Gate evidence in `~/orvix-archive/gates/step-1-11/1.11c/`.
  - **Result (2026-12-28):** `pnpm verify --force` 21/21 (platform 576, ui 354), `check:bundle` 22/22 with every size under its limit, 48 negative probes caught, and this step's and all of 1.11b's gate clean on the final build (ADR-0021 "Verification").
  - **Owner decisions at the gate (2026-12-28; decision 48):**
    - Results that land late on the Properties table: not now, measured again in 2.11. A new property's neighbours: left as they are.
    - Larger text on every page: 1.14.
    - The app's Text size S and L, checked at the sign-off: at L the time's last digit loses up to 1.4 px in the narrowest lanes on a dense screen, recorded with the known limits (ADR-0021).
  - **Done when:** the owner signs off the gate.

- [x] **1.12 Insights** (done 2026-12-29; gate `127.0.0.1:4528` signed off, decision 51; plan approved with changes, decision 50; ADR-0022)
  - **Includes:** p50/p95 latency, TTFT, tokens per conversation, provider mix, tool success, eval pass-rate trend; empty and loading states. Under plain words: conversations, bookings, typical reply, slowest 1 in 20, first words, tests passed, actions that worked; the technical names come last.
  - **Windows:** 7 and 30 days. No "Today" window for now.
  - **Files:** `packages/contracts/src/{insights,values}.ts` (ADR-0014 "Revision 1.12"), `packages/core` (percentiles, the chart colours), `apps/platform/src/client/insights/`, `mocks/insights*.ts` (one generated sample; ADR-0015 "Revision 1.12"), `preview/insights/`.
  - **Probes before the build:** a mouse press and a tap on a chart that's partly out of view; what moves when the assistant opens at 1280 and 1440 px. If one fails, pause and pitch.
  - **States:** both windows; empty; a quiet window; too few replies; a chart with no point to draw; no earlier period, or one counted only in part; each request late, failed or empty; no live test runs; the panel open; right-to-left; high contrast.
  - **Clean-up:** the last placeholder page (`WorkspacePage`, both previews in `shell/page.tsx`, the "Layout preview" chip).
  - **Verify:** `pnpm verify`, then `pnpm check:bundle` with the 23rd check (the page off the first load, at most 20 KiB gzip).
  - **From 1.11c's gate (owner, 2026-12-28):**
    - Its gate also runs at Text size S and L (`data-text` on `<html>`, from the Appearance sheet).
    - `packages/contracts`: give the test "any well-formed vertical filter spec compiles to a portable input" (`src/tools.test.ts`) the 30-second limit of the other heavy tests. It timed out once at 1.11c's gate (5.2 s against 5). Its other runs there took 1.1 to 4.4 s.
  - **In 1.12 and 1.13, until 1.14 is done (owner, 2026-12-28; decision 49):**
    - The gate's page check also runs with real letter widths (`GATE_LETTERS=real`).
    - A new Chromium test that measures text loads the app's font, as `calendar-lines.browser.test.tsx` does.
    - Before each push, all `ui` tests also run with GitHub's fonts (the command is in the README of `~/orvix-archive/gates/step-1-11/1.11c/`).
  - **Result (2026-12-29; ADR-0022 "Verification"):** `pnpm verify --force` 21/21 (platform 632, ui 355, contracts 774, core 65), `check:bundle` 23/23 (Insights 12.84 KiB of 20), this step's 17 checks (the layout ones also at Text size S and L and with real letter widths), all of 1.11c's gate again, 40 planted faults caught and three of them again on the final code.
  - **Owner decisions at the gate (2026-12-29; decision 51):**
    - The quieter pair of blues, `#3d64bb`/`#7694d3`, swapped in dark.
    - The slot token carries the conversation's own ID, never the `conversation_key`. That key and `trace_id` never leave the database.
    - A test run is its own root whatever its parent, the purge and the cap leave it out, and it deletes its rows and its tenant when it ends. The next run clears what a broken-off run left.
    - The notice about personal data comes in 1.13.
  - **Done when:** it follows the dataviz rules in `docs/design-system.md`.

- [x] **1.13 Preview gallery** (done 2026-12-30; gate `127.0.0.1:4529` signed off, decision 53; plan approved with changes, decision 52; ADR-0023)
  - **Goal:** `/__preview` lists every route × state with deep links. Used by Playwright.
  - **Letters and fonts (owner, 2026-12-28; decision 49):** 1.12's three rules hold here too.
  - **The notice not to enter real personal data (owner, 2026-12-29; decision 51).** C2.5, `docs/security.md` and the ledger promise it: the ledger accepts Gemini's free tier only with it. It comes before 1.14 takes its pictures. This step's plan pitches the wording and the places.
  - **From 1.12's gate (owner, 2026-12-29), on Insights:**
    - "Replay … more, not counted" under Conversations doesn't say what Replay is. The quiet page does: "answered from recordings, not counted".
    - With no bookings the summary says "led to 0 showings". Say that none was booked.
    - Take the comparison links (`?pair=stronger`) off the state pages.
  - **Plan approved with changes (owner, 2026-12-29; decision 52, ADR-0023, ADR-0013 "Revision 1.13"):**
    - **Gallery:** one plain list per page that Node can read, builders typed by it, one lookup from address to entry. An unknown address is an error page. New states for the landing page, the workspace's frame, the error pages, a client's site and Insights; the 220 states keep their addresses; `tokens`, `primitives` and `og` stay and are listed.
    - **For 1.14:** an address without the preview header (`?bar=off`), laid out like the live page, and a ready mark that `check:bundle` keeps out of production.
    - **Notice:** wherever free text is stored or sent to an AI provider, only on a demo, once per form for screen readers, never under a toast. `site: "demo" | "business"` is required in every vertical. A demo's booking form opens with sample details from the vertical's folder; a business site's opens empty.
    - **Texts:** nothing promises an email or a follow-up that no step sends. The fallback offers a call with an agent, and "yes" shows consultation times in the mock too. The landing page answers "What happens to what I type?".
  - **Movement checks, in every gate from here on (owner, 2026-12-29):** they failed on a busy machine at the last two gates, one page at a time included. Write the machine's load beside each part and run these checks when it's calm. If one still fails, run it three times before blaming the machine.
  - **Result (2026-12-30; ADR-0023 "Verification"):** 272 gallery entries, each opening its own page. `pnpm verify --force` 21/21 (platform 651, ui 357, contracts 774, config 283, core 65), `check:bundle` 23/23 (landing JS 150.82 KiB, no gallery code in production), all `ui` tests with GitHub's fonts, this step's own gate, 1.12's gate again, 1.11c's gate again with one known failure (the scrollbar's 15 px, now on Knowledge too), 22 planted faults caught on the final code.
  - **Owner decisions at the gate (2026-12-30; decision 53):** the notice stays in the normal text colour. Three fixes and four improvements to the checks open 1.14, before any picture.
  - **Done when:** the gallery index is complete (a test asserts the count matches the state registry).

- [ ] **1.14 Visual test matrix (lean)**
  - **Goal:** nothing changes how the app looks without the owner knowing it, and the hours of old gate scripts shrink to one normal gate.
  - **Plan approved with changes, in three parts (owner, 2026-12-30; decision 54, ADR-0024, design-system §15).** 1.14a changes the app, 1.14b builds the pictures, 1.14c the movement checks and the other browsers. 1.14b2 was added at 1.14b's gate for the faults that the pictures found (decision 57). Each part has its own gate, commit and push. The plan and its measurements: `~/orvix-archive/gates/step-1-14/plan/` (`PLAN-1.14.md`, README).
  - **A normal gate afterwards:** `pnpm verify`, `check:bundle`, one set of pictures with axe, and the step's own new checks. Pictures "five weeks later", `column` and the repeats at Text size S and L are run by hand, when a step touches dates or the preview layout.
  - **Old gate scripts that move into the repo:**

    | Script | Part | On every push | Only at a gate |
    |---|---|---|---|
    | `notice` | 1.14b | its words, the one field it describes, none on a client's own site; 390 and 1440 px | the other widths, right to left (its look is in the pictures) |
    | `links` (malformed links) | 1.14b | all 16 | — |
    | the showings, ten layouts | 1.14b | with a mouse and by touch | — |
    | the showings, small steps from 768 to 1920 px | 1.14b | — | when a step touches the calendar, the side bar or the assistant's panel |
    | `flow` (the booking) | 1.14c | 390 and 1440 px, in Chromium, WebKit and Firefox | 768 and 1024 px, Text size L, right to left, when a step touches the chat |

- [x] **1.14a What changes the look** (done 2026-12-30; gate `127.0.0.1:4530` signed off with small changes, decision 55)
  - **First: WebKit,** from GitHub's pictures (the laptop lacks four system packages, decision 54). Plain faults are fixed here. If something needs a design choice or makes this part much bigger, the list goes to the owner first.
  - **Fixes** (measured on `62fb096`; numbers in the plan):
    1. **The page jump on the first message:** `overflow-anchor: none` on `#assistant-slot` (415 px at 390, 104 px at 768, never at 1440).
    2. **Insights at 320 px:** room for the longest text of the summary and of the two notes further down, by a hidden copy.
    3. **The page's scrollbar:** `scrollbar-gutter: stable` keeps its 15 px, so nothing shifts when the data arrives.
    4. **The toast that slides 152 to 192 px as a sheet closes:** a toast that is showing keeps its place unless something would cover it. Then `live-calendar`'s exception for it goes. Repeat the 112 px case.
    5. **Larger text:** nothing cut or overlapping at Text size S, M and L and at Chrome's "Large", at 390, 768 and 1440 px, on every page. Hours and lanes grow with the text; at 768 px the side bar folds to icons.
    6. **A one-digit hour** gets the room of a real second digit instead of `1ch` (ADR-0021 C10). Its check uses real letter widths and steps under 0.14 px, and fails on today's rule.
    7. **The Properties table at 1440 px** is 54 px too wide. "Beds" and "Baths" can't be written into the page: the words come from the business settings (`verticals/real-estate/catalog.ts`), and the filters and the editor use them too. Look for the 54 px in the columns' minimum widths and the cells' padding first. If that isn't enough, pitch an optional short heading in the settings, with its check, its docs and an ADR-0013 revision.
    8. **A faded edge in the shared `Table`** shows that there's more to the side, for both tables (Properties cuts off "Status" by 128 px at 1366 and by 214 px at 1280).
    9. **The Pipeline table:** "Next showing" moves forward.
    10. **Notices in the two editors:** one place above the buttons, for "changed since you opened it" and for a failed save. On a phone the first one is shorter (it's about 133 px tall today), so it can't hide the field someone types in. Tested at about 390 × 540 too, the room beside an open keyboard.
    11. **Right to left:** times stand in order (isolated text in the slot chips and the rescheduling). Sentences wait for a real right-to-left language.
    12. **The headings of three empty pages** aren't larger than the page's title, and the "Show" label on Properties stands in line (6 px).
    13. **Tap areas:** a 44 px circle hit-tested around each control on touch, a label counting as its checkbox's target. Measured and fixed here; the lasting check is 1.14b's.
    14. **`catalog/flip.ts` moves to `shell/`,** with a test for the nested case (probe 32) and its own first-load guard, so 1.14b and 1.14c leave production code alone.
  - **To settle:** "the browser's hints stay" failed in Firefox in all four booking flows. The attributes are in `approval-card.tsx`, so it may only be how the check reads them.
  - **Verify:** the full verification of 1.13 on the final code, with the rules of decisions 49 and 51, and one planted fault for each fix.
  - **Did anything else move?** The 563 pictures of `62fb096` (`~/orvix-archive/gates/step-1-13/pictures/shots`) against the new build, made with the same script and settings. Every changed picture is listed with its reason. Then only the old gate scripts that these changes can affect; the report says which were left out.
  - **Done when:** the owner signs off the gate. The look the owner approved here is the step's second commit, `bcc5d6e`; 1.14b's first commit carries it on (decision 56).
  - **Owner decisions at the gate (2026-12-30; decision 55):** glass in WebKit stays as it is. The landing page's switcher at 320 px (its words overlapped) is accepted, and so are the two rules for noise. Small changes before the commit: a failed save never hides "changed since you opened it" (one message says both, with Reload; ADR-0020 "The 1.14a gate"), the slow one-digit test, and the full name on hover in the Properties table.
  - **Result (2026-12-30):** all 14 fixes. Firefox's failed check was wrong, not the page: it read the property `autocomplete`, which Firefox leaves empty, and the attribute is there. `pnpm verify --force` 21/21, 0 cached (Biome 481 files, boundaries 414 files in 10 packages; platform **659**, ui **361**, contracts 774, config 283, core 65, real estate 20, agency 3, ai/db/evals 1 each: **2,168** tests, 2,166 at the gate). `check:bundle` **24/24** (Worker 23.18 / 9.01 KiB, startup median 16.3 ms, max 17.4 ms, initial JS 121.44 KiB, landing JS 150.93, CSS 23.05, fonts 166.62; lazy: Properties 42.05, Knowledge 13.08, Pipeline 61.32, Insights 13.05, the calendar page 43.94; on intent: the listing editor 15.82, the document editor 18.52 KiB). The 563 pictures of `62fb096` against the gate's build: 359 the same, 72 with at most 40 faint pixels, 15 that didn't come back, 117 with a known reason, 0 unexplained. After the last edits: all 308 pictures of the three changed pages (Properties, Knowledge, the calendar) against the approved ones, none with a difference that comes back; the only new ones are the three new states at both sizes. The gates of 1.11c, 1.12 and 1.13 again, without the parts the pictures cover (listed on the review page). One planted fault for each fix, and 11 planted faults for the last edits, all caught.
  - **Second commit (2026-12-30, owner; decision 55):** in the listing and document editors only a newer version counts as changed, right after a save too; the 15-second guard is gone (ADR-0020 D9). The one-digit test no longer draws one width twice. The error pages of Properties, Pipeline and Knowledge were looked at once their error was there, at 390 and 1440 px in light and dark: their 22 px headings are right. `pnpm verify --force` 21/21, 0 cached (Biome 481 files, boundaries 414 files in 10 packages; platform 661, ui 361, contracts 774, config 283, core 65, real estate 20, agency 3, ai/db/evals 1 each: 2,170 tests, 2,166 at the gate). `check:bundle` 24/24 (startup median 15.3 ms, initial JS 121.45 KiB, landing JS 150.93; the listing editor 15.76, the document editor 18.46 KiB). The live check of the editors passes with its new cases (182 checks, at three sizes), and both planted faults are caught: the old guard, and "different" instead of "newer". The 90 pictures of Properties' and Knowledge's editors, deletes and table against the approved ones: none with a difference that comes back. The old gate parts that cover these editors, the notice and axe pass.

- [x] **1.14b The pictures** (gate `127.0.0.1:4531` signed off 2026-12-31, decision 57; its five runs on GitHub follow the push and are recorded in 1.14b2; no change to production code)
  - **First of all: the ready mark on error pages (owner, 2026-12-30, decision 55).** All five pages whose data fails to load (`calendar/week-error`, `calendar/agenda-error`, `catalog/error`, `knowledge/list-error`, `pipeline/error`) say they're ready while they still show placeholders, in all but one of 28 tries at 1440 px. Eight of their ten pictures from 1.14a's gate show placeholders instead of the error, all five on phones. The cause: a failed load is tried once more after a second (`shouldRetry` in the pages' own queries, which overrides the state pages' `retry: false`), and nothing changes meanwhile, so `preview/ready.ts` takes the page as settled. **Found when it was fixed (2026-12-31):** the three Insights errors (`both-failed`, `counts-failed`, `tests-failed`) did it too, so it was eight pages. `knowledge/doc-errors` is also marked before its "0 KB of 20 KB used" shows, and `calendar/hours-changed` once was before its message line existed. The same wrong picture comes back each time, so drawing it again can't catch it. Fix it before any comparison counts.
  - **How (ADR-0024): build both versions, store no picture.** CI and the laptop draw the approved version and the new one on the same machine and compare them. `e2e/approved.json` names the approved commit and lists the approved changes, each with its reason.
    - **It starts with this step's first commit, not with 1.14a's `bcc5d6e` (owner, 2026-12-31, decision 56).** The ready mark is built into each version, so a review build of `bcc5d6e` would show placeholders where the new one shows the error. The first commit holds only what is built into the review build, and the docs. Its production build has the same files as `bcc5d6e`'s, byte for byte, so it's the look the owner approved.
    - After that it may only name a commit on `main` whose own picture job was green. A test checks the rule. Whether the job was green has to be asked of GitHub: without a network the answer is "not checked", never "passed".
    - **Each version gets its own install, from its own lockfile** (owner, decision 56). With one shared `node_modules`, an update of Base UI, Tailwind or the icons would change both versions and stay hidden.
    - **The laptop keeps the approved set** and draws it again when the approved commit, the browser or the drawing script changes.
    - **`pnpm verify`, `verify:fast` and the Stop hook** never start the pictures and never need the network.
    - A new state is listed as new. A state that disappears must be listed too.
    - CI fails when an unlisted picture changes, or a listed one doesn't.
    - **Before each commit,** the final code's pictures are compared with the ones the owner approved: no difference.
    - **A Playwright update** gets one full comparison on the laptop, old browser against new, because this method can't see it.
  - **Which:** every state in **dark**, the theme a new visitor sees (`APPEARANCE_DEFAULTS`), at **390×844** and **1440×900**. Every state in **light** too, as long as the measured times stay under 25 minutes for a gate run and 12 for the CI job (owner, decision 55; the probe's estimate is about 19 and under 12, on four machines). One pass at **768×1024** over the main pages. Whole pages for the landing page, Insights, Knowledge and the Pipeline board; two screens of Properties.
  - **How much may differ:** two rules together: tolerance 0.1 with no differing pixel, and tolerance 0.01 with at most 40.
    - A picture that differs is drawn again in both versions. It counts only if the difference comes back. Every redraw is printed.
    - The job only reports until the full set, compared with itself on GitHub, has passed five times in a row.
  - **The set-up:** `@playwright/test` 1.65.2, the browser's clock at `PREVIEW_TIME`, the ready mark, `?bar=off`, still animations, clips as posters, real letter widths (`--font-render-hinting=none`).
    - **Photos:** plain stand-ins in CI, in every browser, and a job that asks for a real photo fails (owner, decision 55). WebKit and Firefox load photos through the mock's service worker, which Playwright's `route` doesn't see, so some of the probe's first pictures showed real ones. The contact sheet on the laptop uses the local Unsplash cache. No photo is stored in git or CI.
    - **Scrollbars:** desktop pictures show real ones, as a visitor with a mouse sees them (owner, decision 55). Headless Chromium hides them but keeps their 15 px, so a workspace page would be 1,425 px wide in a 1,440 px picture (1.14a's own pictures were drawn without that room, to compare with 1.13's). If there's a reason against it, this part's plan says so.
    - **A stuck picture** is tried again and printed, and doesn't end its job. In the probe one hung for 30 s and stopped its job after 109 pictures.
    - **CI prints only names and pixel counts.** No picture leaves the laptop.
  - **axe** on every entry, with no serious or critical finding; the notice, the links and the showings (table above); larger text at Text size S, M and L and Chrome's "Large", at 390, 768 and 1440 px; the 44 px tap areas beside axe's `target-size`.
  - **The contact sheet** (`pnpm preview:sheet` → `e2e/.sheet/index.html`): main pages first, then the states in folded groups; changes before and after side by side with a "changed only" switch; a tick and a note per picture, and one button that copies the notes as text. It marks the pictures that need the owner's eyes and says what the checks cover, for about 20 minutes of the owner's time (decision 56); the full review is 1.16's.
  - **The checks themselves** (from 1.13's gate and after its push; the scripts named here are in `~/orvix-archive/gates/step-1-13/scripts/`):
    1. They keep the browser online themselves (`navigator.onLine` and the `offline` event), and each part logs the network's state beside the machine's load. Not with Playwright's `setOffline`: it also cuts off `127.0.0.1` (`found/offline.mjs`).
    2. **A mock that never starts:** `startMocks()` waits for the service worker without a time limit, so the page stays empty and says nothing. Preview builds stop with a clear error. This is also the likely reason why 5 of the probe's 48 WebKit pages on macOS stayed blank.
    3. A page that is opened a second time is counted and printed (`open-all.mjs` hid it).
    4. Every run keeps its own logs, so a later run never replaces a failed one.
    5. The media tests remove their own `/tmp/orvix-media-*` folders.
    6. **The `ui` tests that depend on the machine's speed** wait for a state, not a duration: hold-to-confirm's early release, the abandoned hold after it, and the collapsed rail's tooltip.
    7. **Fonts:** the other nine Chromium test files that measure load the app's font (`PROGRESS.md` §4). The check names the font, because "Inter Fallback" also counts as loaded.
    8. **The ready mark in Firefox:** it never arrives on the landing page and Insights, and once came before a sheet had opened.
  - **Measured (2026-12-31, the laptop; ADR-0024):** 22:19 minutes for the full set, 9.4 of them for dark and 8.7 for light, so light stays. 36:53 when the approved set has to be drawn first. GitHub's times come with the push.
  - **Verify:** `pnpm e2e:visual && pnpm preview:sheet`
  - **Done when** (this replaces "baselines are committed"): `e2e/approved.json` names this step's first commit; the full set of the new code differs from it in nothing, twice in a row on the laptop; the same set, compared with itself on GitHub, has passed five times in a row; each planted change is caught (a word, an icon, 1 px, a font, a colour step, an unlisted change, a listed one that didn't happen, a state that disappeared, a small button, a package changed only in the new version); and the owner has signed off the contact sheet.
  - **Order after the sign-off (owner, decision 56):** the second commit (the tools), the push of both, then five clean runs of the full set on GitHub. The switch that lets the job fail a push is 1.14c's first commit (decision 58).

- [ ] **1.14b2 Faults that the pictures found** (gate `127.0.0.1:4531`: only the changed pictures, before and after)
  - **Agreed with 1.14b's sign-off (owner, 2026-12-31, decision 57).** A small step of its own, after the five runs on GitHub and before 1.14c. Its changes are the first ones listed in `e2e/approved.json`.
  - **Two commits, two pushes (owner, 2026-12-31, decision 58).** A repairs the checks. It changes nothing in the app, so it has no gate and is pushed at once. B holds points 1 to 6 below and waits for the gate.
  - **Commit A, the checks:**
    - **axe waits for a fade.** Run #33's `verify` was red because axe read the phone tabs' panel 40 ms into its 320. The wait is in `seriousAxe` itself, and no test calls axe on its own any more.
    - **Whole-page pictures keep every scroll place.** `pipeline/scroll-end` was pictured 32 px short of its end, in every kept picture (decision 58). **Its check:** where everything that scrolls stands before and after the picture; a difference is reported like a replaced part.
    - **The approved commit moves to `968bea3`,** 1.14b's second commit, whose five picture runs were clean. While `29cba71` was approved, `checkApproved` answered "first" before it asked GitHub, so nothing tested that question.
  1. **Sheets that scroll as a whole.** `SheetContent` itself scrolls (`packages/ui/src/components/sheet.tsx`), and its X lies in what scrolls. The editors' pattern everywhere: the header, the X and the buttons stay, only the middle scrolls.
     - **Measured on 1.14b's code** (`~/orvix-archive/gates/step-1-14/1.14b/scripts/sheets.mts`), px that the whole sheet scrolls:

       | Sheet | 1440×900 | 390×844 | 390×664 | 390×400 |
       |---|---|---|---|---|
       | Client drawer | 808 | 1,072 | 1,225 | 1,449 |
       | Filters | — | 14 | 167 | 391 |
       | Appearance | — | 0 | 69 | 293 |
       | "More" in the workspace | — | 0 | 0 | 232 |
       | The landing page's menu | — | 0 | 0 | 27 |

     - The X scrolls away with it in all five. In the client drawer it's gone after 200 px, on desktop and on phones, and with a mouse the scrollbar runs beside the title, with square ends outside the round corners.
     - The two editors, the showing's sheet, the hours, the exception and the assistant are right already.
     - **Its check:** no sheet scrolls as a whole, at 390×664, 390×400 and 1440×500.
  2. **The "Video" label on property photos has no background.** `listing-cover.tsx` uses `bg-black/60` twice, but `theme.css` removes Tailwind's colours and brings only white back, so the class makes no CSS. The owner measured about 1.2:1 behind the icon. axe can't judge text on a photo. **Its check:** every utility class in the code has a rule in the built CSS.
  3. **A real phone's height.** 390×844 is the whole screen; in Playwright's own iPhone 14 profile a page gets 390×664. The larger-text check runs at that height too, for every page with a sheet, Appearance and "More" included. The `KNOWN` entry for the filters goes. The pictures stay at 844: a lower window would only show less of each page.
  4. **Preview states:**
     - `calendar/week-agent-changes` goes (listed as gone), and its sentence moves to `week-agent-split`.
     - `pipeline/drawer-source` shows the open source, and `catalog/editor-copy-new-id` what comes after Save.
     - On phones, the subject of `calendar/booking-cancel-confirm`, `knowledge/doc-delete-confirm` and, if it needs it, `pipeline/dragging` comes into view.
     - `calendar/week` and `week-other-zone` look the same on purpose. That's recorded, so a run names only surprises.
  5. **The search hint on Properties,** "Title, street or neighborhood", is cut in its last word at 390 and 768 px (whole at 1280 and 1440). End it with "…" or shorten it.
  6. **The owner's OK for three ideas:**
     - **The next approved pictures are drawn in the background** as soon as their commit exists, at low priority and never beside `pnpm verify`: the Stop hook's check has hit its 170 s limit beside a picture run. The drawing waits for a check, never the other way round.
     - **Long phone pages** are more than thin strips in the contact sheet.
     - **`"send_metrics": false`** in `wrangler.jsonc`, for the laptop and GitHub (an option of 4.171.0).
  - **Before B's push:** GitHub draws stand-ins instead of photos, so the list of changes is tried that way on the laptop first (`CI=1` does it, but keeps no approved pictures).
  - **Verify:** `pnpm verify && pnpm check:bundle && pnpm e2e:visual && pnpm preview:sheet`
  - **Done when:** only listed pictures differ, each check fails without its fix, and the owner has signed off the gate.

- [ ] **1.14c Movement and other browsers** (gate `127.0.0.1:4532`; no change to production code)
  - **First commit: the switch that lets the picture job fail a push** (owner, 2026-12-31, decisions 57 and 58). Two things have to have been seen working on GitHub in 1.14b2's pushes: the tool's own question, whether the approved commit's job was green (commit A), and that the job sees real, listed changes (commit B). The comment beside `continue-on-error` in `ci.yml` goes with it.
  - **The live check of the editors moves into the repo (owner, 2026-12-31, decision 56):** `both.mjs` and `after-save.mjs`, 182 checks (`~/orvix-archive/gates/step-1-14/1.14a/scripts/`): a failed save and someone else's change in all three editors, in both orders, at three sizes; the tab's own save; someone else's change within 15 s of it; and an older answer.
  - **Movement checks,** from the evidence folders of 1.10 to 1.13:

    | May fail CI later | Only report |
    |---|---|
    | Nothing moves when data arrives | A second change during a glide |
    | No jump on the first message | Cards and rows gliding after a move or delete |
    | Toasts cover nothing and keep their place | Layout held while loading |
    | Sheets don't move the page, and focus returns | Fast Tab presses |
    | Day headers stay put through week and panel changes | The 60 sheet-flow repeats |

    - **Proof:** 20 machines with 15 repeats each. All of them only report until 1.16.
    - `?latency=` is their method. Tab checks press at 150 ms or slower and count a Base UI focus guard as in transit.
  - **Fast Tab presses, compared once with 1.10a's build** (`51e1ee0`; carried from 1.10b): at 50 ms, on the laptop, to settle whether the workspace's toast-area observer slows Base UI's hand-back. Only its result is kept.
  - **WebKit (macOS) and Firefox (Linux) on every push:** the main pages and the booking flow (`flow`). They look for errors, sideways scrolling and missing parts, not for equal pictures, and only report until 1.16.
  - **The glass in Safari (owner, 2026-12-30, decision 55).** GitHub's WebKit pictures show it without its blur. A look on a real iPhone isn't possible as things stand: 1.14's plan found no way to open a review page on one, and there's no public version before 1.16. Find a check that works before 1.16.
    - **The owner's idea, not verified:** in the macOS job, open a real window, capture the screen with macOS's own `screencapture`, and print only whether the text behind a sheet is sharp or blurred. Store no picture.
    - If that can't work, tell the owner, who will see whether an iPhone can be borrowed.
  - **Done when:** the 300 repeats are in the gate report with each check's failures, the browser jobs have run on GitHub, a removed fix and a check that fails now and then are both caught, and the owner has signed off.

- [ ] **1.15 Performance budget**
  - **Targets:** landing Lighthouse mobile ≥95 (Performance, Accessibility, Best Practices, SEO); landing JS under 250 KB gzipped.
  - **Verify:** `pnpm lighthouse:landing && pnpm check:bundle`
  - **Note (0.11):** `check:bundle` already reports client JS gzip; this step turns the landing JS line into a failing budget (250 KB gzip) in `apps/platform/scripts/check-bundle-size.ts`. **Done in 1.7 (U1):** "landing JS gzip (entry + /)" fails above 250 KiB (142.04 KiB at 1.7); 1.15 adds Lighthouse.
  - **Note (1.4b):** the Lighthouse run hits the live Unsplash CDN. Measured in 1.4b: the 960 px AVIF cover is 35–73 KB and the 1920 px WebP fallback 310–510 KB, so `sizes` must let mobile pick the 960 px variant.
  - **The headline at 768 px (owner, 2026-12-30, decision 55):** when its font arrives late, it grows from two lines to three and the text below moves 48 px (layout shift 0.0339). The same on `62fb096`.
  - **Before the design gate: pitch a better Properties table (owner, 2026-12-30, decision 55),** with pictures before and after at 1280 and 1440 px. At 1440 px all 24 names are cut, while each row shows the neighborhood twice: in its own column and under the name.
    - Measured on 1.14a: a name has 133 px and needs 306 to 496. Without the column (129 px) it would have about 262, so all 24 would still be cut: the pitch needs more than that. At 1280 px the table is 157 px wider than its box, so the freed room goes there first.
    - `cardFields` also feeds the cards and the chat, so it may need a rule for the table only.
  - **Before the design gate: Knowledge's error page (owner, 2026-12-31, decision 56)** gets an icon and a real heading, like the other two. The title of its empty page is a `<p>` too (`knowledge/list.tsx`, `DocumentListEmpty` and `DocumentListError`).
  - **Before the design gate: pitch calmer scrollbars for the dark theme (owner, 2026-12-31, decision 57),** with a picture before and after. Today they're the browser's own dark ones, with a light grey thumb (`#9f9f9f` on `#2c2c2c`). `scrollbar-color` works in every major browser since Safari 26.2 (https://web.dev/blog/web-platform-12-2025, checked 2026-12-31).
  - **Unknown files in `dist` (owner, 2026-12-30; after 1.13's push):** `check:bundle` fails on them. Turbo's replay once brought back an old folder.
  - **Done when:** both budgets pass and are recorded.

- [ ] **1.16 DESIGN GATE (G1)**
  - **Goal:** the owner reviews the contact sheet (served locally on `127.0.0.1`, never published) and signs off.
  - **Files:** `docs/design-signoff.md` (date, commit SHA, notes).
  - **Done when:** sign-off is recorded. **No Phase 2 work before this.**

### Phase 2 — Data layer, booking engine, auth, and sandboxes (no LLM)

- [ ] **2.1 DB plumbing**
  - **Goal:** drizzle config, `postgres` client via Hyperdrive (with a local URL for Node scripts), and Neon branch scripts that create, migrate, and delete a branch through the Neon API.
  - **From 0.6 (ADR-0002, owner-approved):** use Better Auth tables with `timestamptz`, `user.is_anonymous NOT NULL`, and indexes on `account(provider_id, account_id)` and `session(expires_at)`, from the first migration.
  - **From 0.7 (ADR-0002):**
    - postgres.js 3.4.10, a client per request (`max: 5`, `fetch_types: false`, default `prepare`).
    - Bindings `HYPERDRIVE` (cached) and `HYPERDRIVE_CACHE_DISABLED`, both created by the owner in the dashboard.
    - An app role created in SQL with DML-only grants; migrations run as the owner role.
  - **From 0.9 (ADR-0004, ADR-0010):**
    - Two client shapes: per request in the Worker, and **turn-scoped in `ChatAgentDO`** (0.10 U3, ADR-0010): `max: 1`, `.describe()` the retrieval statement in parallel with the embedding call, `sql.end()` in a `finally` block, and `idle_timeout: 5` as a backstop. This replaces the 0.9 cross-turn held client: an open socket or a postgres.js timer (default `max_lifetime` 30–60 min) keeps a DO in memory and billed for up to 15 minutes.
    - Bind JSON as `${payload}::text::jsonb` or with `sql.json()`. A string bound to a jsonb-typed parameter is JSON-encoded a second time by postgres.js.
  - **Files:** `packages/db/{drizzle.config.ts,src/client.ts}`, `scripts/neon-branch.ts`.
  - **Verify:** `pnpm db:branch:create && pnpm db:ping && pnpm db:branch:delete`
  - **Done when:** the pgvector version is recorded in the ledger. Already done in 0.3: 0.8.7, and `hnsw.iterative_scan` works.

- [ ] **2.2 Schema and migrations**
  - **Goal:** all tables in C2.1, plus custom SQL for the extensions, the exclusion constraint, the generated `tsv`, HNSW, and GIN.
  - **From 1.12 (ADR-0022):** `agent_events` references only the root tenant, `ON DELETE RESTRICT`, and has no foreign key to `conversations`. A schema assertion fails if it gains a cascade, a text column beyond the listed codes, or a lead, booking or conversation ID.
  - **From 0.9:** `chunks.embedding halfvec(1024)` with HNSW `halfvec_cosine_ops`, and `ALTER ROLE <app role> SET hnsw.iterative_scan = 'relaxed_order'`. It applies at login, so Hyperdrive's pooled connections pick it up only when they reconnect.
  - **Files:** `packages/db/src/schema/*.ts`, `packages/db/migrations/*`.
  - **Verify:** `pnpm test:db` (fresh branch → migrate → schema assertions → delete).
  - **Done when:** migrations are idempotent on a fresh branch.

- [ ] **2.3 Scoped repositories and inheritance**
  - **Goal:** `scoped(db, tenantId)` and `inheritedScope(db, sandboxId, parentId)` with overrides.
  - **Tests:** cross-tenant access is impossible; inherited reads, edits (copy plus hide), and deletes work.
  - **From 1.12 (ADR-0022):** one function reads `agent_events` for a root tenant. It's the only read that looks past a sandbox, it takes the tenant from the session, and it returns totals, never rows.
  - **Verify:** `pnpm test:db`
  - **Done when:** there are 0 cross-tenant leaks in the test suite.

- [ ] **2.4 Slot generation and date resolver** (pure)
  - **Files:** `packages/core/src/{slots.ts,date-resolver.ts}` plus fast-check property tests covering DST transitions in the tenant timezone.
  - **Verify:** `pnpm --filter @orvix-ai-crm/core test`
  - **Done when:** the properties hold: no slot overlaps a booking or blackout, slots fall inside weekly hours, and DST is handled.

- [ ] **2.5 Slot tokens**
  - **Goal:** HMAC sign and verify with Web Crypto, expiry, and tenant binding.
  - **From 1.12 (ADR-0022):** the signed payload has an optional conversation ID, set only by `check_availability` in a live conversation; the alternatives after `SLOT_TAKEN` inherit it. Never the `conversation_key`: the token is signed, not encrypted. Check the length against the contract's 256 characters.
  - **Verify:** core tests (tampered, expired, wrong-tenant).
  - **Done when:** every negative case is rejected.

- [ ] **2.6 Booking service**
  - **Goal:** create (idempotent), reschedule (optimistic `version`), cancel, mapping `23P01` to `SLOT_TAKEN` plus 3 alternatives, and ref-code plus email ownership.
  - **Recorded in 1.11 (owner, 2026-12-26; ADR-0014 "Revision 1.11", ADR-0021):** reschedule's `UPDATE` adds `AND status = 'confirmed'` and a cancelled row answers `STALE_VERSION`; reschedule changes only `during` (a token for another agent or service is `SLOT_TOKEN_INVALID`); `excludeBookingId` must name a booking of the session's tenant (else `NOT_FOUND`), and a token for an overlapping time used for a create still fails at insert with `SLOT_TAKEN`; past showings can't be cancelled or moved; blackouts are checked again at booking (2.4's engine: starts on the step grid, extra openings merged with the weekly hours, holidays closing the weekly hours but not extra openings).
  - **From 1.12 (ADR-0022):** a create whose token carries a conversation ID writes one `booking` row to `agent_events` in the same transaction, only when the `INSERT` returned a new booking. The service reads the `conversation_key` for it from `conversations`, within the session's tenant. No row for a repeated idempotency key, a token without a conversation, a conversation that's gone or belongs to another tenant, an admin's booking, a reschedule or a cloned seed booking. Each has a test.
    - **One more test (owner, decision 51):** no token, answer or log line holds a `conversation_key` or a `trace_id`.
  - **From 1.13 (ADR-0023):** on a demo the booking form opens with the vertical's sample details, so most visitors book with the same email address. Each has their own sandbox, but a second booking in one sandbox matches the first one's client, which keeps its name. Test both, and that no seed client has that address.
  - **Verify:** `pnpm test:db`
  - **Done when:** all paths are tested.

- [ ] **2.7 Race proof**
  - **Goal:** 50 concurrent creates for one slot give exactly 1 success, 49 `SLOT_TAKEN`, and 0 overlaps. Also concurrent reschedules into the same slot.
  - **Changes:** CI job uses a Neon branch (the `NEON_API_KEY` GitHub secret, set by the owner).
  - **Verify:** `pnpm test:race`
  - **Done when:** it's green locally and in CI, and the result is logged in `PROGRESS.md`.

- [ ] **2.8 Seed script** (no embeddings yet)
  - **Goal:** seed tenants per vertical: services, resources, rules, catalog, docs text, leads, bookings.
  - **Files:** `scripts/seed.ts`.
  - **From 1.12 (ADR-0022):** `--reset` keeps the seed tenant's own row (it empties and refills it), because the kept counts reference it.
  - **Verify:** `pnpm seed --vertical real-estate --reset` (on a branch)
  - **Done when:** the seed is idempotent and row counts match the fixtures.

- [ ] **2.9 Auth**
  - **Goal:** Better Auth (anonymous plus GitHub OAuth), memberships, and the session → tenant middleware. The tenant is never taken from the request body.
  - **From 0.6 (ADR-0005):**
    - Use `better-auth/minimal` (1.7.29 at the time; re-resolve with `pnpm view`), built **once per isolate**.
    - Keep per-request `{ sql, db, tasks }` in `AsyncLocalStorage`. The Drizzle adapter gets a proxy `db`.
    - `backgroundTasks` push to the current request's tasks, and the client closes after `Promise.allSettled(tasks)`.
    - postgres.js uses `fetch_types: false` and the default `prepare`, on the **cache-disabled** Hyperdrive.
    - `session.cookieCache` is compact with a 5-minute `maxAge`; sensitive owner operations use `disableCookieCache`.
    - No email/password.
    - Secrets and vars: `BETTER_AUTH_SECRET` and `BETTER_AUTH_URL` (`docs/env.md`).
  - **Re-measure gate:**
    - Measure guest sign-in and session checks on the production schema (at least 20 spaced requests, `wrangler tail`).
    - Session checks need p95 under 10 ms, and guest sign-in must show **no `exceededCpu`**.
    - Otherwise, use the documented fallback: custom signed-cookie guest sessions, with Better Auth for owner GitHub only (owner approval).
  - **Verify:** `pnpm test` (middleware) plus a manual GitHub login on a preview deploy.
  - **Done when:** guest and owner sessions work under Free CPU.

- [ ] **2.10 Sandboxes**
  - **Goal:** lazy creation on first write, reset endpoint, purge cron (`scheduled` handler), and the cap with eviction.
  - **Decided (2026-12-06):** full isolation. Seed bookings, and the seed leads they link to, are cloned into the sandbox on first write, with `lead_id` remapped to the cloned leads (C2.3, Part E question 1).
  - **Added 2026-12-26 (owner, decision 43; ADR-0021 D2):** the seed's availability exceptions are cloned in the same transaction and re-anchored with the bookings; a first write aimed at a seed row's ID (a booking or an exception) resolves to its clone.
  - **Added 2026-12-29 (owner, decision 50; ADR-0022):** `agent_events` survives all three ways a sandbox ends (expiry, Reset, eviction at the cap), and the cron deletes its rows after 62 days. The purge and the cap leave `is_eval` tenants out (decision 51): their rows hold them with `ON DELETE RESTRICT`, so one of them would make the whole `DELETE` fail.
  - **An editor that is open during a Reset (owner, 2026-12-31, decision 56)** shows the restored version or closes, in every tab: its own copy is gone, and saving it would bring back what Reset removed.
  - **Tests:**
    - Every cloned booking's `lead_id` points at a lead in the same sandbox, with no cross-tenant references.
    - Two sandboxes can book the same resource and slot.
    - A sandbox can't see another sandbox's bookings.
    - A sandbox booking that overlaps a cloned seed booking returns `SLOT_TAKEN`.
    - A guest can reschedule or cancel a cloned seed booking, and the seed tenant's rows stay unchanged.
    - Reset removes the clones, and the next write clones fresh copies.
    - Expiry, Reset and eviction each leave the sandbox's `agent_events` rows and `counting_since` as they were; a row 61 days old stays and one 63 days old goes; cloning seed bookings writes no `booking` row.
    - With an old `is_eval` tenant that has rows, the purge and the cap both leave it and still delete the guests' sandboxes.
  - **Verify:** `pnpm test:db` plus an e2e "reset" journey.
  - **Done when:** reset restores the pristine demo, and nothing is copied except the seed bookings, their linked leads and the seed's availability exceptions (no documents, chunks, catalog items, or vectors).

- [ ] **2.11 API routes**
  - **Goal:** Hono routes for pipeline, catalog, knowledge (text CRUD), calendar, and bookings, validated by the contracts and exported as `hono/client` types.
  - **From 1.3 (ADR-0014):** a test checks that every `ENDPOINTS` entry is mounted with its method and path. Request schemas are validated once in the route; response bodies are typed with `satisfies` and never re-validated at runtime. Errors are RFC 9457 problems built from `ERROR_STATUS`/`ERROR_TITLE`, with `type` resolved against the request origin.
  - **After a save, the refetch must not come from the cached Hyperdrive config** (owner, 2026-12-30, decision 55; ADR-0002 "any read right after a write"), or lists and forms show the old text until the cache expires. The editors' notice and form already ignore an older version (ADR-0020 D9); the lists, the sheet's heading, the Chunks tab and "Indexing finished" don't.
  - **Every save gets a later `updated_at` than the version before it,** by at least 1 ms, because `Instant` has milliseconds (owner, 2026-12-31, decision 56). Only a newer version counts as changed (ADR-0020 D9), and Postgres's `now()` is the start of the transaction, so the save that finishes last can carry the earlier time. The owner's suggestion: `greatest(now(), updated_at + interval '1 millisecond')` inside the `UPDATE`. A test: the save that starts first finishes last.
  - **Verify:** `pnpm verify`; route tests.
  - **Done when:** every contract endpoint is implemented.

- [ ] **2.12 Swap MSW for the real API**
  - **Goal:** admin surfaces use the real API, while MSW stays for `/__preview`.
  - **A page that loses the connection while it loads (owner, 2026-12-30; 1.13's gate):** decide here what it says. Tested on 1.13's build: a request that starts after the drop waits (TanStack Query pauses it), so the placeholders stay and nothing says why. The page fills by itself when the connection returns, and a request already on its way still finishes (`~/orvix-archive/gates/step-1-13/scripts/found/offline-pages.mjs`). The chat already says "You're offline. Your message wasn't sent."
    Decide the wording of "Reconnecting…" together with it (owner, 2026-12-30; also 2.13).
  - **Verify:** `pnpm e2e:journeys && pnpm e2e:visual`
  - **Done when:** no picture changes that isn't in `e2e/approved.json` (1.14b).

- [ ] **2.13 Realtime**
  - **Goal:** TenantHub DO (or the polling fallback from 0.10) and board live updates.
  - **"Reconnecting…" (owner, 2026-12-30):** its wording is decided in 2.12, together with what a page says when it loses the connection.
  - **From 0.10 (U1, U2; ADR-0011):** TenantHub is its own broadcast-only class. The booking path calls its `publish` RPC in `ctx.waitUntil` with a thin event (`{type, id}`), and the board refetches the affected TanStack Query data, plus a full refetch on every (re)connect. Heartbeats use `setWebSocketAutoResponse`; they detect dead connections, since the edge kept a silent socket open for 6.5 minutes in 0.10. The Worker checks `Upgrade` and `Origin` before forwarding.
  - **R1 (0.10):** `publish` calls retry once on `e.retryable` (not `e.overloaded`) with a fresh stub.
  - **Test note (0.10):** the two browser contexts must share one guest session (the same storage state), because sandboxes are isolated and separate guests never see each other's bookings.
  - **Verify:** an e2e test where two browser contexts both see a booking appear.
  - **Done when:** the update arrives within 2 seconds.

- [ ] **2.14 Phase 2 gate**
  - **Goal:** summarize, update ADRs, and get the owner's approval.

### Phase 3 — AI layer, abuse guardrails, and the eval core

- [ ] **3.1 Provider router**
  - **Goal:** the ADR-0009 chain from `LLM_CHAIN`, with EEA/CH/UK visitors (by `request.cf.country`) routed to `LLM_CHAIN_GEO_RESTRICTED` (no Gemini). Includes a timeout and TTFT guard, a per-isolate circuit breaker, `usage_counters`, low thinking on `gemini-3.8-flash`, and model IDs from env.
  - **Shape from 0.8 (U3):** `createProviderRegistry`, `maxRetries: 0` per hop, `timeout: { firstChunkMs }`, commit at the first meaningful chunk, and fail-over only on ADR-0009 triggers (terminal errors are surfaced, not replayed).
  - **Findings from 0.8 to build in:**
    - Treat an `abort` chunk before commit as a fail-over, and keep the stalled-request backstop (`LLM_TTFT_TIMEOUT_MS` + 1.5 s): both guards are required.
    - Use a longer first-chunk timeout for Workers AI and for post-tool steps.
    - Size Groq for 8K TPM (about 2–3 RAG requests per minute per model).
    - Run the router inside `ChatAgentDO` (ADR-0010).
    - **Re-verify `gemini-3.8-flash`** (tool behaviour and 503 rate). If 503s persist, demote it behind Groq (owner, U4).
  - **From 1.13 (owner, 2026-12-29): no free Gemini key on a business site.** A site with `site: "business"` shows no notice, and the ledger accepts the free tier only with it. A variable records what the operator says about the key (paid, keeps no data); the app can't check it, so word it that way. Without it, a business site skips Gemini.
    - **Install note (0.8):** `agents` pulls in `core-js-pure` (via `mimetext`), whose postinstall is only a funding banner. Add `core-js-pure: false` to `allowBuilds` in `pnpm-workspace.yaml` so `strictDepBuilds` stays on. If an install already failed on it, remove the stale `ignoredBuilds` entry from `node_modules/.modules.yaml` first (PROGRESS, pnpm quirk).
  - **Verify:** unit tests with mock providers (429, 5xx, timeout).
  - **Done when:** fallback order, the geo-restricted chain (country-list unit tests), and budget shifts are tested.

- [ ] **3.2 Ingestion**
  - **Goal:** a markdown-aware chunker (heading paths, about 400 tokens with 15% overlap), a catalog item → document renderer, bge-m3 batch embedding (≤16 per request), and seed embeddings.
  - **Verify:** `pnpm --filter @orvix-ai-crm/ai test && pnpm seed --vertical real-estate --embed`
  - **From 0.9 (ADR-0004):**
    - Raw `env.AI.run(EMBEDDING_MODEL, { text })`. The env var name **`EMBEDDING_MODEL`** (value `@cf/baai/bge-m3`) is owner-approved (2026-12-07); add it to `docs/env.md` before first use.
    - Bulk insert in one round trip (`jsonb_to_recordset(${json}::text::jsonb)` with `e::halfvec`).
    - bge-m3 returns no `usage`, so record estimated neurons at **0.358 per 1,000 characters** and re-calibrate against the dashboard after seeding.
    - Optionally re-measure EmbeddingGemma 2 latency and capacity here.
  - **Done when:** every chunk has a 1024-d vector and `embedding_model` set.

- [ ] **3.3 Hybrid retrieval**
  - **Goal:** RRF SQL (cosine plus `websearch_to_tsquery`) over the inherited scope, plus a catalog filter query.
  - **From 0.9:**
    - One statement, with the query vector bound directly in `ORDER BY` so HNSW stays usable. The spike's SQL is the starting point: copied into `docs/ai-orchestration.md` → "Hybrid SQL reference" in 0.12 (the full spike is in the local archive bundle `~/orvix-archive/spike-phase0-2026-12-08.bundle`).
    - It runs in `ChatAgentDO` with the turn-scoped client (0.10 U3): `.describe()` the hybrid statement while bge-m3 runs, so the query itself is one round trip. `.describe()` keeps the connection busy for 2 round trips although it resolves after 1, so start it no later than the embedding call (0.10 probe D). Re-verify the saving on the real hybrid query here.
    - `/api/warm` also runs one tiny HNSW query, because the first cold traversal after Neon wakes up took 2.1 s.
    - The 0.9 bake-off set saturated (every model 1.0), so make the golden set harder: paraphrases and hard negatives.
  - **Golden set:** 15 questions with expected chunk IDs.
  - **Verify:** `pnpm test:retrieval`
  - **Done when:** recall@5 ≥ 0.9 on the golden set.

- [ ] **3.4 Tools**
  - **Goal:** `search_knowledge_base`, `search_catalog`, `check_availability`, `book_appointment`, `reschedule_booking`, `cancel_booking` (the three writes need approval; U6). I/O comes from `TOOL_CONTRACTS` (ADR-0014).
  - **From 1.3:** compile `search_catalog`'s input per vertical with `searchCatalogInput` (filter specs derived in config from `filterFields` + `filterKind`) and check it with `llmSchemaProblems`. The model sees `modelOutput` (via the AI SDK's tool-output-to-model hook; verify its name on the installed `ai`), and the UI renders `output`. Convert whole currency units to minor units with the currency's digits. Map `itemRef` and citation handles to real IDs on the server.
  - **From 1.13 (owner, 2026-12-29), to settle here, with 3.5:** `reschedule_booking` and `cancel_booking` need the booking's email address, so the app asks visitors to type it in the chat, and someone may have changed the sample address to a real one. On a demo, the server could take it from the visitor's own booking. Decide whether it does, and then change the two sentences in `rescheduling-and-cancellation.md`, the booking card and the FAQ.
  - **Verify:** unit tests (with no LLM).
  - **Done when:** tools refuse arguments outside the session tenant, and booking accepts only valid tokens.

- [ ] **3.5 Agent loop `/api/chat`**
  - **Goal:** pre-retrieval, prompt assembly from the vertical, `stopWhen`, citation validator, persistence, and `agent_events` telemetry.
  - **From 1.12 (owner, decision 50; ADR-0022, which defines every number):**
    - One `reply` row per reply, an approval continuation included, whatever its end (`finished`, `stopped`, `failed`): the times from receiving the message, the tokens of all its model calls, and the model that answered. Beside it, one row per model call, tool call and retrieval.
    - Codes only, never `err.message`. The first live reply of a root tenant sets `counting_since`.
    - A retrieval that finds nothing gets its own `status` code, so 3.11 can count such questions. The question itself isn't kept.
    - The server draws `trace_id` for these rows alone. A test over the stream, the stored messages the client gets and the log lines finds no `conversation_key` and no `trace_id` (decision 51).
  - **From 1.13 (owner, 2026-12-29):**
    - The assistant never asks for contact details in the chat: the booking form has them. The one exception is 3.4's question about changes and cancellations.
    - The fallback offers a call with an agent ("Would you like to book a call with one of our agents?"). "Yes" must lead to `check_availability` with the consultation service, never to the same sentence again. The mock does this since 1.13.
  - **From 0.8 (owner, U2):** history is loaded server-side, and the client sends only `{approvalId, approved}`. Approvals are signed with `experimental_toolApprovalSecret`, which does **not** prevent replay. Mutating tools (`book_appointment`, `reschedule_or_cancel`) must therefore be idempotent, keyed by tool-call ID, with single-use slot tokens. A hop retried after an approval may re-run the approved tool (counted in the 0.8 spike).
  - **Also from 0.8 (owner):**
    - The approved tool runs *before* the follow-up model call. **Persist its result immediately** and stream it to the client even if the follow-up hop fails, so a completed booking is never discarded. Retry or fail over only the follow-up reply.
    - Run the loop in `ChatAgentDO` with `locationHint: "enam"`, and choose the DO granularity (per conversation, per sandbox tenant, or with TenantHub; ADR-0010).
    - ~~Measure DB round-trip latency from an `enam` DO to Neon in Frankfurt.~~ Done in 0.9: ~88 ms per round trip.
    - **From 0.9/0.10 (owner guardrail, U3):** use the turn-scoped client, with `sql.end()` in a `finally` block and `idle_timeout: 5` as a backstop, so no socket or timer outlives a turn (including aborted or errored turns) and idle DOs aren't billed for duration. Verified in 0.10 probe E: turn-scoped DOs were evicted by the 20 s check, with a billed window of 0.4–0.8 s per call (vs about 5.2 s for `idle_timeout: 5` alone). Decide DO granularity here.
    - **R1 (0.10):** the Worker's forward to `ChatAgentDO` retries once on `e.retryable` (not `e.overloaded`) with a fresh stub, only before the response starts streaming.
  - **Verify:** `pnpm evals --mode=replay --cases=smoke` (after 3.10; until then, the integration test with a mock provider).
  - **Done when:** the stream is correct and events are persisted.

- [ ] **3.6 Chat UI wired**
  - **Goal:** `useChat`, generative parts, and the approval flow, all matching the Phase 1 visuals.
  - **Verify:** `pnpm e2e:journeys` (book via widget).
  - **Done when:** the visual diff is unchanged or approved.

- [ ] **3.7 Lead extraction and broadcast**
  - **Goal:** at milestones only (booking or idle), using the vertical's qualification schema, then upsert the lead and broadcast.
  - **API (0.12, U2):** `generateText` with `output: Output.object({ schema })`, read from `result.output`. `generateObject` is `@deprecated` in AI SDK 7. Re-check the exact names against the installed version here.
  - **Verify:** e2e test: book in the widget and the lead appears on the board within 2 seconds.
  - **Done when:** extraction runs at most once per milestone.

- [ ] **3.8 Abuse guardrails**
  - **Goal:** Turnstile, rate limits, turn and input caps, budget breaker, IP HMAC with a daily salt.
  - **From 0.10 (U5, R2):** choose the hourly new-session cap mechanism (C2.5; the binding has no hourly period), and limit `/api/chat` per session with an IP-hash backstop. The binding allowed one call over the limit every time (6 of 5, 21 of 20), so set `limit` to N − 1 where exactness matters or document N + 1 per location. `limit()` adds no measurable latency.
  - **From 0.9 (ADR-0004):** the budget breaker counts embedding neurons (bge-m3 at 0.358 per 1,000 characters; it reports no `usage`) against the 10,000/day shared with GLM. Worst-case guest uploads (200 sandboxes × 3 × 20 KB) are about 4,300 neurons/day, so decide on a per-day upload-embedding cap (owner).
  - **Verify:** middleware tests plus a manual burst against a preview deploy.
  - **Done when:** each limit returns the documented error contract.

- [ ] **3.9 Replay mode**
  - **Goal:** a recorder (from live eval runs), a replay streamer with realistic timing, the "Replay" label, and an automatic switch when the breaker trips.
  - **Verify:** e2e test with a forced breaker.
  - **Done when:** replay is always visibly labelled.

- [ ] **3.10 Eval harness core**
  - **Goal:** a runner, YAML case schema, and assertions (tool trajectory, final DB state, citation subset, refusal patterns), plus record and replay fixtures and the first 10 cases.
  - **From 1.12 (ADR-0022):** each run gets its own tenant with `is_eval = true`, created in the database and never through a route, so its replies can't reach a visitor's numbers, even with the demo as its parent. When it ends, it deletes its own rows and then its tenant; each run first does the same for test tenants older than one day, which a broken-off run left behind (decision 51). A run writes `vertical_key`, `cases`, `passed_first` and `passed_every`. The runner sets `suite = full` only when every case of the vertical's suite finished all `k` tries; a smoke, filtered or broken-off run is `partial`. Replay runs on `main` write their row; pull requests hold no production secret and write only a report.
    - **Tests:** a run whose tenant has the demo as its parent changes none of the demo's numbers, nor its `counting_since`; a finished run leaves no row and no tenant; the next run deletes a leftover older than one day and keeps a younger one.
  - **From 1.13 (owner, 2026-12-29), two cases:** a question the documents can't answer, then "yes": the assistant calls `check_availability` with the consultation service. And no reply promises an email or a follow-up.
  - **Verify:** `pnpm evals --mode=replay`
  - **Done when:** the replay run is deterministic (two runs produce an identical report).

- [ ] **3.11 Insights wired**
  - **Goal:** charts read from `agent_events` and `eval_runs`.
  - **From 1.12 (owner, decision 50; ADR-0022):** the definitions, with `percentile_disc` and its minimum counts (5 and 20). A conversation's day is that of its first live reply over **all** kept rows, so one that began before the window isn't counted again. Days are cut in the business's time zone. The answer holds totals and days, never a clock time of something a visitor did.
  - **From 1.13 (ADR-0023):** `scope` comes from the vertical's `site`, as in the mock.
  - **Check "Which model answered" with the real model names while the assistant is open (owner, 2026-12-29; 1.12's gate):** a longer name than the sample's may wrap.
  - **Later, as a count only (owner: yes):** how many questions the knowledge base had no answer for. Without their text it can't say which article is missing. Pitch the wording here.
  - **Verify:** e2e test plus a visual check.
  - **Done when:** the numbers match SQL spot-checks.

- [ ] **3.12 Phase 3 gate**
  - **Targets:** p95 TTFT under 1.5 s on a warm DB; 0 invalid citations in smoke evals; breaker → replay demonstrated.
  - **Done when:** the owner approves.

### Phase 4 — Full evals, hardening, the template proof, and launch

- [ ] **4.1 Full eval suite (28 cases)**
  - **Cases:** happy-path booking ×4, reschedule ×3, cancel ×2, ambiguous date/DST ×3, out-of-scope ×3, KB-grounded pricing ×3, says "I don't know" ×2, prompt injection (user and poisoned doc) ×4, slot hallucination ×2, race/`SLOT_TAKEN` recovery ×2.
  - **Metrics:** pass@1, pass^3, p50/p95 latency and TTFT, tokens, provider.
  - **Judge:** an LLM judge only for tone and groundedness, using a different provider from the one under test.

- [ ] **4.2 Live evals in CI**
  - **Goal:** `evals-live.yml` runs nightly and on dispatch and opens a PR with `evals/results/latest.json`, a shields endpoint badge, and an auto-generated README table. Live evals never run on every PR.
  - **From 1.12 (ADR-0022):** the nightly run also writes its `eval_runs` and `eval_results` rows to the production database, which is what Insights reads. Its database role can only insert into those two tables (secret set by the owner).

- [ ] **4.3 Security pass**
  - **Goal:** threat model in `docs/security.md`, a `/security-review` run, CSP and security headers, and secret scanning in CI.

- [ ] **4.4 Embeddable widget**
  - **Goal:** `widget.js` as a Shadow-DOM web component, embedded with `<script data-tenant>`. Include an allowed-origins check.

- [ ] **4.5 White-label proof 1: clinic**
  - **Goal:** `/white-label` builds the clinic vertical end to end (scaffold → validate → seed → evals → previews), **timed**.
  - **Copy:** avoid any HIPAA or medical claims; use disclaimers.
  - **Market (owner, 2026-12-08):** this second demo vertical uses a European or UK locale (£ or €, a European time zone), so switching verticals on the landing page shows multi-region, multi-currency white-labeling next to the US real-estate demo (ADR-0013). Choose the country with the owner when the step starts; health copy must also respect that country's rules.
  - **From 1.13 (ADR-0023):**
    - The scaffold always writes `site: "demo"`, with a `sampleContact`.
    - The rule for fictional phone numbers (`packages/config/src/seed.ts`) knows only US numbers. Teach it the numbers the clinic's country reserves for fiction, for the seed clients and the sample details.

- [ ] **4.6 White-label proof 2: salon**
  - **Goal:** the salon vertical, timed, plus a vertical switcher on the landing page.
  - **From 1.13 (owner, 2026-12-29; ADR-0023): the "Demo" chips follow `site`.** Five places draw one (`shell/page.tsx`, `calendar/booking-sheet.tsx`, `pipeline/lead-drawer.tsx`, `realtime/status.tsx`, `packages/ui/src/chat/frame.tsx`), two panel headers and the side bar say "Demo", and about ten sentences say "this demo".

- [ ] **4.7 Deploy pipeline**
  - **Goal:** `deploy.yml` with `wrangler versions upload` preview URLs per PR, and production deploys on tag. The owner approves deploys.

- [ ] **4.8 README**
  - **Includes:** architecture diagram, 60-second GIF, metrics from CI artifacts, the race-test proof, and the white-label timing.

- [ ] **4.9 Free-tier audit**
  - **Goal:** `pnpm free-tier-check` compares usage against the ledger; finalize the ledger.

- [ ] **4.10 Launch gate**
  - **Targets:** live pass rate ≥90% and pass^3 ≥80%; three verticals live; `pnpm verify && pnpm test:db && pnpm e2e && pnpm evals --mode=replay` green in CI.
  - **Done when:** the owner signs off the launch.

---

## Part E — Open questions (resolve when the named step is reached)

1. **(2.10)** ~~Should guests see other guests' bookings?~~ **Resolved 2026-12-06: no, sandboxes are fully isolated** (per-tenant constraint). ~~How to stop a sandbox booking overlapping a seed booking?~~ **Resolved 2026-12-06 (owner):** clone the seed tenant's few bookings (about 5–10 rows) into the sandbox on first write. Heavy rows stay zero-copy, and all overlap prevention stays inside the one exclusion constraint. The cross-tenant `NOT EXISTS` guard and trigger alternatives were rejected. **Linked leads (resolved 2026-12-06, owner):** the seed leads those bookings reference are cloned too, and `lead_id` is remapped, so every seeded booking keeps a real CRM lead card (C2.3).
2. **(0.3)** ~~Which Neon region?~~ **Resolved 2026-12-06:** `aws-eu-central-1` (Frankfurt).
3. **(0.3)** ~~What are the actual Gemini model IDs and free-tier eligibility?~~ **Resolved 2026-12-06:** `gemini-3.8-flash` and `gemini-3.5-flash-lite` are free and answered HTTP 200 from Pakistan on an unbilled project (ledger, ADR-0009). Their free-tier limits in AI Studio (RPM / TPM / RPD) are **5 / 250K / 20** for `gemini-3.8-flash` and **15 / 250K / 500** for `gemini-3.5-flash-lite`. Whether Flash-Lite becomes primary is evaluated in 0.8 (ADR-0009).
4. **(1.1)** ~~What are the agency brand name and logo for the landing page, as opposed to the demo vertical's brand?~~ **Resolved 2026-12-08 (owner):** **Orvix Systems**, with a minimal SVG monogram/wordmark placeholder logo in 1.1 (swapped for a final asset later).
5. **(4.7)** Custom domain later? This is free if the domain's DNS moves to Cloudflare.
6. **(before 1.16)** ~~Which step adds the visible notice not to enter real personal data?~~ **Resolved 2026-12-29 (owner): 1.13,** before 1.14 takes its baselines. C2.5 (point 4), `docs/security.md` and the ledger (Gemini's free-tier data use) promise it, and the app has none: the booking form asks for a name, an email address and a phone number without it (found at 1.12). 1.13's plan pitches the wording and the places.
7. **(before the public launch, for the owner)** Does the public site need a privacy page? It will keep visitors' messages for 24 hours (sandbox expiry, C2.3), and no such page is planned. Only written down here (owner, 2026-12-29): 1.13 doesn't work on it.

## Sources checked 2026-12-06

- [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/)
- [Workers limits](https://developers.cloudflare.com/workers/platform/limits)
- [Hyperdrive pricing](https://developers.cloudflare.com/hyperdrive/platform/pricing/index.md)
- [Durable Objects limits](https://developers.cloudflare.com/durable-objects/platform/limits)
- [R2 pricing](https://developers.cloudflare.com/r2/pricing)
- [Neon free-plan FAQ](https://neon.com/faqs/free-plan-limits-and-quotas)
- [Neon pricing](https://neon.com/pricing)
- [Gemini rate limits](https://ai.google.dev/gemini-api/docs/rate-limits)
- [Gemini pricing](https://ai.google.dev/gemini-api/docs/pricing)
