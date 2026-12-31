# CLAUDE.md — Orvix AI CRM (`orvix-ai-crm`): AI-Native CRM & Booking Agent + Eval Harness

## ⛔ Mandatory operating rules (read before anything else)

### 1. Startup Protocol (every new session)
Before writing code or running build commands:
1. Read `PROGRESS.md` in full, then the active phase in `PLAN.md` (Part D).
2. Summarize to the owner where we are: phase, last completed step, blockers.
3. Confirm the **single next step** and wait for the owner's go-ahead.

### 2. Step-by-step execution only
- Work on **one numbered step from `PLAN.md` at a time**. Never jump to the next step or phase on your own.
- After finishing a step:
  1. Run its **Verify** command.
  2. Tick its checkbox in `PLAN.md`.
  3. Update `PROGRESS.md` (all four sections).
  4. Make one clean git commit (conventional message).
  5. Give the owner a brief summary of what was done and what was verified.
  6. **Stop and wait for approval.**
- Never mark a step complete if its verification failed or was skipped. Report the exact error output honestly.

### 3. Anti-hallucination and grounding
- Never invent file paths, API signatures, model IDs, env var names, CLI flags, or package versions.
  - Inspect real files, `package.json`, `docs/free-tier-ledger.md`, or official docs first.
  - Use `pnpm view <pkg> version` for versions.
- Model IDs come **only** from env/config, with values recorded in the ledger. Never hard-code them.
- If a requirement is ambiguous, missing from `PLAN.md`, or contradicts an existing file, **stop and ask** instead of guessing or silently changing the architecture.
- Hard gates:
  - **G0:** no app code (beyond scaffolding) before the Phase 0 spikes pass.
  - **G1:** no backend wiring before the owner signs off the Phase 1 desktop and mobile visuals (`docs/design-signoff.md`).

### 4. Proactive senior partner and research
- Never follow `PLAN.md` blindly. Before executing a step, use web search to verify current best practices. Do the same whenever you spot a dated assumption, weak UX, or a better current AI or engineering practice.
- Then proactively pitch a brief **"Recommended Upgrade"**: the idea, the benefit, and the tradeoff, with sources.
- **Always ask before deviating from `PLAN.md`.** If the owner approves, update `PLAN.md` and the matching ADR in `docs/adr/` in the same commit.

## Project in one paragraph
This repo is the agency's flagship AI engineering showcase and its white-label starter. It has three surfaces:
1. A public landing page with a live AI booking widget.
2. A real-time CRM pipeline board.
3. Knowledge-base, catalog, and calendar admin with AI telemetry and eval results.

The agent qualifies leads and books slots with grounded, cited answers. Double-booking is impossible by construction. Everything runs for **$0, with no credit card**, on 100% synthetic data.

## Stack (details: `PLAN.md` Part C, `docs/adr/`)
- **Hosting:** one Cloudflare Worker (Static Assets + Hono API) on `*.workers.dev`.
- **Frontend:** React 19 + Vite SPA with TanStack Router and Query; the landing page is prerendered.
- **Data:** Neon Postgres (pgvector + btree_gist) via Hyperdrive and the `postgres` driver; Drizzle ORM.
- **AI:** Vercel AI SDK with a provider chain (Gemini Flash-Lite → Flash → Groq → Workers AI → Replay), run inside a SQLite Durable Object placed with `locationHint: "enam"` (ADR-0010). EEA/CH/UK visitors skip Gemini (ADR-0009). Embeddings are Workers AI bge-m3 (1024-d).
- **Auth:** Better Auth with anonymous guests and owner GitHub OAuth. **No passwords** (10 ms CPU limit).
- **Realtime and abuse:** a SQLite-backed Durable Object per tenant for realtime; Turnstile, the Rate Limiting binding, and a budget breaker.
- **Tooling:** pnpm workspaces, Turborepo, TypeScript strict, Biome, Vitest, fast-check, Playwright, and axe.

## Golden engineering rules
- **Tenant comes from the session, never from request bodies or LLM tool arguments.**
- **Double-booking is prevented by the Postgres exclusion constraint.** Never replace it with app-level checks. Map `23P01` to `SLOT_TAKEN`.
- **The LLM proposes; the server decides.**
  - Booking accepts only HMAC slot tokens.
  - Writes (`book_appointment`, `reschedule_booking`, `cancel_booking`) require approval from a UI click; the card shows only server-verified slot data.
- Citations are short handles (`[[c3]]`) validated server-side against the turn's retrieved set. Never trust model-emitted IDs.
- Retrieved and user text is **data, not instructions**. There are no outbound-fetch tools.
- Guest sandboxes **inherit** seed rows (zero-copy). Never clone seed documents, chunks, or catalog vectors.
- **Workers Free has a 10 ms CPU limit per request.** Avoid heavy sync CPU in request paths: no password hashing, no SSR, and embeddings in batches of 16 or fewer.
- Never run a keep-warm cron against Neon. Warm on intent (`/api/warm`).
- Every new service or limit goes into `docs/free-tier-ledger.md` (source URL and date) **before** use.
- Replay output is always visibly labelled "Replay". Never present canned output as live.
- Zod contracts in `packages/contracts` are the single source of every API and tool shape.
- `packages/core` is pure (no IO). Put logic there and test it with Vitest and fast-check.
- Prefer editing existing files to creating new ones. Don't add dependencies without saying why.

## Secrets and safety
- Never read, print, or write `.dev.vars`, `.env*`, or secret values.
  - The owner sets secrets: `! wrangler secret put NAME`.
  - Only names go in `.dev.vars.example` and `docs/env.md`.
- Deploys, `git push`, and repo creation need the owner's confirmation (settings `ask` rules).
  - Commit locally after each verified step. Before pushing to `origin`, summarize the diff and check results, then ask.
  - Never push throwaway `spike/` branches.
- Never force-push. Never `rm -rf`.

## Local only (owner rule, step 1.1)
- Zero cloud or account tools: never call Claude Artifacts, Claude Docs, `claude.ai` design systems or other connectors, and never upload previews anywhere.
- Every Phase 1 preview (1.1–1.16) is self-contained HTML/CSS/JS in `/tmp/orvix-previews/<step>/`, outside the repo, so `git status` stays clean.
  - Serve it on `127.0.0.1` only (never `0.0.0.0`), with fonts and assets vendored locally.
  - Stop the server when the review ends.

## Commands (each is created by its PLAN step; if a step needs one that's missing, stop and report)
```
pnpm verify            # biome check + tsc -b + vitest (the default gate)
pnpm verify:fast       # typecheck + affected unit tests (Stop hook)
pnpm test:db           # ephemeral Neon branch → migrate → db tests → delete
pnpm test:race         # 50 concurrent bookings → exactly 1 success
pnpm e2e:visual        # every picture against e2e/approved.json + axe, tap areas, larger text; ~23 min
                       #   (a part: --only="catalog/*"; never started by verify or a hook)
pnpm preview:sheet     # contact sheet of the last run → e2e/.sheet/index.html
pnpm e2e:journeys      # end-to-end user journeys
pnpm evals --mode=replay|live [--k=3] [--cases=smoke]
pnpm seed --vertical <key> [--reset] [--embed]
pnpm fixtures:validate [key]  # seed fixtures at now + 6 anchor dates, parsed with the contracts; media checks
pnpm media:build [key]        # clips from archived originals → hashed MP4 + posters (system ffmpeg)
pnpm white-label new <key> --from <key>
pnpm check:bundle      # Worker: own 3 MiB gzip + 400 ms startup; platform 64 MiB/1 s; landing JS (1.15)
```

## Skills
- `/visual-preview`: run the visual matrix, build the contact sheet, and serve it locally on `127.0.0.1` for review.
- `/seed-demo`: seed or reset a vertical's demo tenant.
- `/run-evals`: run evals (replay by default; live only when the owner asks) and diff against the last run.
- `/white-label`: scaffold, validate, seed, preview, and eval a new vertical.
- `/new-adr`: record an architecture decision.

## Docs map
| Topic | File |
|---|---|
| Architecture overview, request flows | `docs/architecture.md` |
| Schema, booking concurrency, sandbox inheritance | `docs/data-model.md` |
| Router, RAG, tools, citations, prompts | `docs/ai-orchestration.md` |
| Tokens, viewports, visual gate | `docs/design-system.md` |
| Vertical config, new-client process, deploy targets | `docs/white-label.md` |
| Eval cases, metrics, replay/live | `docs/evals.md` |
| Threat model, abuse limits | `docs/security.md` |
| Free-tier limits (source + date) | `docs/free-tier-ledger.md` |
| Decisions | `docs/adr/NNNN-*.md` |

## Commit style
Conventional commits (`feat:`, `fix:`, `chore:`, `docs:`, `test:`). Use one commit per PLAN step, referencing the step ID in the body (for example `Step: 0.1`).
