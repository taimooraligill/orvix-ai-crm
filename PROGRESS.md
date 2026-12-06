# PROGRESS.md — Session Handoff Log

> Read this first in every session (see `CLAUDE.md` → Startup Protocol).
> Update it, and the matching checkbox in `PLAN.md`, before stopping after any step.

## 1. Current Phase & Step

- **Phase:** 0 — Foundations & risk spikes
- **Last completed:** 0.2 Package skeletons (2026-12-06)
- **Active step:** none. Waiting for owner approval to start **0.3 Accounts and free-tier verification** (owner-assisted).

## 2. Completed Steps

| Step | Date | Commit | Verification | Result |
|---|---|---|---|---|
| 0.0 Harness & docs initialized | 2026-12-06 | `cd4e11c` | `wc -l CLAUDE.md` (<150), `jq . .claude/settings.json`, `node --check .claude/hooks/*.mjs` | PASS |
| (decision log, not a step) | 2026-12-06 | `d401564` (pushed) | docs only | — |
| 0.1 Toolchain | 2026-12-06 | `d29f6fe` (pushed) | `corepack enable && pnpm -v && pnpm install && pnpm biome check .`. pnpm 10.34.9; lockfile up to date; Biome checked 9 files, no errors; exit 0. Also `pnpm lint/typecheck/test/verify/verify:fast` all exit 0 (0 turbo tasks, because no packages exist yet). | PASS |
| (decision log, not a step) | 2026-12-06 | `73c6997` | docs only: linked seed leads are cloned with seed bookings | — |
| 0.2 Package skeletons | 2026-12-06 | the commit with `Step: 0.2` in its body | TS 7 compatibility test in the scratch folder: all checks passed (ADR-0008). `pnpm verify`: Biome clean; Turborepo **14 successful, 14 total** (7 packages × `typecheck` + `test`). The second run was fully cached, 14 of 14. `pnpm verify:fast` exits 0. Root `vitest run`: 7 files, 7 tests passed. Negative tests: a type error gives `TS2322` or `TS2345`, and `process` in `core` gives `TS2591`. | PASS |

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

**Unverified items** (must be verified in step 0.3 or by a spike, not assumed):
- Gemini model IDs (`gemini-4-hydrogen` and `gemini-3.8-flash` from the brief are unverified), free-tier RPM/RPD, and region eligibility.
- Whether R2 requires a payment method.
- Whether Durable Objects (SQLite), Hyperdrive, and the Rate Limiting binding activate with no card.
- Better Auth anonymous-session CPU time on Workers Free.
- Workers AI free neuron allowance and bge-m3 dimensions and cost.
- Groq free-tier limits.
- pnpm 10's end-of-life date. A third-party tracker says about 2027-04-30; pnpm hasn't confirmed it.

**Blockers:** none.

## 4. Exact Next Step

**Pending owner action first:** confirm pushing `73c6997` and the step 0.2 commit to `origin/main`.

**0.3 Accounts and free-tier verification** (`PLAN.md` Phase 0; owner-assisted):
1. Before starting, research the current free-tier pages for each service (Proactive Senior Partner rule) and propose the ledger rows.
2. With the owner, confirm that each service activates **with no payment method**:
   - a Cloudflare account;
   - a Neon project (pick the region; Part E question 2);
   - a Google AI Studio key (actual Gemini model IDs and region eligibility; Part E question 3);
   - a Groq key.
   The GitHub repo already exists.
3. The owner adds secrets themselves (`! wrangler secret put …`). Claude never handles secret values.
4. **Files:** `docs/free-tier-ledger.md`, `.dev.vars.example` (names only), and `docs/env.md`.
5. **Verify:** every ledger row is `VERIFIED` with a date, or flagged `BLOCKER`. Then update `PLAN.md` and this file, commit, ask about pushing, and **stop**.
