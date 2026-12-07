# PROGRESS.md — Session Handoff Log

> Read this first in every session (see `CLAUDE.md` → Startup Protocol).
> Update it, and the matching checkbox in `PLAN.md`, before stopping after any step.

## 1. Current Phase & Step

- **Phase:** 0 — Foundations & risk spikes
- **Last completed:** 0.6 Spike A: auth CPU (2026-12-07; **pass at the boundary**, owner-accepted; ADR-0005). 0.7 ran before it. Live app: https://orvix-ai-crm.taimoorali.workers.dev
- **Active step:** **0.8 Spike C: LLM tool call with approval**, in progress. Built and dry-run on `spike/phase0` (`f3c7822`); the pre-use docs commit is on `main`. Waiting for the owner's OK to run `pnpm deploy:spike-ai`.

## 2. Completed Steps

| Step | Date | Commit | Verification | Result |
|---|---|---|---|---|
| 0.0 Harness & docs initialized | 2026-12-06 | `cd4e11c` | `wc -l CLAUDE.md` (<150), `jq . .claude/settings.json`, `node --check .claude/hooks/*.mjs` | PASS |
| (decision log, not a step) | 2026-12-06 | `d401564` (pushed) | docs only | — |
| 0.1 Toolchain | 2026-12-06 | `d29f6fe` (pushed) | `corepack enable && pnpm -v && pnpm install && pnpm biome check .`. pnpm 10.34.9; lockfile up to date; Biome checked 9 files, no errors; exit 0. Also `pnpm lint/typecheck/test/verify/verify:fast` all exit 0 (0 turbo tasks, because no packages exist yet). | PASS |
| (decision log, not a step) | 2026-12-06 | `73c6997` | docs only: linked seed leads are cloned with seed bookings | — |
| 0.2 Package skeletons | 2026-12-06 | `d58df99` (pushed) | TS 7 compatibility test in the scratch folder: all checks passed (ADR-0008). `pnpm verify`: Biome clean; Turborepo **14 successful, 14 total** (7 packages × `typecheck` + `test`). The second run was fully cached, 14 of 14. `pnpm verify:fast` exits 0. Root `vitest run`: 7 files, 7 tests passed. Negative tests: a type error gives `TS2322` or `TS2345`, and `process` in `core` gives `TS2591`. | PASS |
| 0.3 Accounts and free-tier verification | 2026-12-06 | `74d6f42` (pushed) | Owner activated Cloudflare, Neon, AI Studio and Groq with **no card** (R2 needs a card, so `BLOCKER`). Test calls: Gemini HTTP 200 on both Flash models; Groq HTTP 200 with 1,000 RPD in the headers. Ledger rule check: 0 `PENDING-OWNER` rows; every row is `VERIFIED`/`BLOCKER`, names a step `→ 0.x`, or is marked final terms text. `pnpm verify` green. | PASS |
| 0.4 Hello Worker | 2026-12-06 | `ddc0f30` (pushed) | `pnpm verify`: 17 of 17 tasks (incl. `cf-typegen`). Planted type errors caught in the worker and client (`TS2322`). `pnpm --filter @orvix-ai-crm/platform build` OK. Local `vite preview` and **live** checks: `/api/health` 200 JSON `{"ok":true}`; `/` and `/app/pipeline` 200 HTML (SPA); `/api/nope` 404 JSON, even with navigation headers. `pnpm deploy:platform` → version `5b30dabc-fbd9-44ab-a5a2-bec8b5f718ce`, startup 1 ms, upload 61.28 KiB (16.61 KiB gzip). | PASS |
| 0.5 CI | 2026-12-06 | `8e3c1a7` + `e3a5531` (pushed) | `gh run watch 47693334830` ✓ (job `verify` in 25 s). `gh run list --workflow CI --limit 1` shows `completed success`. CI log: Node v22.23.5, pnpm v10.34.9, Biome 52 files clean, turbo 17 of 17 tasks, `cf-typegen` OK offline, `.turbo` and pnpm-store caches saved. Dependabot run `47693339939` succeeded; the `cooldown` default-days 3 was accepted; 0 update PRs (all actions current). | PASS |
| 0.7 Spike B: Hyperdrive + exclusion constraint | 2026-12-07 | spike code: `d0c5847`, `79642fb` on the local `spike/phase0` (never pushed); results: `e06598c` (pushed) | Worker `orvix-spike-db` (version `3de54668`) through Hyperdrive `325df803…` (cache off) to Neon `spike-phase0` as `hyperdrive_user`, with **no compat flags**. For **both** postgres.js 3.4.10 and 4.2.0: `/ok` → `ok`; `/excl` → `23P01`; `/tenant-iso` → both inserted; `/tx` → `tx ok` (commit visible, rollback undone); 10-way race → 1 booked, 9 `23P01`. `wrangler tail`: 42 events, all `ok`, 0 exceptions; CPU p50 3, p95 8, max 14 ms (v3 max 7). `pnpm verify` green (19/19 on the spike branch; 17/17 on main). | PASS |
| 0.6 Spike A: auth CPU | 2026-12-07 | spike code: `c00d244` (iteration 1), `66d9dbc` (iteration 2) on the local `spike/phase0` (never pushed); results: the `main` docs commit with `Step: 0.6` | Worker `orvix-spike-auth` (`better-auth/minimal` 1.7.29, Drizzle, postgres.js 3.4.10, Hyperdrive cache off). **Iteration 1** (instance per request): anonymous sign-in p50 8 / p95 **11** / max 13 ms. Session without cache 7/9 ms; with cookie cache 3/7 ms at 60 ms client latency (vs 1.2 s). Email sign-up about 102 ms CPU; email sign-in killed 12/20 with **Error 1102**. **Iteration 2** (isolate singleton + `AsyncLocalStorage`): anonymous sign-in p50 **7** / p95 **10** / max 10 ms; session without cache 6/7 ms; building a fresh `betterAuth()` costs 1/2 ms; cold first request 15–25 ms. 5-way concurrent ALS isolation passed (5/5 IDs, 5 distinct users). No sign-in killed in more than 100 requests. Bundle 310.66 KiB gzip (`/minimal`) vs 417.15 KiB (full). `pnpm verify` 21/21 (spike branch). | PASS (boundary; owner-accepted) |

## 3. Known Decisions / Blockers / Free-Tier Findings

**Owner decisions, finalized 2026-12-06:**
1. **Name and repo.** The project is renamed from `relay` to `orvix-ai-crm`. The workspace is `~/Desktop/orvix-ai-crm`, and the public GitHub remote `origin` is `https://github.com/taimooraligill/orvix-ai-crm.git`. The package scope is `@orvix-ai-crm/*`.
2. **Git push rule.** Commit locally after each verified step. `git push` stays ask-first: summarize the diff and check results, then ask before pushing to `origin`. Never push throwaway `spike/` branches.
3. **Git author.** "Taimoor Ali" with the GitHub noreply email is confirmed for this public repo.
4. **Guest isolation (step 2.10, resolved).** Guests never see other guests' bookings, not even as anonymous busy blocks. The exclusion constraint is scoped to `(tenant_id, resource_id, during)`, so there is zero cross-visitor contention (`PLAN.md` C2.3, ADR-0003).
   - **Seed-overlap resolution:** the seed tenant's few bookings (about 5–10 rows) are cloned into the sandbox on first write. All overlap prevention then stays inside the single exclusion constraint, and guests can reschedule or cancel seeded bookings. Heavy rows stay zero-copy.
   - **Linked leads (decided 2026-12-06):** the seed leads those bookings link to are cloned too, with `lead_id` remapped, so every seeded booking stays tied to a real CRM lead card. Documents, chunks, and catalog items stay zero-copy.
5. **Toolchain (step 0.1, ADR-0008).**
   - Stay on **Node 22** (`.nvmrc` = `22`, `engines` = `>=22.14`); Node 24 was declined.
   - **pnpm 10.34.9** is pinned with its hash in `packageManager`; corepack is only the bootstrap.
   - **pnpm supply chain:** `allowBuilds` (`esbuild`, `workerd`), `strictDepBuilds: true`, `minimumReleaseAge: 2880` (2 days).
   - **Biome v2:** one root config. Markdown is excluded.
   - **Turborepo:** root scripts only call `turbo run`.
6. **Package layout (step 0.2, ADR-0008).**
   - **TypeScript 7.0.2:** the owner's rule ("use 7 if Vite, Vitest, `wrangler types`, and drizzle-kit all work cleanly") was met.
   - **pnpm catalogs:** `typescript`, `vitest`, and `@types/node` 22.20.7.
   - **Just-in-time internal packages:** `exports` points at `./src/index.ts`, `tsc -b` runs with `noEmit`, and there is no build step.
   - **Ambient types:** `core`, `contracts`, `ai`, and `ui` have `types: []`; only `db`, `config`, and `evals` get Node types.
   - **Standalone Node scripts** will run via `tsx`.
   - **Step 0.4** pins `@cloudflare/vite-plugin` v1.
7. **Step 0.3 decisions (2026-12-06; ADR-0009, ADR-0001, ADR-0002):**
   - **R1, LLM chain:** `gemini-3.8-flash` → `gemini-3.5-flash-lite` → Groq `openai/gpt-oss-120b` → `openai/gpt-oss-20b` → Workers AI `@cf/zai-org/glm-4.7-flash` → Replay. Set a low thinking level on `gemini-3.8-flash` (it spent 93 thought tokens on a one-word prompt); the parameter name is confirmed in 0.8.
   - **R2, Europe:** EEA, CH and UK visitors (by `request.cf.country`) skip the Gemini free tier and use `LLM_CHAIN_GEO_RESTRICTED`.
   - **R3, bundle size:** platform limits are 64 MiB uncompressed and 1 s startup, with no compressed limit. We keep 3 MiB compressed as our own budget, and 0.11 checks both.
   - **R4, Neon region:** `aws-eu-central-1` (Frankfurt).
   - **R2 object storage** requires a card, so it's a `BLOCKER` and dropped (confirmed in the dashboard).
   - **Env var names (owner confirmed):** `LLM_CHAIN` and `LLM_CHAIN_GEO_RESTRICTED` replace the earlier `LLM_PRIMARY`, `LLM_FALLBACK` and `LLM_LAST_RESORT` (`docs/env.md`).
   - **Ledger verify rule (owner approved):** spike-dependent rows may stay `DOC-REPORTED`/`UNVERIFIED` if they name the verifying step (`→ 0.x`). Terms, policy and pricing rows are final with a dated source.

8. **Step 0.4 (2026-12-06; ADR-0001):**
   - **Stack:** Cloudflare Vite plugin **1.72.1 (v1)**, Wrangler 4.171.0, Vite 8.4.1 (`vite` added to the catalog), `@vitejs/plugin-react` 6.3.1, Hono 4.13.23, React 19.3.1.
   - **Routing:** SPA fallback plus `run_worker_first: ["/api/*"]`; unknown API paths get a JSON 404.
   - **Generated types:** `worker-configuration.d.ts` comes from the turbo `cf-typegen` task (`wrangler types --env-interface CloudflareBindings`), runs before `typecheck`, and is git- and Biome-ignored.
   - **Typecheck:** `tsc -b` over three tsconfigs (worker, client, node) works with `noEmit`.
   - **Deploys:** only via `pnpm deploy:platform` (fresh `vite build && wrangler deploy`; hits the ask rule).
   - **Deferred:** the health Zod contract (to 1.3) and the `nodejs_compat` flag (to 0.7).
   - **Cloudflare account:** a single account (`wrangler whoami`), so no `account_id` override. The owner logged in with `wrangler login` in their own terminal.

9. **Step 0.5 (2026-12-06):** the CI workflow uses SHA-pinned actions (checkout v7.0.1, setup-node v7.2.0, pnpm/action-setup v6.1.1, cache v6.1.0), read-only permissions, PR-only cancellation, and `.turbo` plus pnpm-store caches. Dependabot updates `github-actions` weekly with a 3-day cooldown. No Turborepo remote cache.

10. **Step 0.7 (2026-12-07; ADR-0002, ADR-0003):**
    - **Order:** 0.7 ran before 0.6 (owner), so auth CPU is measured on the real Hyperdrive + postgres.js path.
    - **Driver:** postgres.js **3.4.10** (v4 passed too, but Drizzle and Cloudflare document v3; revisit v4 later).
    - **No `nodejs_compat` flag** (default-on since the 2026-08-04 date).
    - **Two Hyperdrive configs in production** (cached plus `HYPERDRIVE_CACHE_DISABLED`).
    - **App role:** created in SQL (`CREATE ROLE … WITH LOGIN`, so no `neon_superuser`) with DML-only grants. The owner role runs DDL.
    - **Hyperdrive configs:** created in the dashboard (no password in shell history), with the direct connection string, `sslmode=require` and no `channel_binding`.
    - **Latency finding:** about 300 ms per round trip (PK → Frankfurt), so keep DB round trips per request low and evaluate Smart Placement later.
    - **Spike endpoints** use fresh random UUIDs per test instead of a `/reset` endpoint.

11. **Step 0.6 (2026-12-07; ADR-0005, ADR-0002):**
    - **Option 1 accepted:** pass at the boundary, with a re-measure gate in 2.9.
    - **Fallback:** custom signed-cookie guest sessions if `exceededCpu` ever appears.
    - **Pattern for 2.9:** `better-auth/minimal` built once per isolate; per-request `{sql, db, tasks}` in `AsyncLocalStorage` with a proxy `db`; `backgroundTasks` go to the request's tasks, and the client closes after `allSettled`; `fetch_types: false`; cache-disabled Hyperdrive; cookie cache compact for 5 minutes.
    - **Stay passwordless** (scrypt about 100 ms gets Error 1102).
    - **Step 2.1 schema notes:** `timestamptz`, `user.is_anonymous NOT NULL`, and indexes on `account(provider_id, account_id)` and `session(expires_at)`.

12. **Step 0.8 (2026-12-07, in progress; PLAN step 0.8, ADR-0001, ADR-0009):**
    - **Upgrades U1–U5 approved:**
      - U1: call-level `toolApproval`, plus a system-prompt rule not to retry a denied booking.
      - U2: `experimental_toolApprovalSecret`. It doesn't stop replay, so write tools stay idempotent.
      - U3: registry, `maxRetries: 0`, `firstChunkMs`, commit at the first chunk.
      - U4: pass bar ≥14/15 and p50 TTFT ≤1.5 s.
      - U5: path token, and the Worker is deleted at the end of 0.8.
    - **Workers AI adapter:** `createAI` (`agents` 0.35.0, `collectLog: false`) replaces the deprecated `workers-ai-provider`. It routes through the auto-created AI Gateway `default` (ledger row added before use).
    - **Versions (2-day rule):** `ai` 7.1.1, `@ai-sdk/google` 4.0.133, `@ai-sdk/groq` 4.0.91, `agents` 0.35.0, `zod` 4.6.7, wrangler 4.171.0.
    - **Out of scope:** `google.interactions()`; the chain uses `google(id)`.
    - **Run order:** Flash-Lite, Groq and Workers AI first. Confirm the driver and tail capture before spending `gemini-3.8-flash` RPD (about 12 of 20).
    - **Router finding:** the first draft failed over on any error, which would have turned a forged approval into Replay. The spike now fails over only on ADR-0009 triggers; other errors are terminal.
    - **Dry run:** 2,135.18 KiB / gzip 382.98 KiB, unminified (Wrangler's default). Minified: 1,160.93 KiB / gzip 285.63 KiB. Largest parts: `ai`, `zod`, `@ai-sdk/google`, `@ai-sdk/gateway` (pulled in by `ai`), `agents`.

**Decisions** (full list in `PLAN.md` Part A and `docs/adr/`):
- Hosting is Cloudflare Workers on `*.workers.dev`, with a public GitHub repo. Vercel Hobby was rejected because its terms are non-commercial only (ADR-0007).
- Real estate is the flagship vertical. Auth is guest sessions plus GitHub OAuth for the owner, with no passwords.
- Guest sandboxes use zero-copy inheritance from the seed tenant. Seed vectors are never cloned. Seed bookings and their linked leads are the only clones.
- `catalog_items` table for structured listings, synced into RAG.
- Visual baselines: 390×844 and 1440×900 in the light theme, plus smoke checks for tablet and dark mode.

**Environment findings (2026-12-06):**
- Node v22.14.0 (in `~/.local/node/bin`), git, and `jq` are present.
- **pnpm:** `corepack enable` was run, and its shims are in `~/.local/node/bin`. pnpm resolves to 10.34.9 from `packageManager`.
- **Corepack is 0.31.0** (bundled with Node 22.14). It **cannot launch pnpm 12.x**, which ships as a native binary and fails with `Cannot find module …/pnpm/12.26.0/bin/pnpm.cjs`. Moving to pnpm 12 needs a corepack upgrade (0.37.0 is current) and the owner's approval.
- Set `COREPACK_ENABLE_DOWNLOAD_PROMPT=0` for non-interactive runs.
- **Versions pinned at 0.1:** `@biomejs/biome` 2.6.10 and `turbo` 2.11.13. turbo 2.11.14 was published 2026-12-06, which is inside the 2-day `minimumReleaseAge`.
- **Versions pinned at 0.2 (catalog):** `typescript` 7.0.2, `vitest` 5.1.2, `@types/node` 22.20.7.
- **Versions tested in the 0.2 compatibility test, not yet installed in the repo:**
  - vite 8.4.1 and wrangler 4.171.0;
  - `@cloudflare/vite-plugin` 1.72.0 (1.72.1, published 2026-12-04, was inside the release-age window);
  - drizzle-kit 0.31.11 and drizzle-orm 0.45.4;
  - tsx 4.23.15.
  Re-resolve each with `pnpm view` when its step installs it.
- drizzle-kit 0.31.11 pulls in deprecated sub-dependencies (`@esbuild-kit/*`). Recheck at step 2.1.
- The local git identity is configured globally. Commits use it as-is.
- **CI vs local Node:** CI resolves `.nvmrc` `22` to the newest patch (v22.23.5 on 2026-12-06); local is v22.14.0. Both satisfy `engines >=22.14`.
- **Throwaway spike resources (torn down in 0.12):**
  - Workers `orvix-spike-db` (https://orvix-spike-db.taimoorali.workers.dev) and `orvix-spike-auth` (https://orvix-spike-auth.taimoorali.workers.dev, which has the spike-only `BETTER_AUTH_SECRET`);
  - Hyperdrive config `orvix-spike-phase0` (`325df80376d34ee29e5c19120ac18023`, cache off);
  - Neon branch `spike-phase0` (auto-deletes 2026-12-25) with role `hyperdrive_user`, plus Better Auth tables (`user`, `session`, `account`, `verification`) holding spike rows;
  - git branch `spike/phase0` (local only, **never push**).
- **Shell gotchas (learned the hard way):**
  - `pkill -f "<pattern>"` kills its own shell when the shell's command line contains the pattern. Stop background processes by PID.
  - Killing the `pnpm exec wrangler tail` wrapper PID leaves its `wrangler` node children running. Check with `pgrep -af wrangler` and stop them by PID.
  - A bare `wait` also waits on a background `wrangler tail` (it hangs). Wait on explicit PIDs (`wait "${pids[@]}"`).
  - In bash, `local a=$1 b=$a` expands `$a` before assigning it. Declare locals separately.
  - Chain commits with `&&` after `pnpm verify` (a `;` once committed past a failed verify, on the spike branch).
  - `wrangler tail` samples fast bursts. Space requests about 0.6–0.8 s apart for full capture.
  - `pnpm` in a folder with no `package.json` falls back to pnpm 12 via corepack (broken). Use `npm view` there.
  - The secret-guard hook blocks any Bash command containing the literal secret-upload phrase, even inside doc text. Write docs with the Write tool, or rephrase.
- **pnpm `strictDepBuilds` quirk (0.8):** after an install fails on an unreviewed build script, adding `allowBuilds: { pkg: false }` isn't enough. pnpm keeps re-reporting the stale `ignoredBuilds` entry in `node_modules/.modules.yaml`, even with `--force`.
  - A fresh install honours `false` (tested in a scratch workspace).
  - Fix: remove that one stale entry from the generated `.modules.yaml`, then `pnpm install`.
  - On the spike branch, `core-js-pure` (a funding-banner postinstall, via `agents → mimetext`) is denied this way. `main` will need the same entry when 3.1 adds `agents`.
- **pnpm/action-setup v6.1.1 warning in CI:** `Detected a pnpm v10 installation layout at PNPM_HOME… pnpm v11 expects bins in PNPM_HOME/bin`. It's harmless, since pnpm v10.34.9 ran correctly. Revisit if we move to pnpm ≥ 11.

**Verified in 0.3 (2026-12-06), details in `docs/free-tier-ledger.md`:**
- **Cloudflare:** existing free account with no card, subdomain `taimoorali.workers.dev`. Workers AI, Hyperdrive and Turnstile open with no card prompt. R2 requires a card (`BLOCKER`).
- **Neon:** no card. PG 18.7, pgvector 0.8.7 with iterative scans, btree_gist 1.8, region `aws-eu-central-1`.
- **Gemini:** both Flash models return HTTP 200 from an unbilled project with a Pakistan IP.
- **Groq:** `gpt-oss-20b` returns HTTP 200; headers show 1,000 RPD and 8K TPM, so the Dec 14 cut isn't applied yet. No card at signup (Free Personal org). Console: `gpt-oss-120b`, `gpt-oss-20b` and `qwen3.8-27b` are each 30 RPM / 1K RPD / 8K TPM / 200K TPD.
- **Gemini free-tier limits (RPM / TPM / RPD):** `gemini-3.8-flash` 5 / 250K / **20**; `gemini-3.5-flash-lite` 15 / 250K / **500**; `gemini-4-hydrogen` 5 / 250K / 20. ADR-0009 now has an open evaluation in 0.8 on making Flash-Lite primary.

**Unverified items** (verify in the named step or spike, don't assume):
- Groq's Dec 14 cut (third-party reports: 10 RPM / 100 RPD per model). No console banner as of 2026-12-06. Re-check the headers **on or after 2026-12-14**.
- Whether Durable Objects (SQLite) and the Rate Limiting binding activate on Free with no card (0.10). Hyperdrive opens with no card prompt; binding use is tested in 0.7.
- Tool calling on `@cf/zai-org/glm-4.7-flash` and the Groq models, plus the Gemini low-thinking parameter (0.8).
- bge-m3 output dimensions (not on the model page; 0.9).
- Better Auth anonymous-session CPU time on Workers Free.
- Workers AI free neuron allowance and bge-m3 dimensions and cost.
- Groq free-tier limits.
- pnpm 10's end-of-life date. A third-party tracker says about 2027-04-30; pnpm hasn't confirmed it.

**Blockers:** none.

## 4. Exact Next Step

**The 0.6 push is done:** `main` was level with `origin/main` at `2140d48` on 2026-12-07. The 0.8 docs commits are local and need an ask before pushing.

**Scheduled re-check:** on or after **2026-12-14**, re-run the Groq header test (`x-ratelimit-limit-requests` on `openai/gpt-oss-20b`) and check the console for the reported 100-RPD cut. Update the ledger and ADR-0009.

**0.8 Spike C, continuing** (`spike/phase0`, never pushed):
1. **Owner OK, then `pnpm deploy:spike-ai`** from `spike/phase0`. Record the startup time and the upload size.
2. **Owner uploads three secrets** to the `orvix-spike-ai` Worker from their own terminal (in `spikes/ai`): `GEMINI_API_KEY`, `GROQ_API_KEY`, `TOOL_APPROVAL_SECRET` (`openssl rand -base64 32`). Check with `GET /<SPIKE_PATH_TOKEN>/health`, which shows booleans only.
3. **Checks before any spend:**
   - `GET /selftest`: a forged or garbage slot token is rejected, a good one books, and a repeat with the same call ID is an idempotent replay;
   - `wrangler tail --format json` captures events;
   - one Flash-Lite `approve` trial passes end to end.
4. **Matrix with `spikes/ai/scripts/scenario.mjs`**, cheapest first:
   - Flash-Lite `low` ×15 and default ×5 (gap ≥12 s for 15 RPM);
   - Groq 120b ×10 and 20b ×10;
   - GLM ×10, then Gemini 3.8 Flash `low` ×4 (gap ≥36 s for 5 RPM);
   - `deny` ×2, `tamper` ×2 (single-hop chain), `xprov` Groq → Flash-Lite ×2;
   - `probe` with `fail=` (429, 500, net, ttft, all → Replay) and `country=DE`.
   - The owner checks the AI Gateway dashboard after the first GLM call (no-card row).
5. **Record on `main`:** CPU p50/p95/max per model (tail), TTFT, pass counts, the U4 decision for the owner, and the API names (ledger, ADR-0001, ADR-0009). Tick 0.8, commit, ask to delete the Worker (U5) and to push, then **stop**.
