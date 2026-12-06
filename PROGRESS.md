# PROGRESS.md — Session Handoff Log

> Read this first in every session (see `CLAUDE.md` → Startup Protocol).
> Update it, and the matching checkbox in `PLAN.md`, before stopping after any step.

## 1. Current Phase & Step

- **Phase:** 0 — Foundations & risk spikes
- **Last completed:** 0.0 Harness & docs initialized. Owner decisions were logged on 2026-12-06 in a docs-only commit (not a plan step).
- **Active step:** none. Waiting for owner approval to start **0.1 Toolchain**.

## 2. Completed Steps

| Step | Date | Commit | Verification | Result |
|---|---|---|---|---|
| 0.0 Harness & docs initialized | 2026-12-06 | `cd4e11c` | `wc -l CLAUDE.md` (<150), `jq . .claude/settings.json`, `node --check .claude/hooks/*.mjs` | PASS |

## 3. Known Decisions / Blockers / Free-Tier Findings

**Owner decisions, finalized 2026-12-06 (before step 0.1):**
1. **Name and repo.** The project is renamed from `relay` to `orvix-ai-crm`. The workspace is `~/Desktop/orvix-ai-crm`, and the public GitHub remote `origin` is `https://github.com/taimooraligill/orvix-ai-crm.git`. The package scope is `@orvix-ai-crm/*`.
2. **Git push rule.** Commit locally after each verified step. `git push` stays ask-first: summarize the diff and check results, then ask before pushing to `origin`. Never push throwaway `spike/` branches.
3. **Git author.** "Taimoor Ali" with the GitHub noreply email is confirmed for this public repo.
4. **Guest isolation (step 2.10, resolved).** Guests never see other guests' bookings, not even as anonymous busy blocks. The exclusion constraint is scoped to `(tenant_id, resource_id, during)`, so a visitor sees seed busy slots plus their own bookings, with zero cross-visitor contention (`PLAN.md` C2.3, ADR-0003 revision).
   - **Follow-up at 2.10:** a per-tenant constraint doesn't block a sandbox booking that overlaps a *seed* booking. A DB-level guard is proposed (`PLAN.md` Part E, question 1) and needs the owner's confirmation then.

**Decisions** (full list in `PLAN.md` Part A and `docs/adr/`):
- Hosting is Cloudflare Workers on `*.workers.dev`, with a public GitHub repo. Vercel Hobby was rejected because its terms are non-commercial only (ADR-0007).
- Real estate is the flagship vertical. Auth is guest sessions plus GitHub OAuth for the owner, with no passwords.
- Guest sandboxes use zero-copy inheritance from the seed tenant. Seed vectors are never cloned.
- `catalog_items` table for structured listings, synced into RAG.
- Visual baselines: 390×844 and 1440×900 in the light theme, plus smoke checks for tablet and dark mode.

**Environment findings (2026-12-06):**
- Node v22.14.0 and git are present. `jq` is present.
- **pnpm is NOT installed.** Step 0.1 enables it via corepack.
- The local git identity is configured globally. Commits use it as-is.

**Unverified items** (must be verified in step 0.3 or by a spike, not assumed):
- Gemini model IDs (`gemini-4-hydrogen` and `gemini-3.8-flash` from the brief are unverified), free-tier RPM/RPD, and region eligibility.
- Whether R2 requires a payment method.
- Whether Durable Objects (SQLite), Hyperdrive, and the Rate Limiting binding activate with no card.
- Better Auth anonymous-session CPU time on Workers Free.
- Workers AI free neuron allowance and bge-m3 dimensions and cost.
- Groq free-tier limits.

**Blockers:** none.

## 4. Exact Next Step

**0.1 Toolchain** (`PLAN.md` Phase 0):
1. Run `corepack enable` and confirm `pnpm -v`.
2. Create the root `package.json` (name `orvix-ai-crm`, scripts `verify`, `verify:fast`, `lint`, `typecheck`, `test`), `pnpm-workspace.yaml`, `turbo.json`, `biome.json`, `tsconfig.base.json`, `.nvmrc`, and `.editorconfig`.
3. Resolve every dependency version with `pnpm view <pkg> version`. Never invent a version.
4. Verify with `pnpm install && pnpm biome check .`
5. Update `PLAN.md` and this file, commit, and **stop**.

Before starting, follow the `CLAUDE.md` Proactive Senior Partner rule: check current Biome, Turborepo, and pnpm best practices with web search, and raise any "Recommended Upgrade".
