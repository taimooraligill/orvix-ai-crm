# PROGRESS.md — Session Handoff Log

> Read this first in every session (see `CLAUDE.md` → Startup Protocol).
> Update it, and the matching checkbox in `PLAN.md`, before stopping after any step.

## 1. Current Phase & Step

- **Phase:** 0 — Foundations & risk spikes
- **Last completed:** 0.3 Accounts and free-tier verification (2026-12-06)
- **Active step:** none. Waiting for owner approval to start **0.4 Hello Worker**.

## 2. Completed Steps

| Step | Date | Commit | Verification | Result |
|---|---|---|---|---|
| 0.0 Harness & docs initialized | 2026-12-06 | `cd4e11c` | `wc -l CLAUDE.md` (<150), `jq . .claude/settings.json`, `node --check .claude/hooks/*.mjs` | PASS |
| (decision log, not a step) | 2026-12-06 | `d401564` (pushed) | docs only | — |
| 0.1 Toolchain | 2026-12-06 | `d29f6fe` (pushed) | `corepack enable && pnpm -v && pnpm install && pnpm biome check .`. pnpm 10.34.9; lockfile up to date; Biome checked 9 files, no errors; exit 0. Also `pnpm lint/typecheck/test/verify/verify:fast` all exit 0 (0 turbo tasks, because no packages exist yet). | PASS |
| (decision log, not a step) | 2026-12-06 | `73c6997` | docs only: linked seed leads are cloned with seed bookings | — |
| 0.2 Package skeletons | 2026-12-06 | `d58df99` (pushed) | TS 7 compatibility test in the scratch folder: all checks passed (ADR-0008). `pnpm verify`: Biome clean; Turborepo **14 successful, 14 total** (7 packages × `typecheck` + `test`). The second run was fully cached, 14 of 14. `pnpm verify:fast` exits 0. Root `vitest run`: 7 files, 7 tests passed. Negative tests: a type error gives `TS2322` or `TS2345`, and `process` in `core` gives `TS2591`. | PASS |
| 0.3 Accounts and free-tier verification | 2026-12-06 | the commit with `Step: 0.3` in its body | Owner activated Cloudflare, Neon, AI Studio and Groq with **no card** (R2 needs a card, so `BLOCKER`). Test calls: Gemini HTTP 200 on both Flash models; Groq HTTP 200 with 1,000 RPD in the headers. Ledger rule check: 0 `PENDING-OWNER` rows; every row is `VERIFIED`/`BLOCKER`, names a step `→ 0.x`, or is marked final terms text. `pnpm verify` green. | PASS |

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

**Pending owner action first:** confirm pushing the step 0.3 commit to `origin/main`.

**Scheduled re-check:** on or after **2026-12-14**, re-run the Groq header test (`x-ratelimit-limit-requests` on `openai/gpt-oss-20b`) and check the console for the reported 100-RPD cut. Update the ledger and ADR-0009.

**0.4 Hello Worker** (`PLAN.md` Phase 0):
1. Before starting, research current Hono, `@cloudflare/vite-plugin` **v1**, Wrangler and Vite 8 practice, and raise any "Recommended Upgrade".
2. In `apps/platform`, create `wrangler.jsonc`, `vite.config.ts`, `index.html`, `src/worker/index.ts` (Hono, `GET /api/health` → `{ok:true}`) and `src/client/main.tsx`. Pin the plugin to the v1 line, resolving every version with `pnpm view` (2-day release-age rule).
3. Add `typecheck`/`build` scripts to `apps/platform`, and add `"apps/*"` to the root `vitest.config.ts` if there are tests.
4. **Verify:** `pnpm --filter @orvix-ai-crm/platform build`. Then deploy, **asking the owner first** (the owner runs `wrangler login` interactively if needed). Then `curl -s https://<name>.taimoorali.workers.dev/api/health`.
5. Update the ledger (static assets → 0.4 row), `PLAN.md`, and this file. Commit, ask about pushing, and **stop**.
