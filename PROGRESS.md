# PROGRESS.md — Session Handoff Log

> Read this first in every session (see `CLAUDE.md` → Startup Protocol).
> Update it, and the matching checkbox in `PLAN.md`, before stopping after any step.

## 1. Current Phase & Step

- **Phase:** 1 — Design system, contracts, and the visual preview gate (in progress). Phase 0 closed at gate 0.12 (2026-12-08; final CI run `47935503942` green on `bdd389f`).
- **Last completed:** **1.9a Board, table and lead drawer (MSW)** (2026-12-09; PASS, owner signed off the `127.0.0.1:4521` gate hands-on and approved five deviations and three out-of-scope fixes, decision 36). **Committed locally on top of `410834a`, not pushed:** the push to `origin/main` (both commits) waits for the owner's approval. Final run on the production build (after the review server was stopped): `pnpm verify --force` 21/21, 0 cached (Biome 352 files, boundaries 285 files in 10 packages; ui **283**, platform **374**, contracts **757**, config 266, core 52, real estate 20, agency 3); `check:bundle` **18/18** (Worker 23.18 / 9.01 KiB, startup median 10.9 ms, CSS 18.84 KiB, initial JS 119.38 KiB, landing JS 147.91 KiB; U4: the pipeline page +60.38 KiB and the drawer +6.49 KiB lazy, dnd-kit in the pipeline chunk, none of it in a first load); `white-label:validate` real estate and agency, `fixtures:validate` valid; route tree unchanged.
  - The board (five per-stage queries, counts, Load more, the edge fade, phone stage tabs with swipe), menu and drag moves with optimistic updates, Undo and Retry, the table (server sorts, two-line rows), filters in the URL, the client drawer (`?lead=`, lazy, exclusive with the panels, the read-only conversation with citations and Replay), `/__preview/pipeline/<state>` (19 states); `@dnd-kit/core` 6.3.1 in `packages/ui`.
- **1.8b:** pushed as `af4d3d0` (CI `48315697252` green: 1 m 9 s, Playwright cache hit, ui 252 incl. 193 Chromium tests, platform 353, `check:bundle` 17/17, startup median 8.6 ms, route-tree step passed).
- **Before that:** 1.8a pushed as `4c19cfa` + `f7b1bc1` (CI `48240188565` green: 1 m 20 s, 187 Chromium tests, `check:bundle` 14/14). 1.7 pushed as `c12f232` + `dbd98b7` + `b80b1a3` (CI `48219898872` failed on a browser-test pointer leak; CI `48224312023` green: 1 m 11 s, Playwright cache hit, ui 160 incl. 120 Chromium, platform 293, config 266, `check:bundle` 14/14 with landing JS 142.04 KiB, the route-tree drift step passed). 1.6 as `f2b1233` + `4d6cba0` (CI `48199023334` green).
- **Earlier:** 1.5b pushed as `13fa34d` (CI `48178573476` green). 1.5a pushed as `079090b` with `4b79e8b` and `29fefd8` (CI `48143963496` green: job `verify` 1 m 38 s, Chromium cache miss → `playwright install --with-deps --only-shell chromium` about 16 s, cache saved as `Linux-playwright-1.65.2-headless-shell`; `pnpm verify` 31 s, turbo 21/21, ui 58 incl. 35 in Chromium; `check:bundle` 9/9 PASS, startup median 11.9 ms on `ubuntu-latest`). 1.4b as `3d6dd9a` (CI `48123016672`); 1.4a as `29ccd99` (CI `48054263041`); 1.3 as `34b1f73` (CI `47975250795`); 1.2 as `9313470` (CI `47966593378`); 1.1 as `b6685d6` (CI `47957164895`). Live app (unchanged since 0.12): https://orvix-ai-crm.taimoorali.workers.dev
- **Active step:** none. **Next:** the owner approves the push of `410834a` (pre-use docs) + the 1.9a commit to `origin/main`; then watch CI (expect `pnpm verify` 21/21 with ui 283 incl. 222 Chromium tests and platform 374, `check:bundle` 18/18, the route-tree drift step clean) and record the run here; then the owner `/clear`s into **1.9b** (Startup Protocol first).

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
| 0.8 Spike C: LLM tool call with approval | 2026-12-07 | spike code: `f3c7822` … `df968da` on the local `spike/phase0` (never pushed); docs: `3e37a18` (pre-use) + the `main` results commit with `Step: 0.8` | Worker `orvix-spike-ai` (AI SDK 7.1.1, `@ai-sdk/google` 4.0.133, `@ai-sdk/groq` 4.0.91, `agents` 0.35.0 `createAI`). **Approval stream:** `tool-approval-request` (signed), then `tool-output-available` after approval. Deny 2/2, tamper 2/2 (`AI_InvalidToolApprovalSignatureError`, terminal), fake or forged slot tokens rejected, idempotent per `toolCallId`. **CPU:** in the Worker 18–284 ms per request; in a SQLite DO (`/chat-do`) outer Worker 0–1 ms, DO p50 34 / p95 194 / max 282 ms, all events `ok`, 0 exceptions, no Error 1102. SQLite row count increased per turn. **Gemini placement:** unhinted DO in HKG gave 400 location errors; `enam` (ORD) and `weur` (LHR) work. **Models (request-1 tool behaviour):** Flash-Lite 14/15 (13/15 full; TTFT p50 834 ms), Groq 120b 10/10, 20b 10/10, GLM `low` 8/10, `gemini-3.8-flash` 4/4 × 503. **Probes:** 429 / stalled TTFT / all-fail Replay / geo DE and GB all correct; Groq → Flash-Lite hand-off 2/2. `pnpm verify` 23/23 (spike branch). | PASS (owner decisions: DO, U4 option 3) |
| 0.9 Spike D: embeddings and vector retrieval | 2026-12-07 | spike code: `5674b2b`, `d33cbfe` on the local `spike/phase0` (never pushed); docs: `e34350a` (pre-use) + the `main` results commit with `Step: 0.9` | Worker `orvix-spike-embed` (versions `5371f167` … `aed31116`; Hyperdrive `orvix-spike-phase0`; DO `EmbedProbeDO` `enam` → EWR). **Bake-off** (38 chunks / 3 tenants / 12 queries incl. es+ur, exact search): recall@5 1.0 for bge-m3, qwen3 and EmbeddingGemma 2 (hit@1 1.0 / 1.0 / 0.917); dims 1024 / 1024 / 768; all unit-length. **halfvec** top-5 = float32 on 12/12; 36 MB vs 79 MB at 10k rows. **Isolation** 0 other-tenant rows. **Iterative scan** `off` 0 of 20 rows, `relaxed_order` 20/20 recall 1.0; role default on every pooled connection; session `SET` lost. **Latency** single query from the DO: bge-m3 p50 316 / max 456 ms; EmbeddingGemma 2 p50 1,017 / max 2,333 ms + 2 × `3040`; qwen3 p50 300 / max 1,686 ms. **Round trips** DO ~88 ms, Worker ~280 ms; retrieval p50 435 vs 827 ms; DO-held client ~106 vs ~210 ms. **CPU** Worker `/search` p95 5–6 ms; 455 tail events all `ok`, 0 exceptions. **Neurons** +39.67 on the dashboard (logged `usage` × rate exact for gemma, ±3% for qwen; bge-m3 calibrated at 0.358/1k characters). Teardown SQL run by the owner. `pnpm verify` 25/25 (spike branch). | PASS (owner option A: bge-m3) |
| 0.10 Spike E: SQLite DO (WebSocket Hibernation), idle eviction, Rate Limiting | 2026-12-08 | spike code: `388d2f3`, results `0b4a176`, `100f256` on the local `spike/phase0` (never pushed); docs: `1a13bca` (pre-use) + the `main` results commit with `Step: 0.10` | Worker `orvix-spike-realtime` (versions `45ea1d58`, `0c8ff186`; `HubDO` landed in HKG, `EvictProbeDO` `enam` in MIA). **No billing or card prompt** (owner dashboard: 263 invocations, 0 Worker errors, 0.51 ms median CPU; Observability 382 success / 1 error). **H0:** 16/16 broadcasts to both clients; hibernated after 25 s idle with sockets open and attachments restored; p50 200 / max 335 ms. **H0b:** 12 pongs without waking the hub; a silent socket wasn't dropped in 390 s. **H1/H2:** a default-options DB client blocked hibernation until released; `idle_timeout: 5` hibernated. **E (2 runs):** nothing held / turn-scoped / idle5 evicted from 20 s; defaults resident at 200 s; billed window turn-scoped 0.4–0.8 s vs idle5 ~5.2 s. **D:** describe in parallel → query 95 ms (1 round trip), turn 395 vs 493 ms; sequential describe → still 183 ms (explained). **RL:** 6/5 and 21/20 allowed every run; reset OK; key independence OK; `limit()` 0 ms. **Sec:** 426/403 in the Worker. **Survive:** no close across a deploy; new code on the next event. Worker CPU max 1 ms. 1 transient `Network connection lost.` (1 of ~75 DB-backed DO calls). `pnpm verify` 27/27 (spike branch), 17/17 (`main`). | PASS (owner-approved R1, R2) |
| 0.11 Spike F: bundle size and startup | 2026-12-08 | gate `69244a3`, minify `cad3bab`, docs `ae614ac` (pre-use), `e485fa1` (results) + the closing commit with `Step: 0.11` (all pushed); spike: `6a608d2` (merge), `fba94bc`, `6419d84` on the local `spike/phase0` | `pnpm check:bundle` matched Wrangler's "Total Upload" in all 11 runs; planted over-budget runs exit 1, a missing build exits 2. Worker `orvix-spike-bundle` (7 uploads, full stack through Vite): unminified 2,706 / 617.5 KiB, startup 114/192 ms; minified 1,315 / 360.8 KiB, 85/82 ms; + lazy agent stack 1,314 / 360.2 KiB, 102/68 ms; **minified keepNames 1,461 / 379.9 KiB, 71 ms (adopted)**. Cold request CPU 2–6 ms, warm 0 ms (startup not charged). Lazy chunk resolves live in `ChatAgentDO` (24 ms first load). Tail stacks map to `.ts`; keepNames fixes shifted names. `main` hello Worker 21.83 / 8.34 KiB, local startup 15.3 ms. `pnpm verify` 17/17 (`main`), 29/29 (spike branch). **CI `47927279721` green:** job 44 s, `check:bundle` 11 s (5 runs, `ubuntu-latest` median 12.0 ms). Worker deleted (URL 404). | PASS (owner: V2k, static imports, 400 ms kept) |
| 0.12 Phase 0 gate | 2026-12-08 | docs `3bca8fd` + the closing commit with `Step: 0.12` | Audit (read-only) → docs sign-off (all 11 ADRs Accepted; ledger: 0 rows point at a Phase 0 step, 0 open rows without a step). U1 bundle `~/orvix-archive/spike-phase0-2026-12-08.bundle` (`git bundle verify` complete, head `6419d84`; test clone 124 files). `orvix-spike-db` / `orvix-spike-auth` deleted (10007; 404 / 1042; `BETTER_AUTH_SECRET` gone); Hyperdrive `325df803…` deleted (`hyperdrive list` empty). Owner: Neon `spike-phase0` deleted (1 branch left, roles only `neondb_owner`); dashboard sweep clean (only `orvix-ai-crm`, 0 DO namespaces, 0 Hyperdrive configs, AI Gateway `default` intact). Local: branch deleted, `spikes/` trashed, lockfile up to date. U4: `pnpm deploy:platform` gate PASS, version `0349abf8`, startup 1 ms, live checks 200/200/200/404. `pnpm verify --force` 17/17 (0 cached); `pnpm check:bundle` PASS (21.83 / 8.34 KiB). CI run `47935503942` green on `bdd389f` (the pushed closing commit). | PASS |
| 1.1 Design direction | 2026-12-08 | `b6685d6` (pushed; CI `47957164895` green) | Owner picked from the local preview (`/tmp/orvix-previews/step-1-1`, served on `127.0.0.1`, server stopped after review). Contrast gate re-run on the locked tokens: **197 checks, 0 failures** (6 palettes × 2 modes + status; tightest 4.60:1 on a 4.5 minimum, 3.48:1 on a 3.0 minimum). Scripted headless-Chrome preview test: 8/8 flows, 0 runtime errors, 0 external requests; preview JS+CSS about 13 KB gzip. `pnpm verify`: Biome clean, turbo 17/17. `git status` clean apart from this commit. | PASS |
| 1.2 VerticalConfig schema and the real-estate config | 2026-12-08 | `9313470` (pushed; CI `47966593378` green) | `pnpm --filter @orvix-ai-crm/config test` → **151 passed** (93 one-rule rejection rows, property and fuzz tests, temp-folder file and CLI tests). `pnpm white-label:validate real-estate` → `✔ verticals/real-estate: valid (0 warning(s))`, exit 0. Real CLI exit **1** on a broken copy (bad seed + 12-word headline, both reported; files restored byte for byte); exit **2** on `../../etc`, no argument, unknown key (through `pnpm`). Agency 2/2, real-estate 3/3, contracts 3/3. `turbo boundaries`: 48 files in 10 packages, no issues; probe (undeclared import in `core` + relative import into `contracts/src`) → 2 issues, exit 1, reverted. `pnpm verify`: Biome 98 files clean, boundaries clean, turbo **21/21**. | PASS |
| 1.3 Contracts | 2026-12-08 | `34b1f73` (pushed; CI `47975250795` green) | `pnpm --filter @orvix-ai-crm/contracts test` → **741 passed, 0 skipped** (contracts 527: every exported schema's valid examples round-trip through JSON unchanged, invalid ones fail at the expected path, unknown keys rejected, input = output JSON Schema; endpoints 158; tools 31 incl. 200 random vertical filter specs; properties 12 (fast-check); values 10 incl. the Zod-free load under a throwing `zod` mock; index 3). **Negative probe:** `tenantId` added to `book_appointment`'s input → 4 failures ("derived by the server"), reverted byte for byte (`cmp`), 741 again. Config **151/151**, real estate 3/3, agency 2/2, platform 3/3; `white-label:validate real-estate` valid. `pnpm verify`: Biome 120 files clean, boundaries 70 files in 10 packages clean, turbo **21/21**. `pnpm check:bundle` PASS: **23.18 / 9.01 KiB** (was 21.83 / 8.34; the problem 404's error maps), startup median 16.5 ms, no Zod in the Worker. Client (esbuild): `import type` 0 B; `LEAD_STAGES` 254 B gzip from `/values` or the index (was 18.3 KB). | PASS |
| 1.4a Fixtures, contract/config revisions, MSW | 2026-12-08 | `29ccd99` (pushed; CI `48054263041` green) | `pnpm fixtures:validate` → `✔ verticals/real-estate: fixtures valid at now + 6 anchor dates (24 listings: 16 for sale, 8 for rent, 2 inactive; 30 leads (booked 7, qualified 8, new 8, won 3, lost 4); 5 transcripts; 10 bookings; 2 exceptions; 8 docs / 40 sections)`. `pnpm verify`: Biome 143 files clean, `turbo boundaries` 90 files in 10 packages clean, turbo **21/21** (0 cached). Tests: contracts **753** (was 741), core **18** (was 1; DST properties in 9 zones, SHA-1 vs WebCrypto, RFC 9562 UUIDv5 vector), config **187** (was 151), real estate **12** (was 3), platform **248** (mocks 245: registry parity for all **31** endpoints, every endpoint's valid request parsed with its contract, input validation, every declared and implicit error as a valid problem, booking/catalog/pipeline/knowledge/chat/realtime flows, Sunday and DST anchors). **Negative probes** (reverted byte for byte, `cmp`): wrong response body → TS2322; missing route → TS2741 + parity test fails; overlapping fixture booking → `fixtures:validate` exit 1 at now and every anchor. `pnpm white-label:validate real-estate` → valid, 0 warnings. `pnpm check:bundle` PASS: **23.18 / 9.01 KiB** (unchanged), startup median 15.3 ms; client bundle hash unchanged; no `msw` or seed strings in `dist/`. | PASS |
| 1.4b Portfolio media | 2026-12-08 | `3d6dd9a` (pushed; CI `48123016672` green) | **Sources:** Unsplash 45 API calls + **74/74 `download_location` pings** (45 at 16:00, 29 at 17:00 UTC; all 200, never a 429; `X-Ratelimit-Limit: 50`, top-of-hour reset); 0 of 1,045 results were Unsplash+; `fm=avif` works. Coverr 49 GETs + 3 PATCHes (`x-api-key`; download stats 204, one retry after a 403 from the rolling 50/hour limit). **Renditions:** 296 hotlinked URLs fetched, all 200 with the expected type and width (960 px AVIF covers mean 85 KB, max 187 KB). **Clips:** 12.01 s / 3.37 MiB and 12.00 s / 2.99 MiB at CRF 25 (H.264 High 1080p, no audio, faststart); posters luma 137 / 95, WebP 73 / 40 KiB, AVIF 41 / 16 KiB; rebuild byte-identical. `pnpm fixtures:validate` → `✔ … (24 listings: 16 for sale, 8 for rent, 2 inactive, 3 featured; 74 photos, 2 clips; …)`; `white-label:validate` valid, 0 warnings. `pnpm verify`: Biome 149 files clean, `turbo boundaries` 94 files in 10 packages clean, turbo **21/21 (0 cached)**: config **216** (was 187; 29 media tests), real estate **19** (was 12), platform 248, contracts 753, core 18. `pnpm check:bundle` PASS 23.18 / 9.01 KiB (unchanged), client JS 214.11 / 66.26 KiB (unchanged). **Negative probes** (reverted): an orphaned `media/` file → exit 1; a credit mismatch → exit 1; missing originals → `media:build` exit 1 with no file changed; an unknown key → exit 2. Owner signed off Gate 1 (shortlist) and Gate 2 (final page) on `127.0.0.1`. | PASS |
| 1.5a Token engine, theming, fonts, CSS pipeline and guards | 2026-12-09 | pre-use `4b79e8b`, flake fix `29fefd8` + `079090b` (pushed; CI `48143963496` green) | **Golden:** 6 presets × 2 modes × 28 tokens identical to 1.1; the 197 checks within 0.10. **Checks:** 497 (82 per brand + 5 status), 0 failures; light-sidebar ring 2.33 → 4.39:1 (Lagoon), 1.74 → 3.38:1 (Brass & Pine); 27,220 seed triples all fit. `pnpm verify` 21/21 (also with 0 cached; Biome 193 files, boundaries 126 files in 10 packages): core **52** (was 18), ui **58** (was 1; 35 in headless Chromium 1255), config **218** (was 216), agency 3, real estate 20, platform **252** (was 248), contracts 753. `pnpm check:bundle` PASS: Worker 23.18 / 9.01 KiB (unchanged), client CSS 6.46 KiB, initial JS 66.98 KiB, first-load fonts 166.62 KiB (≤ 170), 0 preview code, 1 inline script = CSP hash. `white-label:validate` valid (0 warnings); `fixtures:validate` valid. **Negative probes (7, reverted byte for byte):** a tightened threshold → `white-label:validate` exit 1 + build failure naming both brands' pair; a planted seed colour + brand name → guard fails; `ml-2` → guard fails; `@theme` without `inline` → nested-scope test fails; a changed head script → hash test + `check:bundle` fail; preview code in production → `check:bundle` fails; a 160 KiB font limit → fails. **Gate page:** 0 external requests, 0 console errors, CLS 0, axe 0 serious/critical in 16 runs (2 modes × 8 brands). Owner signed off on `127.0.0.1`. | PASS |
| 1.5b Primitives and craft layer | 2026-12-09 | `13fa34d` (pushed; CI `48178573476` green, first Playwright cache hit) | `pnpm verify` 21/21 (Biome 230+ files, boundaries 162 files in 10 packages): ui **129** (was 58; node 40, browser **89** in Chromium), platform 252, contracts 753, config 218, core 52, real estate 20, agency 3. `pnpm check:bundle` 9/9 PASS: Worker 23.18 / 9.01 KiB (unchanged), client CSS **12.36 KiB** (was 6.46), initial JS **67.13 KiB** (+0.15), fonts 166.62 KiB, 0 preview code, CSP hash. `white-label:validate` and `fixtures:validate` valid. Browser tests: axe 0 serious/critical for every primitive and open overlay in 6 presets × 2 modes; keyboard, focus trap and return; rings ≥ 3:1 on every Tab stop; 24 / 44 px targets; forced colours; RTL geometry; glow budget; overlays keep a nested brand. **Negative probes (5, reverted byte for byte):** no hit area, `outline-none`, a planted `:dir(rtl)`, no glow report, a Select portal without the scope host → each failed. **Gate page** (`/__preview/primitives`, 27 loads): 0 external requests, 0 console errors/warnings, CLS 0, axe 0 serious/critical in 22 page runs and 14 of 16 open-overlay runs (the other 2: the accepted Select focus guards), glow ≤ 1 per view, 90 Tab stops ringed in both modes, 6 top-level theme toggles without a crash. Owner signed off on `127.0.0.1`. | PASS |
| 1.6 App shell and routing | 2026-12-09 | pre-use `f2b1233` + `4d6cba0` (pushed; CI `48199023334` green: job 54 s, Playwright cache hit, 116 Chromium tests, route-tree step passed) | `pnpm verify` 21/21 (Biome 271 files, boundaries 204 files in 10 packages): ui **156** (was 129; shell 15, command 12), platform **277** (was 252; shell 17, media and `_headers` 5, brand registry 3), contracts 753, config 218, core 52, real estate 20, agency 3. `pnpm check:bundle` **10/10 PASS**: Worker 23.18 / 9.01 KiB (unchanged), startup median 15.2–20.9 ms (two runs), client CSS **15.55 KiB** (was 12.36), initial JS **117.77 KiB** (was 67.13), fonts 166.62 KiB, 0 preview code, **0 mock code** (new), CSP hash. `white-label:validate` and `fixtures:validate` valid. Route tree identical across rebuilds. **Negative probes (5, reverted byte for byte):** a nav entry without a route; an unguarded MSW boot (`check:bundle` FAIL, 7 markers); no ring on the command search row; no workspace skip link (first Tab stop became a rail item); an unhashed `tour.mp4` (build fails naming it). **Dev-server route check:** 11 routes, 0 console errors, 0 external requests. **Gate checker** (`ORVIX_PREVIEW=1` build, `127.0.0.1:4517`): 72 page loads (9 routes × 4 viewports × 2 modes) + 16 brand + 2 RTL runs + every interaction, **0 failures** (axe 0 serious/critical, CLS 0, glow ≤ 1, no horizontal scroll, 12 ringed Tab stops per mode); `/media/*` served `immutable` by `vite preview`. Owner signed off on `127.0.0.1`. | PASS |
| 1.7 Landing page (prerendered) | 2026-12-09 | pre-use `c12f232` + `dbd98b7` + harness fix `b80b1a3` (pushed; CI `48219898872` failed on a test pointer leak, `48224312023` green: 1 m 11 s, Playwright cache hit, 120 Chromium tests, `check:bundle` 14/14, route-tree step passed) | `pnpm verify` 21/21 (Biome 288 files, boundaries 221 files in 10 packages; forced run: config **266** (was 218), ui **160** (was 156; 120 in Chromium), platform **293** (was 277), contracts 753, core 52, real estate 20, agency 3). `pnpm check:bundle` **14/14 PASS**: Worker 23.18 / 9.01 KiB (unchanged), startup median 15.3 ms, client CSS 16.50 KiB, initial JS 118.03 KiB, fonts 166.62 KiB, 0 preview or mock code, **landing JS 142.04 KiB** (new, ≤ 250), `/` prerendered (one `<h1>`), 7 route shells `noindex`, SEO files and tags, 1 inline script = CSP hash; `index.html` 8.13 KiB gzip, 11 inline style attributes (4.3 note). `white-label:validate` real estate and **agency**, `fixtures:validate` valid. **Probes:** D1 hydration (prerendered node kept, 0 console errors) and D2 routing (`/app/<unknown>` and `/<unknown>` 404 with the right page) passed. **Negative probes (6, reverted byte for byte):** `window` in landing code (build fails naming `landing-page.tsx:28`); a time-dependent value (React #418); prerender off (`check:bundle` refuses the stale report); a second glow (2 counted); a 9-word agency headline (`white-label:validate agency` exit 1, build fails); a seed title in landing code (`check:bundle` mock FAIL). **Dev-server route check:** 5 routes, 0 console errors (React development build). **Gate checker** (`127.0.0.1:4518`): 8 page loads + 20 interaction runs, **0 failures** (axe 0, CLS 0 incl. hydration, glow 1, no horizontal scroll, 0 external requests, LCP = hero `<h1>`). Owner signed off. | PASS |
| 1.8a Chat display components and all 19 states | 2026-12-09 | pre-use `4c19cfa` + `f7b1bc1` (pushed; CI `48240188565` green: 1 m 20 s, Playwright cache hit, 187 Chromium tests, `check:bundle` 14/14, route-tree step passed) | `pnpm verify` 21/21 (Biome 308 files, boundaries 241 files in 10 packages): ui **243** (was 160; chat node 16, chat browser 67), platform **303** (was 293; chat states 10), contracts 753, config 266, core 52, real estate 20, agency 3. `pnpm check:bundle` **14/14 PASS**: Worker 23.18 / 9.01 KiB (unchanged), startup median 14.2 ms, client CSS **17.64 KiB** (was 16.50; chat classes, used in 1.8b), initial JS **118.48 KiB** (was 118.03; the raw entry is the same size with or without the chat exports, the gzip delta is module order), landing JS 142.51 KiB, 0 preview or mock code, CSP hash. `white-label:validate` real estate and agency, `fixtures:validate` valid. **Negative probes (7, reverted byte for byte):** a lenient approval verifier; message text in a live region; a gap after a chip; a glowing Book; a link renderer; the photo fallback removed; a physical utility. **Gate checker** (`127.0.0.1:4519`): 319 page loads (25 builds × 2 hosts × 390/1440 × light/dark; 768/1920; 38 RTL; reduced motion) + 20 interaction checks, **0 failures** (axe 0, 0 external requests, CLS 0, no glow in the widget, hero 574 / 640 / 612 / 640 px, 26–27 ringed Tab stops, a real booking click-through with focus and one announcement). Owner signed off. | PASS |
| 1.8b Chat widget in both hosts (MSW) | 2026-12-09 | `af4d3d0` (pushed; CI `48315697252` green: 1 m 9 s, Playwright cache hit, 193 Chromium tests, `check:bundle` 17/17, route-tree step passed) | `pnpm verify --force` 21/21 (Biome 326 files, boundaries 259 files in 10 packages): ui **252** (was 243; node 59 incl. the transition guard, Chromium 193 incl. the frame, the composer handle, the approval error line, instant rings and **CLS 0 while streaming**), platform **353** (was 303; reader 13 with fast-check, state machine 22 against the real MSW handlers, scripted agent 9, keyboard inset 3, chat copy 1, viewport meta 2), contracts 753, config 266, core 52, real estate 20, agency 3. `pnpm check:bundle` **17/17 PASS** (3 new U6/D4 checks): Worker 23.18 / 9.01 KiB (unchanged), startup median 16.6 ms, CSS **17.68 KiB**, initial JS **118.59 KiB**, landing JS **146.54 KiB** (was 142.51: frame, composer and copy), 10 lazy chat files and 0 of 228 Zod modules off the landing's first load, the hero's chat +55.17 KiB on intent, the drawer's +28.57 KiB on first open, 0 composers on production `/`. `white-label:validate` real estate and agency, `fixtures:validate` valid; route tree unchanged. **Negative probes (10 regressions, 11 runs, restored byte for byte):** a static chat import into `/` and Zod on the landing; the composer on in production; `transition-colors` on the switcher; the viewport meta removed; `tool-output-denied` ignored; Retry keeping the failed answer; an unresolved citation handle; a static caret and a hidden Replay badge. **Gate checker** (`127.0.0.1:4520`): part A (1.8a's states on the new frame) 319 page loads + 20 interaction checks, part B (the working widget) 45 steps, **0 failures**, 0 external requests (54-file D6 cache): CLS 0 through hydration, first send and streaming at 390/768/1440/1920; chat on intent only; early typing kept; one announcement per answer; Stop aborts; keyboard-only bookings in both hosts; Ctrl+J/Alt+J persistence; sheets and the iOS fallback; every `?chat=`/`?mock=` scenario; U4 without side effects on `/` and `/app/*`. Owner tested hands-on and signed off. | PASS |
| 1.9a Board, table and lead drawer (MSW) | 2026-12-09 | pre-use `410834a` + this commit (`Step: 1.9a`; local, the push waits for the owner) | **Probes:** P1 `@dnd-kit/core` 6.3.1 under React 19.3.1 `StrictMode` in Chromium (mouse drag with overlay, click without drag, touch long-press vs quick swipe, edge auto-scroll, RTL, no console error) 4/4 runs; P2 MSW `ws.link()` answered a page `WebSocket` in an `ORVIX_PREVIEW=1` build (`ping`→`pong`, `PATCH` → `lead.upserted`, 0 real sockets). `pnpm verify --force` 21/21 (Biome 352 files, boundaries 285 files in 10 packages): ui **283** (was 252; pipeline Chromium 29, monogram 2), platform **374** (was 353; pipeline 19 incl. fast-check cache and sort properties and the real move options through `MutationObserver` against MSW, mocks 1, registry 1), contracts **757** (was 753), config 266, core 52, real estate 20, agency 3. `check:bundle` **18/18** (new: pipeline off the first load, U4): Worker 23.18 / 9.01 KiB unchanged, CSS 18.84 KiB, initial JS 119.38 KiB (+0.79: the route's `validateSearch`), landing JS 147.91 KiB, the pipeline page +60.38 KiB and the drawer +6.49 KiB lazy. `white-label:validate` real estate and agency, `fixtures:validate` valid; route tree unchanged. **Negative probes (7, restored byte for byte):** the Move menu never moving; the rollback removed; the fade not mirrored in RTL; `transition-colors` on a card; a static `Board` import into `main.tsx`; `patchSearch` dropping params; the drawer opening beside the assistant. **Gate checker** (`127.0.0.1:4521`): part A 121 state-page loads (19 states × 390/1440 × light/dark, 768/1920 spot checks, RTL, reduced motion), part B 12 live loads + 28 checks (two consecutive runs), **0 failures**, 0 external requests: CLS 0 incl. a real drag, the fade at 1440 and none at 1920, RTL mirrored, 23 ringed Tab stops per mode, 24/44 px Move targets, drag + Undo + Esc, touch long-press, a keyboard move with focus kept and one announcement, the drawer's URL hygiene and the panel handoff both ways, table sort and search across a reload, phone tabs and swipe, reduced motion, forced errors. Owner tested hands-on and signed off. | PASS |

> Spike-branch SHAs in this table (and the `spikes/*` paths in PLAN 0.6–0.11) resolve only in the local archive bundle `~/orvix-archive/spike-phase0-2026-12-08.bundle`; `spike/phase0` was deleted in 0.12.

## 3. Known Decisions / Blockers / Free-Tier Findings

**Phase 0 summary (0.12 gate, 2026-12-08).** All 6 spikes (0.6–0.11) passed. 0.6 passed at the 10 ms boundary (owner-accepted); 0.8 (Flash-Lite primary) and 0.9 (bge-m3) used owner overrides of their pre-set rules; 0.10 passed apart from one explained sub-claim (probe D, sequential `.describe()`). Each is recorded in its ADR. No service asked for a card (R2, which needs one, was dropped in 0.3).
- **Hosting (ADR-0001, 0007):** one Worker (SPA + Hono) on `workers.dev`. The Worker build is minified with keepNames. `pnpm check:bundle` gates every deploy and CI run (64 MiB / 1 s platform; 3 MiB gzip / 400 ms own). The full stack measured 1,461 / 380 KiB with 71 ms startup; production today is 21.83 / 8.34 KiB with 1 ms.
- **Data (ADR-0002, 0003):** Neon (Frankfurt) through Hyperdrive with postgres.js 3.4.10 and no compat flag. The exclusion constraint returns `23P01` under a 10-way race; per-tenant scope verified. Two Hyperdrive configs and a DML-only app role are planned for 2.1. Round trip ~280 ms from a PK-colo Worker, ~88–95 ms from an `enam` DO.
- **Auth (ADR-0005):** `better-auth/minimal` anonymous sessions pass at the 10 ms boundary (p95 10 ms) with an isolate singleton + `AsyncLocalStorage`. No passwords (scrypt → Error 1102). Re-measure gate in 2.9; signed-cookie fallback documented.
- **AI (ADR-0009, 0010):** the AI SDK 7 tool loop costs 18–284 ms CPU, so it runs in a SQLite `ChatAgentDO` with `locationHint: "enam"` (HKG blocks Gemini). Chain: Flash-Lite → 3.8 Flash → Groq 120b/20b → GLM → Replay; EEA/CH/UK skip Gemini. Signed approvals, idempotent writes, fail-over only on 429/5xx/network/TTFT/abort.
- **Retrieval (ADR-0004):** bge-m3 1024-d as `halfvec`, raw `env.AI.run`, chosen for latency and reliability. Role-level `relaxed_order` iterative scans; one-statement RRF hybrid SQL (in `docs/ai-orchestration.md`); retrieval in the DO with a turn-scoped client.
- **Realtime (ADR-0011):** a broadcast-only `TenantHub` with hibernatable WebSockets. 16/16 broadcasts, p50 200 ms, 0 GB-s while idle; the Worker rejects a missing `Upgrade` (426) or a foreign `Origin` (403).
- **Abuse:** the Rate Limiting binding works on Free (periods 10/60 s only, one call over the limit). The hourly new-session cap mechanism is chosen in 3.8.
- **Toolchain (ADR-0008):** Node 22, pnpm 10.34.9 with supply-chain settings, Biome 2.6.10, Turborepo, TypeScript 7.0.2, JIT packages, tsx; CI with SHA-pinned actions.
- **Carried into Phase 1+:** the Groq re-check on or after 2026-12-14 (ledger, ADR-0009); owner decisions for 3.8 (upload-embedding cap, new-session cap); `gemini-3.8-flash` re-check in 3.1; package-boundary check at 1.2/1.3; Smart Placement evaluation (ADR-0002, Phase 2/3).
- **Teardown state:** only production `orvix-ai-crm`, AI Gateway `default` and Neon `production` remain. The spike branch is in the local bundle, and `spikes/` is in the Trash (it holds raw tail captures with request headers; empty the Trash when ready).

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
   - **R1, LLM chain** (order revised in 0.8: Flash-Lite first, see decision 12): `gemini-3.8-flash` → `gemini-3.5-flash-lite` → Groq `openai/gpt-oss-120b` → `openai/gpt-oss-20b` → Workers AI `@cf/zai-org/glm-4.7-flash` → Replay. Set a low thinking level on `gemini-3.8-flash` (it spent 93 thought tokens on a one-word prompt); the parameter name is confirmed in 0.8.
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

12. **Step 0.8 (2026-12-07; PLAN step 0.8, ADR-0001, ADR-0009, ADR-0010):**
    - **Upgrades U1–U5 approved:**
      - U1: call-level `toolApproval`, plus a system-prompt rule not to retry a denied booking.
      - U2: `experimental_toolApprovalSecret`. It doesn't stop replay, so write tools stay idempotent.
      - U3: registry, `maxRetries: 0`, `firstChunkMs`, commit at the first chunk.
      - U4: pass bar ≥14/15 and p50 TTFT ≤1.5 s.
      - U5: path token, and the Worker is deleted at the end of 0.8.
    - **Workers AI adapter:** `createAI` (`agents` 0.35.0, `collectLog: false`) replaces the deprecated `workers-ai-provider`. It routes through the auto-created AI Gateway `default`. Owner confirmed in the dashboard: no card, logs on Workers Logs.
    - **Versions (2-day rule):** `ai` 7.1.1, `@ai-sdk/google` 4.0.133, `@ai-sdk/groq` 4.0.91, `agents` 0.35.0, `zod` 4.6.7, wrangler 4.171.0. `google.interactions()` is out of scope; the chain uses `google(id)`.
    - **Option 1 (owner):** the agent loop runs in a **SQLite DO `ChatAgentDO` with `locationHint: "enam"`** (ADR-0010). The in-Worker loop costs 18–284 ms of CPU.
    - **U4 → option 3 (owner):** **Flash-Lite primary, `gemini-3.8-flash` second**. Flash-Lite missed the 14/15 bar by one, on time-outs only. 3.8 Flash returned 4/4 × 503 and has just 20 RPD. In 3.1, re-verify 3.8 Flash and demote it behind Groq if 503s persist. The `LLM_CHAIN` default is updated (`docs/env.md`).
    - **Findings for 3.1 and 3.5:**
      1. Groq's 8K TPM ceiling (about 2–3 RAG requests per minute per model).
      2. Persist approved tool results before the follow-up model call.
      3. A longer first-chunk timeout for Workers AI and post-tool steps.
      4. Keep both the `firstChunkMs` → `abort` fail-over and the stalled-request backstop.
      5. DO placement decides Gemini availability.
    - **Router fixes found in the spike:**
      - The first draft failed over on any error, which would have turned a forged approval into Replay. Fail-over now happens only on ADR-0009 triggers.
      - An `abort` chunk before commit was served as an empty answer. It's now a fail-over.

13. **Step 0.9 (2026-12-07; PLAN step 0.9, ADR-0004):**
    - **Owner answers before the start:** upgrades **U1–U8 approved**; plan against Neon's **1 GB per project** (0.5 GB was the old cap), keep `halfvec` regardless for memory fit; `orvix-spike-ai` already deleted (U5 closed); the owner runs `001.sql` as the owner role.
    - **U1** bake-off: `embeddinggemma-2` (default, 154 neurons/M) vs `bge-m3` vs `qwen3-embedding-0.6b` (1,075 neurons/M each); exact search; cheapest model within 0.05 recall@5 of the best wins. qwen3 gets its `instruction` field via raw `env.AI.run`; EmbeddingGemma 2 gets its prefixes.
    - **U2** `halfvec` + HNSW cosine. **U3** role-level `hnsw.iterative_scan` default, verified with `SHOW` through Hyperdrive (fallback `set_config(…, true)`). **U4** one RRF hybrid query (latency only). **U5** Worker vs `enam` DO paths. **U6** `createAI` (`collectLog: false`) vs raw `env.AI.run`. **U7** SQL-generated synthetic vectors for scale. **U8** no Gemini embedding calls.
    - Budget: $0 and under 200 neurons for the whole spike. Owner allows improvising inside that budget, or pausing to pitch a better approach before deploying.
    - **Research findings:** `embeddinggemma-300m` is deprecated (11/20/2026); `createAI` 0.35.0 embedding sends only `{text}` (or `{input}` for `embeddinggemma-2`), up to 3,000 values per call, with no `dimensions` or instruction pass-through.
    - Versions (2-day rule, 2026-12-07): wrangler 4.171.0 (4.171.1 too new), `agents` 0.35.0, `ai` 7.1.1, postgres.js 3.4.10, so no new dependencies.
    - **Result and owner decisions (2026-12-07):**
      - **Option A: `@cf/baai/bge-m3`** (1024-d `halfvec`). The pre-set rule picked EmbeddingGemma 2 (all models recall@5 1.0), but the owner overrode it: EmbeddingGemma 2 had about 1 s p50 / 2.3 s max query latency and about 2% `3040` capacity errors, and embeddings can't fail over. Re-evaluate EmbeddingGemma 2 later via `embedding_model` (ADR-0004).
      - **Approved design findings:**
        1. Query-time retrieval runs in the `enam` DO.
        2. A DO-held postgres.js client, **with `idle_timeout` 5–10 s and reconnect handling** (owner guardrail: don't pin idle DOs awake against 13,000 GB-s/day; revisit with DO granularity in 3.5).
        3. Raw `env.AI.run` for embeddings.
      - Also recorded: `/api/warm` warms the HNSW index (2.1 s cold → 21 ms warm); bind JSON as `::text::jsonb` or with `sql.json()`.
      - **Budget:** bge-m3 returns no `usage`. Calibrated at **0.358 neurons per 1,000 characters** from the dashboard (23.45 for 65,438 characters). Worst-case guest uploads are about 4,300 neurons/day, so a 3.8 budget-breaker / upload-cap decision is pending (owner).
      - Teardown: the owner ran `099_teardown.sql`; `orvix-spike-embed` is deleted after the push (asked together).

14. **Step 0.10 (owner, 2026-12-08; PLAN 0.10, ADR-0010, new ADR-0011):**
    - **Upgrades U1–U5 approved:**
      - U1: `TenantHub` is its own broadcast-only DO class (`publish` over RPC).
      - U2: hub rules: tags, attachments, auto-response heartbeat, `close()` in `webSocketClose`, thin events plus a refetch on reconnect, and the Worker's `Upgrade` (426) and `Origin` (403) checks.
      - U3: a **turn-scoped** DB client in `ChatAgentDO` replaces the 0.9 cross-turn held client: `max: 1`, `.describe()` in parallel with the embedding call, **`sql.end()` in a `finally` block** (owner: aborted or errored turns must never leak sockets or timers), `idle_timeout: 5` as a backstop.
      - U4: the spike deploys with `code_update_strategy: immediate`; production keeps the default `deferred`.
      - U5: C2.5 corrected (the binding has periods of 10/60 s only). The hourly new-session cap mechanism is chosen in 3.8; `/api/chat` is limited per session with an IP-hash backstop.
    - **Probes:** the 17-minute pin probe is skipped (U3 removes the pin). The deploy-survival probe is included.
    - **ADRs:** realtime goes in a **new ADR-0011**; ADR-0010 is updated for U1 and U3.
    - **Probe E pass bar (owner tweak):** the nothing-held, turn-scoped and `idle_timeout: 5` modes must be evicted by the 200 s check, while default options is still in memory at 200 s. The docs say a DO with nothing pending leaves memory after about 10 s, and the 70–140 s window applies only to non-hibernateable DOs; the spike records the earliest check that shows eviction.
    - **Research (2026-12-07; ledger rows added before use):**
      - DO lifecycle: an open outbound connection or a pending timer blocks hibernation, and each blocks eviction for up to 15 minutes, billed.
      - postgres.js arms a `max_lifetime` timer (30–60 min) per connection.
      - DO code updates are deferred by up to 300 s by default (the 0.9 stale-code finding).
      - Hibernation API limits and message billing.
      - Rate Limiting is per location, approximate, 10/60 s periods only; Free availability is undocumented.
    - **Flexibility (owner):** improvise within $0 and 0 neurons, or pause and pitch if the Hibernation API, the Rate Limiting binding or `.describe()` surprises us.
    - **Push plan:** `157564e`, this pre-use commit and the results commit are pushed together at the end of 0.10 (asking first).

15. **Step 0.10 results (owner, 2026-12-08; PLAN 0.10, ADR-0010, ADR-0011):**
    - **Dashboard check (owner):** no billing or card prompt for Durable Objects (`HUB`, `EVICT`), Hyperdrive or the Rate Limiting bindings on Workers Free. Metrics: 263 invocations, 0 Worker errors, 0.51 ms median CPU. Observability: 382 success / 1 error (the transient at 19:27 UTC).
    - **R1 approved:** Worker → DO calls retry once with a fresh stub and backoff, only when `e.retryable` is set and `e.overloaded` isn't, and only when idempotent (`publish` always; a chat turn only before streaming starts). Built in 2.13 and 3.5.
    - **R2 approved:** the binding allowed exactly one call over the limit, so 3.8 sets `limit` to N − 1 where exactness matters or documents N + 1 per location.
    - **2.13 test note approved:** the two browser contexts share one guest session.
    - **`.describe()` nuance recorded:** it occupies the connection for 2 round trips but resolves after 1, so it only pays off when started no later than the embedding call (PLAN 3.3, ADR-0010).
    - **Teardown and push (owner-approved together):** `orvix-spike-realtime` deleted (URL 404; production `/api/health` 200). Wrangler gave the same harmless Container-apps warning as in 0.9. `main` pushed: `157564e` + `1a13bca` + the 0.10 results commit. The Worker was deleted just before the results commit so this log could record it.

16. **Step 0.11 (owner, 2026-12-08; PLAN 0.11, ADR-0001):**
    - **Upgrades U1–U9 approved:**
      - U1: measure through the production pipeline (Vite + plugin), not Wrangler's esbuild.
      - U2: size the exact upload (`wrangler deploy --dry-run --outfile`) with Wrangler's algorithm and cross-check its "Total Upload" line; startup from the `.cpuprofile` JSON.
      - U3: startup measured two ways (local profile as the gate; Cloudflare `startup_time_ms` on spike uploads and real deploys).
      - U4: minify, by a pre-set rule. U5: lazy-load the agent stack (V3), only for at least a 25% startup cut.
      - U6: per-package bytes and duplicate versions from the source map. U7: cold-request CPU probe.
      - U8: CI step and a pre-deploy check. Owner note: watch the CI wall time of the 5× startup loop; drop to 3× or suggest a sharper setup if it's slow.
      - U9: the script lives at `apps/platform/scripts/check-bundle-size.ts`, run through `turbo run check:bundle`; tsx 4.23.15 (ADR-0008). Native Node `.ts` was allowed if caveat-free, but Node 22.14 needs a flag and warns, so tsx.
    - **Own startup budget 400 ms** (local/CI gate), adjusted after the Spike F ratio and the first CI run.
    - **`orvix-spike-bundle` approved in principle:** 0 neurons, 0 DB queries, no secrets; ask before the first deploy and before deleting it at the end of 0.11.
    - **Flexibility:** improvise within $0 on the minify config, the parser and the V3 lazy-load boundary, or pause and pitch before deploying.
    - **Versions (2-day rule, 2026-12-08):** wrangler stays 4.171.0 (4.171.1 is from 2026-12-07); better-auth stays 1.7.29 (1.7.30 is from 2026-12-07); all other stack versions are unchanged. The only new dependency is tsx 4.23.15 (2026-09-20).

17. **Step 0.11 results (owner, 2026-12-08; PLAN 0.11, ADR-0001):**
    - **V2k adopted on `main`** (`cad3bab`): the Worker's Vite environment is pinned as `worker` (`cloudflare({ viteEnvironment: { name: "worker" } })`), and `environments.worker.build` minifies with Oxc `mangle.keepNames`. The client keeps Vite's default minifier. Owner rule: V2k if tail names are clean and startup stays close to V2 (71 vs 82–85 ms).
    - **Static imports kept:** lazy loading missed the 25% bar on Cloudflare (85 vs 83.5 ms). **400 ms local budget kept** (Cloudflare/local ratio 0.68–1.42).
    - **Findings:** startup isn't charged to request CPU (cold 2–6 ms); the lazy chunk resolves live in `ChatAgentDO`; runtime `Error.stack` is never remapped (store `err.message` + a code, PLAN 3.5); `@ai-sdk/gateway` (135 KiB unminified) comes with `ai` although unused; the local startup profile over-predicts lazy-loading gains.
    - **Closed (owner-approved together):** `orvix-spike-bundle` deleted (URL 404 with error 1042; production `/api/health` 200; the same harmless Container-apps warning as in 0.9/0.10). `main` pushed (`ae614ac`, `69244a3`, `cad3bab`, `e485fa1`). CI run `47927279721` green: job 44 s (was 25 s), `check:bundle` 11 s, so the repeat count stays at 5. The closing commit was pushed with the owner's approval.

18. **Step 0.12 (owner, 2026-12-08; PLAN 0.12):**
    - **Audit (read-only):** no ADR is Proposed or under revision. Stale text was fixed:
      - PLAN B1 chain order, the C2 bindings, the 0.12 text, 3.1 (the `core-js-pure` install note) and 3.3 (the SQL pointer);
      - ADRs 0001–0005, 0007, 0008, 0010 and 0011;
      - the ledger (`→ 0.7` scale-to-zero pointer, rows without a step, Hyperdrive date and connection limit, activation log);
      - `docs/env.md` (planned bindings), `docs/architecture.md` (package boundaries aren't enforced yet) and the `CLAUDE.md` Commands heading.
    - **Inventory before the teardown:**
      - Workers `orvix-ai-crm` (1 deployment, the 0.4 build; 0 secrets), `orvix-spike-db` (`3de54668`; 0 secrets) and `orvix-spike-auth` (`d00b886f`; `BETTER_AUTH_SECRET`), both bound to Hyperdrive `325df803…`.
      - `orvix-spike-ai`, `-embed`, `-realtime` and `-bundle` → 10007.
      - `orvix-spike-phase0` is the account's only Hyperdrive config.
      - `origin` has only `main`, and `main` has no branch protection (a required `verify` check stays optional, owner).
    - **U1 (approved):** archive `spike/phase0` to `~/orvix-archive/spike-phase0-2026-12-08.bundle` (`git bundle verify`) before deleting it. The ADR results pointers name the bundle. The hybrid RRF SQL is copied into `docs/ai-orchestration.md` for 3.3.
    - **U2 (approved):** lead extraction uses `generateText` + `output: Output.object(…)` (`result.output`). `generateObject` is `@deprecated` in the installed `ai` 7.1.1 types.
    - **U3 (approved):** `ask` rules for `wrangler delete`, `wrangler hyperdrive delete` (bare/`pnpm`/`npx`), `git branch -D` and `git clean`. Prefix rules don't match an absolute-path binary (`…/node_modules/.bin/wrangler`), so this session's teardown relies on the owner's explicit batch approval.
    - **U4 (approved in principle):** redeploy `orvix-ai-crm` with `pnpm deploy:platform` at step 8, asking right before it.
    - **Part E question 4:** the agency brand is **Orvix Systems**, with a minimal SVG monogram/wordmark placeholder logo in 1.1.
    - **Cleanup method:** `gio trash spikes` (recoverable), never `rm -rf`. Hyperdrive is deleted by Claude with `wrangler hyperdrive delete` right after both spike Workers.
    - **Batch approval:** steps 1–4 run in sequence. Then pause for the owner's Neon delete and dashboard sweep (steps 5–6) before steps 7–9.
    - **Owner, steps 5–6 (2026-12-08):** Neon `spike-phase0` deleted (no child branches); the project shows `Branches: 1` (`production`, default) and its roles list only `neondb_owner`. Cloudflare: Workers & Pages lists only `orvix-ai-crm`; Durable Objects 0 namespaces; Hyperdrive 0 configurations (the UTC-day counter showed 1,742 / 100,000 queries, from the spike runs earlier that day); AI Gateway `default` intact ($0.00, 0 errors).
    - **Owner, steps 7–9:** approved, plus U3 hardening: the ask rules became wildcard-prefix patterns, so absolute-path binaries prompt too. The push was approved once all exit checks are green.

19. **Step 1.1 (owner, 2026-12-08; PLAN 1.1, ADR-0012, `docs/design-system.md`):**
    - **Upgrades U1–U7 approved:**
      - U1: two brand layers through nested `data-preset` scopes.
      - U2: build-time OKLCH generation.
      - U3: WCAG 2.2 AA gate in `white-label:validate`; APCA advisory.
      - U4: Inter + one display face, self-hosted.
      - U5: worldwide-ready CSS.
      - U6: copy limits.
      - U7: brand-literal guard.
    - **Local-only rule (owner):** no Claude Artifacts or `claude.ai` tools. Previews live in `/tmp/orvix-previews/` on `127.0.0.1` (now in `CLAUDE.md`).
      - Before the rule, a private claude.ai artifact ("Orvix Systems — Step 1.1 design directions", 6 early artboards, owner-only) had been created. Claude can no longer delete it; the owner may delete it at claude.ai.
    - **First preview rejected** as a flat spec sheet. The owner shared 9 reference videos and 4 images; Claude studied them as local ffmpeg contact sheets (`/tmp/orvix-ref-frames/`) and rebuilt the preview as 3 full-bleed tabs. The owner approved the second preview.
    - **Owner decisions:**
      - **Lagoon** is the Orvix Systems palette; Navy, Cobalt, Brass & Pine, Harbour and Terracotta are client and vertical presets.
      - **Three-colour brand model** (`primary`, `secondary`, `tint`, optional `primaryDark`) replaces `primary` + `accent` (ADR-0012; PLAN C2.6 and 1.2 updated).
      - Kept as specified: the Spotlight tabs, the sliding glass switcher, the approval progress ring and the stateful controls.
      - Deferred: whether to ship a live in-app Appearance customizer. The tokens for presets and Light / Dark / System are recorded now.
    - **Delegated to Claude** under the guardrail "not too fancy at the expense of professionalism":
      - Direction **B · Assurance**: Source Serif 4 headlines, Inter UI.
      - Logo mark **1 · Orbit gap**, with the Tile variant for the favicon.
      - Restrained defaults: ambient glow 0.35, blur 20 px, 5% glass sheen, one underglowing action per view.
    - **Two spec notes (owner) recorded in `docs/design-system.md` §11:**
      - The upload capsule fades its idle label out before showing "Uploaded".
      - Hold-to-confirm uses a dual-layer `clip-path` label.
    - **Research and findings (2026-12-07/08):**
      - Fontsource Inter 5.3.0 ships the optical-size axis (opsz), so the open question from U4 is resolved.
      - Relative colour syntax is Baseline only since 2024-09, and `contrast-color()` only since 2026-04 (black or white only), so colours are generated at build time.
      - `prefers-reduced-transparency` isn't supported in Safari, so the app offers a "Solid surfaces" switch.
      - The danger red `#be2323` measures 2.97:1 on dark cards → dark `--danger-text` `#ff8a80` (7.92:1).
      - Glass text needs a tint of at least 0.86 in light mode and 0.80 in dark against the worst-case backdrop.
      - Ctrl+J is reserved by some browsers on Windows and Linux, so the assistant button always works; a fallback key is decided in 1.6.
      - `motion/react` isn't needed: springs are CSS `linear()` (Baseline since 2023-12).
    - **Fonts used in the preview** (2-day rule): `@fontsource-variable/inter` 5.3.0 and `@fontsource-variable/source-serif-4` 5.3.1, OFL. 5.3.1 / 5.3.2 were inside the 2-day window on 2026-12-08. 1.5 re-resolves.

20. **Step 1.2 (owner, 2026-12-08; PLAN 1.2, ADR-0013, ADR-0008):**
    - **Upgrades U1–U5 approved:**
      - U1: `verticals/<key>/` and `agency/` are workspace packages with their own validation tests.
      - U2: `LeadStage` and `ResourceKind` live in `packages/contracts`; `pipeline.stages` relabels the fixed stages.
      - U3: `turbo boundaries` in `pnpm verify`, with tag rules mirroring `docs/architecture.md`.
      - U4: declarative field lists for `qualification` and `catalog.attributes`, compiled to Zod and JSON Schema.
      - U5: a required `agent.disclosure` (EU AI Act Art. 50(1), in force since 2026-08-02).
    - **Validation rules approved as proposed**, including the extra copy limits (FAQ question ≤ 80, 3–8 FAQs, eyebrow ≤ 32, CTA headline ≤ 8 words, buttons ≤ 24 characters), strict seeds, SVG checks, `Intl.Segmenter` word counts, IANA Area/Location zones and the 6,000-character prompt limit.
    - **Markets (owner):**
      - The agency is globally neutral in US English (`en-US`); design-system §12 updated from UK spelling.
      - Real estate is the US market: `en-US`, USD, `America/New_York`, sq ft; Buyer / Showing / Agent / Property; stages New inquiry / Qualified / Showing booked / Offer accepted / Closed lost.
      - The second demo vertical (clinic, 4.5) uses a European or UK locale (PLAN Part A and 4.5, `docs/white-label.md`).
    - **Demo brand (owner):** **Cairnfield Realty** (fictional, always badged "Demo"), Brass & Pine, sans headings, roof-chevron mark. It replaces "Northfield Estates" in `docs/design-system.md`.
    - **Dependencies (owner-approved):** `zod` 4.6.7 and `fast-check` 4.11.0 (with `pure-rand` 8.4.2) joined the pnpm catalog, as did `tsx` 4.23.15 (platform moved to `catalog:`). `pnpm install` added 3 packages and no build scripts.
    - **Implementation choices (within the approved plan):**
      - No schema defaults or transforms, so the parsed config equals its source and runtime code never parses. Seed paths and `roundness` are written out explicitly, and seeds accept either hex case.
      - Logo assets are `aria-hidden` with no embedded name (Biome 2.6's `noSvgWithoutTitle` applies to `.svg` files). The text wordmark is the accessible name.
      - US content choices: fair-housing rules in `system.md`, "Neighborhood demographics or crime" out of scope, buyer-side services only (no valuations or mortgage advice).
    - **Found by the new tests and fixed before the commit:**
      1. An invalid locale crashed the cross-field rules. Zod 4 still runs parent refinements after a child refinement fails; this is now guarded and fuzz-tested.
      2. The SVG `href`/`url()` patterns rejected `#fragment` links: an optional quote let the lookahead see `"`.
      3. `Intl` accepts the locale `english`, so a 2–3-letter language is now required.
      4. Multi-select values could repeat; duplicates are now rejected.
    - **Flagged for later steps (no action now):**
      - Gemini/Groq JSON Schema limits for extraction (3.6).
      - Seed/eval file existence (1.4 / Phase 3).
      - `chunks.tsv` is hard-coded to `'english'`: a per-tenant full-text-search language for non-English verticals (2.1).
      - Achromatic seeds have no OKLCH hue (1.5 property tests).
      - Demo dates go stale, so fixtures should use relative dates (1.4).

21. **Step 1.3 (owner, 2026-12-08; PLAN 1.3, ADR-0014, ADR-0013 revised):**
    - **Upgrades U1–U7 approved:**
      - U1: endpoint registry (`ENDPOINTS`, 31 entries; first recorded as 32, corrected in 1.4a): the checklist for MSW (1.4) and Hono routes (2.11).
      - U2: client code uses `import type` plus the Zod-free `@orvix-ai-crm/contracts/values`; `"sideEffects": false`; standard Zod stays.
      - U3: RFC 9457 `application/problem+json` with a `code` extension; status = `ERROR_STATUS[code]`; `type` = request origin + `/problems/<code>`. The Worker's unknown-path 404 changed from `{"error":"not_found"}` to a problem.
      - U4: LLM-portable tool inputs (`llmSchemaProblems`), no server-derived keys, trimmed model views. **Owner refinement:** LLM money fields are whole units of the tenant's currency (`…WholeUnits`), described without naming a currency; REST stays in minor units.
      - U5: `[[c3]]` citation handles, per conversation, mapped to real IDs on the server.
      - U6: `reschedule_booking` + `cancel_booking` replace `reschedule_or_cancel` (PLAN, `CLAUDE.md`, `docs/ai-orchestration.md` updated).
      - U7: `Slug`, `FieldKey`, `Currency`, `TimeOfDay`, `TimeZone`, `WeeklyHours`, `WEEKDAYS`, `dayHoursProblems` moved to contracts unchanged; config re-exports them (151 tests still green).
    - **Decisions D1–D3 approved:** one booking service with chat (tool-call ID as idempotency key) and REST (`POST /api/bookings`, client UUID; `GET /api/availability` for the slot picker) entry points; the server resolves dates from `when` + optional `fromDate`/`toDate`; approval cards show only server-verified `SlotOffer`s.
    - **Portfolio and outreach standard (owner):** Orvix's flagship portfolio piece and a live white-label template for cold outreach. Listings carry galleries (cover-first images with alt and intrinsic size), an optional walkthrough clip, a display address, a rich description, highlights and a sale/rent `priceInterval`; resources carry `roleTitle` and `avatarUrl`; media URLs are root-relative or `https:` only. Media fetching, local optimization and a license manifest are recorded for **1.4** (PLAN 1.4).
    - **Dependencies:** `fast-check` (catalog, already in the lockfile) as a contracts devDependency; `@orvix-ai-crm/contracts` as a platform dependency. The lockfile gained 6 lines, 0 new packages.
    - **Schema consequences for 2.2 (PLAN C2.1 updated):** `resources.key/role_title/avatar_url`; `catalog_items.price_interval/description/highlights/location/media`; `leads.budget_min_cents/budget_max_cents` and `source[agent|widget|admin|seed]`; `documents.status[pending|ready|failed]`.
    - **Flagged for later steps:**
      - Provider acceptance of the tool schemas, incl. the `type: [X, "null"]` form Zod emits for nullable booleans (3.1/3.4).
      - AI SDK names for the tool-output-to-model hook and `UIMessage` data parts on the installed `ai` (3.4/3.5).
      - Turnstile token length (2,048 cap in the contract) and its ledger row (3.8).
      - Slot-token format and length (2.5; the contract caps at 256 URL-safe characters).
      - Better Auth user IDs are opaque strings, not UUIDs, unless 2.9 configures otherwise (`UserId`).
      - Stable fixture keys for eval citations, e.g. `catalog:maple-st-3bed` (1.4/2.2).
      - **1.4 media guardrails (Claude):** read each source's license before use and add a ledger row (public-repo redistribution, identifiable people); real people's photos as named agents may imply endorsement, so the headshot approach goes to the owner first; street addresses stay fictional.

22. **Step 1.4a (owner, 2026-12-08; PLAN 1.4a/1.4b, ADR-0013 and ADR-0014 revised, new ADR-0015):**
    - **Upgrades U1–U9 approved** (as proposed): U1 sale/rent `priceInterval` search filter; U2 lead `budgetInterval` (C2.1 `budget_interval`); U3 `MediaImage.variants`; U4 rentals in the real-estate config; U5 UUIDv5 fixture IDs; U6 relative time; U7 honesty labels; U8 fair-housing scan; U9 split into 1.4a and 1.4b (one commit each).
    - **Owner addition:** a structured `credit` on `MediaImage` and `MediaVideo` now, so 1.4b doesn't change contracts.
    - **Agent avatars:** option A, monograms from initials and brand tokens; `avatar` stays for consented client photos.
    - **Market:** Atlanta metro (Midtown, Old Fourth Ward, Virginia-Highland, Decatur, Brookhaven, Roswell), `America/New_York`.
    - **Boundaries:** `config → core` and `platform → vertical` approved (`agency` is not in the platform's list).
    - **1.4b media plan (revised):** Pexels paused new API keys, so listing photos come from the **Unsplash API, hotlinked** (Imgix variants, `ixid` kept, `download_location` pinged, `credit` with UTM links, CSP `img-src https://images.unsplash.com`), and three clips from the **Coverr REST API** (`filter=is_ai_generated:false`, `PATCH /videos/:id/stats/downloads`), transcoded locally and self-hosted. Keys `UNSPLASH_ACCESS_KEY` and `COVERR_API_KEY` are in the owner's shell only (`docs/env.md`). Visual sign-off on `127.0.0.1` before the 1.4b commit.
    - **Implementation choices (within the approved plan):**
      - Lead term "Client"; `won` stage label "Deal agreed"; qualification `lookingTo` (buy / rent / either); `budgetInterval` reserved as a lead key.
      - Resource role titles: Maya Chen "Senior Buyer's Agent", Daniel Ortiz "Leasing and Relocation Agent", Priya Raman "Buyer Consultant".
      - Booking references `CR-XXXXXX` from the brand's initials (`bookingReference` in config), never a brand literal.
      - Qualification dates may be relative (`"+45d"`).
      - MSW handlers are generated from `ENDPOINTS` with `*`-prefixed paths; the vertical seed reaches the browser through `apps/platform/plugins/vertical-seed.ts` (`virtual:orvix-seed`, standard seed layout only).
      - Mock telemetry uses `mock: …` model labels and the SHA `0000000` (no model IDs outside env/config).
    - **Research (2026-12-08; ledger "Demo content sources" recorded before use):**
      - MSW **3.0.9** (2026-12-05; 3.0.10 was inside the 2-day window): subpath imports, `onUnhandledFrame`, `msw/vite`, no install scripts, Node ≥ 22.12; handler `info.method`/`info.path` confirmed by a probe. `pnpm install` added 50 packages; the deprecated `node-domexception` warning comes from `wrangler → cloudflare → formdata-node`, not MSW.
      - Zillow figures per area (via web search of zillow.com pages; the data page was refused): `seed/market-notes.md`. Zillow's "Decatur, GA" value covers the wider postal area, so City of Decatur listings were priced against neighbouring Zillow neighborhoods.
      - Nominatim: 22 invented street names → 0 matches; 3 real streets → matches (positive controls); 25 requests at ≥ 1.1 s, generic User-Agent, cached.
      - AI SDK UI message stream: SSE `data:` JSON chunks, `data: [DONE]`, header `x-vercel-ai-ui-message-stream: v1` (docs read; re-check against the installed `ai` in 3.5).
    - **Found and fixed:** the endpoint registry has **31** entries (1.3 notes said 32; nothing missing; PLAN, ADR-0014 and this log corrected).
    - **Flagged for later steps:**
      - 1.6: MSW boot in `vite preview` (`msw/vite` is a no-op in production builds).
      - 1.14: route `images.unsplash.com` to a local cache in Playwright for stable baselines; 1.8–1.10: a fallback if a hotlinked photo is withdrawn.
      - 2.2/2.10: seed bookings go stale once written to Neon; re-anchor on sandbox clone or re-seed on deploy (no cron).
      - 2.4/2.5: the mock slot engine and unsigned `mock.` tokens are replaced by the core engine and HMAC tokens.
      - The repo has no `LICENSE` file; a code license is a separate owner decision (media credits say third-party media isn't covered by any repo license).

23. **Step 1.4b (owner, 2026-12-08; PLAN 1.4b, ADR-0015 revised):**
    - **Approved at the start:** about 74 photos in a 5/3/1 layout; read the rate limit from headers and cache every search in `/tmp/`; probe `fm=avif` (it works); strictly exclude Unsplash+; notes for 1.7–1.15; Coverr via REST only (`x-api-key`, `is_ai_generated:false`), keyframes inspected before downloading originals; two local sign-off gates.
    - **Gate 1:**
      - D1 **layout B**: featured listings are the farmhouse, the corner condo and `midtown-two-bedroom-apartment`.
      - D2: the Raleigh NC farmhouse set.
      - D3: `TOW873` → `MOD364`.
      - Delegated swaps: `ROO447` (Space Needle) → `ATL913`; the condo clip `YHI6C5bKcq` (downtown Los Angeles) was dropped.
      - Posters must be a bright mid-clip frame.
    - **Clips: two (owner, via a question after 48 Coverr searches).** The farmhouse and the 2-bed apartment get clips; the corner condo is a photo-only flagship. The media rule became "clips only on featured listings".
    - **Implementation choices (within the approved plan):**
      - 3:2 centre crops (`w`/`h`/`fit=crop`), AVIF q50 / WebP q70 at 960 and 1920 px, WebP 1920 `url`.
      - Alt text written per photo and added to the fair-housing scan.
      - `media/credits.json` (photo provenance) and `media/clips.json` (clip sources, trims, credits).
      - `checkMedia` in both `fixtures:validate` and `white-label:validate`.
      - `pnpm media:build`: SHA-256-checked originals, CRF raised until ≤ 4 MiB, poster in the middle half of the clip with luma ≥ 80, content-hashed names; reproducible, and the catalog changes only after every clip builds.
      - Clip URLs use the avatar convention `/media/<key>/<file>`; serving them is a 1.6 note.
    - **Gate 2 (owner, 2026-12-08):** signed off the final page (cards, galleries, clips, credits); one local commit approved, with the push asked for separately.
    - **Pushed (owner-approved):** `3d6dd9a`, CI run `48123016672` green (section 1).

24. **Step 1.5 plan (owner, 2026-12-08; PLAN 1.5a/1.5b, ADR-0012 revised, new ADR-0016):**
    - **D1:** the 6-step `--ramp-*` is replaced by **12-step OKLCH scales** (`primary`, `secondary`, `neutral` from the tint hue), separate for light and dark, with their own checks (steps 11 and 12 on steps 1–2 ≥ 4.5:1, step 8 on step 1 ≥ 3:1, step 9's label ≥ 4.5:1). Semantic tokens must still equal the 1.1 output (golden test).
    - **D2:** primitives on **Base UI 1.9.0** through the shadcn CLI (pinned, scaffolding only); no `tw-animate-css`, no `sonner`.
    - **D3:** 1.5 is split into **1.5a** (token engine, nested white-label scopes, zero-flicker head script with CSP hash, fonts, Tailwind v4 pipeline, guards, browser tests) and **1.5b** (primitives and craft layer). Each has its own `127.0.0.1` gate, commit and push approval.
    - **D4:** **Vitest browser mode** (Playwright provider) + `axe-core` in `packages/ui`, run by `pnpm verify` and CI; CI caches the Playwright Chromium binary keyed by the Playwright version (owner).
    - **U1–U8 approved as a batch:** U1 `--sidebar-ring` and ring checks on every surface (measured before the change: Lagoon ring on the light sidebar 2.33:1, Brass & Pine 1.74:1, minimum 3), rings drawn with `outline`, `forced-colors` fallbacks, 24 px minimum targets (44 px on touch); U2 self-hosted Latin + Latin Extended fonts only, Inter weight-only file, metric-matched fallbacks verified with `@capsizecss/unpack`, OFL licences shipped (**the owner picks Source Serif 4 optical-size 122 KB vs weight-only 51 KB at the 1.5a gate**); U3 theme cross-fade via a same-document View Transition; U4 `--color-*: initial` plus brand-literal and logical-property guards; U5 opt-in `glow` budget; U6 `/__preview/*` only in dev and `ORVIX_PREVIEW=1` builds; U7 budgets (client CSS ≤ 32 KiB gzip, initial JS ≤ 250 KiB gzip, font bytes reported); U8 boundaries `ui → core, contracts` and `platform → agency`.
    - **Execution order (owner):** archive the 1.1 generator, golden JSON, bookkeeping, a local pre-use docs commit (not pushed), then build 1.5a and **pause before committing it** for the local gate.
    - **Done at the start:** `/tmp/orvix-previews/step-1-1/` and `_vendor/` copied to `~/orvix-archive/previews/` (`diff -rq` identical; generator sha256 `85e47c3b…`). A scratch copy of the generator reproduced `tokens.css` byte for byte (197 checks, 0 failures) and was converted to `packages/core/src/color/__fixtures__/golden-1.1.json` (6 presets × 2 modes × 28 semantic tokens + the 197 checks; `--ramp-*` and the preview-only `--swatch-*` omitted).
    - **Flake fixed before the docs commit:** `pnpm verify` failed once on `config` → `seed.test.ts` "keeps upcoming bookings in the future…" (300-run property, ~1.2 s alone) timing out at Vitest's 5 s default with 21 turbo tasks on 4 cores (the 1.2 gotcha). It now has `{ timeout: 30_000 }`, like `schema.test.ts`; the other property tests run well under the limit. `pnpm verify` then passed 21/21.

25. **Step 1.5a gate (owner, 2026-12-09; PLAN 1.5a, ADR-0012 revision 1.5, ADR-0016):**
    - **Signed off** the `127.0.0.1` review page (`/__preview/tokens`).
    - **Font:** Source Serif 4 **optical-size file** (122 KB Latin; first load with Inter 166.62 KiB), recorded as a failing `check:bundle` budget of **170 KiB** (≈ 2% headroom; a 160 KiB probe failed as expected).
    - **CI:** the workflow caches `~/.cache/ms-playwright` keyed `<os>-playwright-<version>-headless-shell` (the version read from the installed `playwright`); a miss runs `playwright install --with-deps --only-shell chromium`, a hit relies on the runner image's Chrome libraries. First exercised on the next push.
    - **Implementation choices reported at the gate:**
      1. Presets live in `packages/core` (not `config`): `ui` may depend only on `core`/`contracts` (U8), and its browser tests need them.
      2. Two repairs act only on failing pairs (the light link refit against the chip; the dark glass darkened in 1% steps for bright dark primaries), so the presets are unchanged and every one of 27,220 seed triples fits. The approved "unfittable seed" probe was therefore run by temporarily tightening a threshold.
      3. Vite 8's config loader can't import workspace TypeScript, so `plugins/theme.ts` runs `plugins/theme-data.ts` through tsx; `@orvix-ai-crm/ui/build` is the DOM-free build-time entry.
      4. Preview utilities have their own stylesheet (`@source not "./preview"`): production CSS 6.46 vs 8.62 KiB.
      5. `check:bundle` refuses a deploy redirect outside the app's `dist/` (a preview build with `--outDir` repoints it).
      6. The head script sits right after `<meta charset>`; `theme-color` follows the painted canvas.
      7. Chrome headless shell 1255 (282 MB) installed locally with `--no-remove`.
    - **Teardown:** the review server (PID 267566) was stopped; port 4515 refuses connections. `/tmp/orvix-previews/step-1-5a/` and `/tmp/orvix-1.5a/` are scratch on tmpfs.

26. **Step 1.5b (owner, 2026-12-09; PLAN 1.5b, ADR-0016 "1.5b additions", `docs/design-system.md` §3, §10, §11, §15):**
    - **Before coding:** static hover and focus states through `data-force-state` (a `hover` / `focus-visible` variant override; recommended option chosen).
    - **Gate:** signed off. **Select focus-guard finding accepted** as Base UI's intended focus management; `aria-hidden-focus` stays active everywhere else (a browser test allows it only on `[data-base-ui-focus-guard]` while a Select is open; another proves a planted case is still flagged).
    - **Versions (2-day rule, cutoff 2026-12-06 19:46 UTC):** `@base-ui/react` 1.9.0, `class-variance-authority` 0.7.1, `clsx` 2.1.1, `tailwind-merge` 3.7.3, `lucide-react` **1.88.0** (1.89.0 was a day old); React 19.3.1 as a ui peer; `@vitejs/plugin-react` 6.3.1 for the ui tests. `lucide-react` also added to the platform for its screens (same version, no new lockfile package).
    - **Implementation choices reported at the gate:** the pinned shadcn CLI only printed `base-nova` sources into `/tmp` (no `components.json`, `tw-animate-css` or `shadcn/tailwind.css` in the repo); `BrandScope` gives each nested scope a body-level portal host; Sheet is a Base UI Dialog with logical sides; the target test requires a centred 24 px circle (44 px on touch) and axe's `target-size` is enabled; production CSS skips ui test sources.
    - **Findings that changed code:**
      1. Lightning CSS rewrites `:dir(rtl)` into `:lang(ar, he, …)` lists, so RTL broke only in builds (the Spotlight beam sat 700 px off-screen). RTL rules use `[dir="rtl"]`; the guard bans `:dir(`.
      2. Chromium 159 (headless shell 1255) crashes the renderer when a View Transition starts inside an iframe while a CSS transition starts (5/5 in an iframe, 0/5 top-level). The appearance runtime now cross-fades only in a top-level document (1.5a runtime change; its test now asserts no View Transition in the test iframe).
      3. Base UI's `Toast.Close` is focusable while `aria-hidden`; our Toaster removes it from the tab order until the stack expands.
      4. Base UI keeps a closed Select mounted for typeahead.
      5. Vite discovered the new deps mid-run and reloaded the browser tests; the ui config pre-bundles every third-party import found in `src`.
      6. Visual fixes before the gate: the capsule sheen poked out of the curve (now full-height, fading at 50%), Loading looked disabled, equal-height cards opened a gap under the title (`content-start`), four tabs overflowed at 390 px (they scroll).
    - **Teardown:** the review server (`127.0.0.1:4516`) was stopped; port 4516 refuses connections. `/tmp/orvix-previews/step-1-5b/` and `/tmp/orvix-1.5b/` (gate checker, scaffold, shots) are scratch on tmpfs.
    - **Pushed (owner-approved, 2026-12-08 22:38 UTC):** `13fa34d`; CI `48178573476` green with the first Playwright cache hit (section 1). The 1.5a push checklist is closed: the cache-hit path launches Chromium without `install-deps`.

27. **Step 1.6 plan (owner, 2026-12-09; PLAN 1.6, new ADR-0017, `docs/design-system.md` §11):**
    - **D1–D9 approved as recommended:** the workspace brand from the session (`/api/me` → `tenant.verticalKey`, plain `/app/*` URLs); no widget routes in 1.6; the Appearance sheet limited to mode, surfaces, motion, density and text size; mobile top bar + bottom dock with More sheet; TanStack Query in the entry; count badges deferred; guest-only profile; Alt+J fallback on Windows and Linux; a pre-use docs commit, then one gate and one commit.
    - **U1–U6 approved:** file-based routing with `autoCodeSplitting` and a committed, drift-checked `routeTree.gen.ts`; a Base UI `Dialog` + `Autocomplete` command menu (no `cmdk`); `msw/vite` `worker-only` in dev/preview builds only, plus `check:bundle` production guards (no service worker, MSW code or seed data); `_headers` immutable caching; the `virtual:orvix-brands` registry; our own focus, announcement and title handling.
    - **U4 owner condition:** `/media/*` gets `public, max-age=31536000, immutable` only because media names are content-hashed (checked: `pnpm media:build` names are `<stem>-<10 hex>.<ext>`); the media plugin fails the build on an unhashed name, and unhashed media would use `public, max-age=86400, stale-while-revalidate=604800`.
    - **Dependencies (2-day rule, cutoff 2026-12-06 22:47 UTC):** `@tanstack/react-router` 1.171.0 (2026-12-05; core 1.172.0), `@tanstack/router-plugin` 1.170.1 (2026-12-05, dev), `@tanstack/react-query` 5.108.6 (2026-12-06; 5.108.7 from 2026-12-08 is inside the window).
    - **Research (2026-12-08/09):** automatic code splitting needs file-based routing and the plugin before `react()`; the router has no built-in focus management or announcements (TanStack/router#918); the installed `msw/vite` emits `mockServiceWorker.js` into any client build that loads `virtual:msw` (read from its source); `_headers` allows 100 rules / 2,000 characters per line, comma-joins duplicate headers silently, and doesn't apply to Worker responses (ledger row added before use).
    - **Execution order (owner):** bookkeeping and this local pre-use docs commit; build 1.6 and run the full verification (incl. negative probes, the dev-server route check and the scripted checker); serve the `127.0.0.1:4517` gate with a contact sheet and the live server; **pause before committing 1.6**.

28. **Step 1.6 gate (owner, 2026-12-09; PLAN 1.6, ADR-0017 "Gate", design-system §11):**
    - **Signed off** the `127.0.0.1:4517` review (contact sheet with 93 screenshots plus the live build).
    - **Deviations approved:** (1) the agency mobile menu arrives with 1.7's section links; (2) `?panel=` holds one value, so at ≥ 1680 px with both panels open it names the last one opened and a reload restores that one; (3) the checker exempts the console output of the deliberate `?mock=session.me:INTERNAL` error demo; (4) standard bidi punctuation for English copy under the preview-only `?dir=rtl`.
    - **Ledger:** the `_headers` row is VERIFIED locally (`vite preview` applies it); re-check live on the next deploy.
    - **For 1.9 (owner):** a subtle horizontal-scroll cue (edge fade, logical) on the pipeline board, whose fifth column overflows at 1440 px.
    - **Implementation choices reported at the gate:** shell primitives in `packages/ui` stay router-agnostic (links through Base UI `render`); the brand registry's types live in `src/client/shell/brand-types.ts` and the logos resolve through each brand package's `./assets/*` export (the agency doesn't export `package.json`); the router is a static import (a dynamic one would have hidden it from the first-load measure); `RootErrorBoundary` has its own module so the error screens stay lazy; the seed markers in `check:bundle` are listing titles and lead emails (the seed files carry keys, not IDs); `?mock=<endpoint>:<CODE>` forces a declared problem in dev/preview builds.
    - **Findings that changed code:** the 1.4a seed plugin's `addWatchFile(<folder>)` broke Vite 8's dev import analysis (HTTP 500 for `virtual:orvix-seed` once MSW first booted in a browser); the command search input had no ring (its row now carries one); axe `label-content-name-mismatch` on the "Esc" close button (its visible text now starts the name); the collapsed rail's grids sized to long labels and pushed the current pill out (`grid-cols-1`); the 390 px agency header wrapped the lockup; duplicate "Demo" chips and "Saved on this device" copy.
    - **Teardown:** the dev server (port 5179) and the review server (PID 329540, `127.0.0.1:4517`) were stopped; both ports refuse connections. `/tmp/orvix-previews/step-1-6/` (build + `__review/`), `/tmp/orvix-previews/step-1-6-review/` and `/tmp/orvix-1.6/` (checker, probes, logs) are scratch on tmpfs.
    - **Pushed (owner-approved, 2026-12-09 00:46 UTC):** `f2b1233` + `4d6cba0`; CI `48199023334` green (section 1). The 1.6 push checklist is closed: the route-tree drift step and the 116 browser tests ran in CI.

29. **Step 1.7 plan (owner, 2026-12-09; PLAN 1.7, ADR-0017 "Revision 1.7", ADR-0001, ADR-0013 "Revision 1.7"):**
    - **D1–D9 and U1 approved as recommended:**
      - **D1:** prerender `/` in-house with `react-dom/static` during `vite build` (no new dependency); the client hydrates `/` after `router.load()`. A probe comes first; if hydration misbehaves, the client replaces the markup instead, with CLS 0 proven.
      - **D2:** static route shells (`app.html`, `app/<page>.html`) plus `404.html`, and `not_found_handling: "404-page"`, so deep links into `/app/*` never paint the landing page and unknown paths get a real 404 status with no Worker call. The fallback is a Worker-served shell.
      - **D3:** `AgencyConfig` gains `copy` (the shared `CopySchema`) and `landing` (SEO with `siteUrl`, trust row, steps, section titles, featured verticals).
      - **D4:** the landing uses self-hosted clip stills only (no third-party request on `/`, no Unsplash `preconnect`; this replaces the 1.4b note for `/`); Unsplash covers stay in the widget and workspace.
      - **D5:** hero scenarios come from the vertical's replay transcripts through a small build-time module, labelled "Replay"; `check:bundle`'s seed-leak markers skip the showcased keys and still catch a full seed leak.
      - **D6:** the proof strip shows guarantees only; metric tiles appear once measured eval results exist, and the gate shows them with a preview-only "Demo" sample.
      - **D7:** with one vertical, the showcase renders a single Cairnfield Realty card (no "coming soon"); 4.6 adds the switcher.
      - **D8:** no `/api/warm` call in 1.7 (G1); it joins when the route exists (Phase 2).
      - **D9:** a local pre-use docs commit, then one gate and one 1.7 commit (split only if the D1/D2 probes warrant it); the push is asked for separately.
      - **U1:** `check:bundle` gains failing checks: initial JS plus the landing chunk ≤ 250 KiB gzip (moved forward from 1.15), the landing is prerendered (one `<h1>`), still exactly one inline script, every route shell exists with `noindex`; it reports the landing HTML gzip.
    - **Owner check on D2:** the `vite preview` probe must show that a direct load of `/app/<unknown>` still renders the workspace 404 inside the shell; ADR-0017 notes how future nested or parameterized `/app/*` routes (1.9–1.10) interact with `404-page`.
    - **Also approved:** the agency mobile navigation sheet, a locally captured 1200×630 Open Graph image, an SVG favicon, `robots.txt`, `sitemap.xml`; zero new dependencies.
    - **Research (2026-12-09):** Cloudflare's SPA mode answers every unmatched path with the root `index.html` (so a prerendered `/` would paint on `/app/*` deep links); `404-page` serves "the nearest `404.html` … with a `404 Not Found` status", and with a Worker plus a compatibility date ≥ 2025-04-01 navigation requests don't invoke the Worker; `auto-trailing-slash` (the default) serves `file.html` at `/file` with 200 (ledger row added before use). TanStack Router documents hydration only for its SSR setup, hence the probe. React's `react-dom/static` `prerender` / `prerenderToNodeStream` wait for Suspense before resolving. Exclusive `<details name>` accordions are supported from Chrome 120, Firefox 130 and Safari 17.2 (not needed: the FAQ allows several open answers).
    - **Execution order (owner):** this bookkeeping and the local pre-use docs commit (not pushed); the D1/D2 probes; build 1.7; full verification (incl. the 6 negative probes and the scripted checker across 390/768/1440/1920, light/dark, reduced motion and RTL); serve the `127.0.0.1:4518` gate (contact sheet + live server) and **pause before committing 1.7**.


30. **Step 1.7 gate (owner, 2026-12-09; PLAN 1.7, ADR-0017 "Revision 1.7", ADR-0013, ADR-0001, `docs/security.md`, design-system §11):**
    - **Signed off** the `127.0.0.1:4518` review (contact sheet with 25 screenshots, the copy, all four widths in light and dark), including the reported implementation choices:
      - showcase keys live with the vertical (`VerticalConfig.showcase`, 1–3 scenarios, 0–2 listings);
      - one `virtual:orvix-landing` module;
      - `pnpm white-label:validate agency`, plus a build that refuses invalid agency copy;
      - display strings formatted at build time;
      - no `fetchpriority="high"` on the hero still (the `<h1>` is the LCP element at every width);
      - dev keeps the SPA fallback;
      - the build report is tied to its `index.html`;
      - `router.ssr` set when hydrating;
      - two load-related test timeouts raised to 30 s.
    - **Polish before the commit (owner):** no gap between a citation chip and the punctuation after it. The chip keeps inline-start margin only; 0 px measured for all 8 chips. `og.png` recaptured with the same chip.
    - **Inline style attributes (owner):** the `docs/security.md` note is corrected now; the CSP choice (`style-src-attr 'unsafe-inline'` vs hashed attributes) stays with 4.3.
    - **Findings that changed code:**
      - On Node the router takes its server path (`isServer` from export conditions), which needs its own memory-history router, and its scroll-restoration script would have been a second inline script.
      - The client must mark its router as hydrating (`router.ssr`) so its tree matches the server's.
      - `ThemeSwitch` read `document` during render.
      - `Segmented` showed no chosen segment before hydration.
      - Biome rejects `return void` inside `forEach` callbacks.
      - The Cloudflare plugin applies `404-page` in dev.
      - A prerender-less build left a stale report.
      - `fixtures:validate` didn't run the showcase check.
    - **Teardown:** the review server (`127.0.0.1:4518`), the probe server and the dev server (5179) were stopped; the ports refuse connections. Production was rebuilt, so `.wrangler/deploy/config.json` points at `dist/worker/wrangler.json` again. `/tmp/orvix-previews/step-1-7/` (build, `review/`, `__review/`) and `/tmp/orvix-1.7/` (checker, probes, logs) are scratch on tmpfs.
    - **Pushed (owner-approved, 2026-12-09):** `c12f232` + `dbd98b7`; CI `48219898872` failed on the browser-test pointer leak (1.7 gotchas), so the harness fix `b80b1a3` was pushed with the owner's approval; CI `48224312023` green (section 1). The 1.7 push checklist is closed: the prerender (a nested Vite SSR build plus `react-dom/static`) and the route shells ran in CI, `check:bundle`'s 14 checks passed (incl. the landing budget and the stale-report guard), 120 Chromium tests ran, and the route-tree drift step stayed clean.
    - **New, harmless build warning (CI and local):** Rolldown `INEFFECTIVE_DYNAMIC_IMPORT` for `shell/errors.tsx`, from the prerender's nested SSR build (`logLevel: "warn"`, build time only; not in 1.6's CI). It could be filtered in that nested build later. The live site isn't redeployed in 1.7; on the next deploy, re-check `404-page`, the shells and `_headers` live (ledger).

31. **Step 1.8 plan (owner, 2026-12-09; PLAN 1.8a/1.8b, new ADR-0018, `docs/design-system.md` §11 "Chat widget"):**
    - **D1–D8 and U1–U7 approved as recommended:**
      - **D1:** display components in `packages/ui/src/chat/` (router-agnostic, props only, contracts as types); logic in `apps/platform/src/client/chat/` (PLAN C2 puts chat, booking and property cards in `ui`).
      - **D2:** a view model shaped like AI SDK 7 `UIMessage` parts plus a small in-house UI-message-stream reader against MSW; **no `ai` or `@ai-sdk/react` in 1.8** (`ai` 7.1.3 and `@ai-sdk/react` 4.0.198 were a day old on 2026-12-09; `ai` peers Zod, which ADR-0014 U2 keeps out of widget code; `@ai-sdk/react` brings `swr` and `@ai-sdk/mcp`). 3.6 chooses `useChat` or the reader with measured bundle sizes.
      - **D3 (option A):** picking a time opens the approval card at once (server-verified `SlotOffer`, the listing from a server search result, contact fields) and books through the REST twin `POST /api/bookings` (ADR-0014 D1): no LLM call between the pick and the booking. A model-initiated `book_appointment` approval uses the same card with read-only details.
      - **D4:** a build constant: dev and `ORVIX_PREVIEW=1` builds show the composer (MSW); production keeps 1.7's samples without a composer until 3.6 flips it, so a Phase 2 deploy can't show a failing composer.
      - **D5:** the hero frame gets a fixed height per breakpoint with an internally scrolling log, a composer under the transcript and "Back to samples" (a visible change to the signed-off 1.7 hero).
      - **D6:** Unsplash covers come from a local `/tmp` cache through a preview-only MSW handler, so the scripted checker and the owner's live review make 0 external requests (1.14 reuses it).
      - **D7:** a 10-second Undo on a confirmed booking (REST cancel; the click is the approval), with a toast in the workspace only.
      - **D8:** split into **1.8a** (display components + all 19 deterministic states on `/__preview/chat/<state>`; gate, commit, push) and **1.8b** (both hosts, stream reader and state machine, the MSW scripted agent, bundle checks; gate, commit, push). The owner `/clear`s into a fresh session for 1.8b.
      - **U1** accessible streaming (the streaming message `aria-busy`; one polite announcement per completed message; `role="alert"` only for blocking errors; focus never moves on incoming messages). **U2** Stop and Retry (Retry keeps the draft). **U3** a safe in-house Markdown subset (paragraphs, lists, bold, italic; no links, images or HTML; unclosed markers stay text). **U4** `interactive-widget=resizes-content` plus a VisualViewport fallback for iOS Safari, and `field-sizing: content` for the composer. **U5** the Turnstile box reserved at the documented 300×65 `flexible` size (no Cloudflare script in 1.8). **U6** `check:bundle` fails if the chat chunk or Zod reaches the landing's first load, and reports the chat chunk. **U7** a mock booking emits `booking.created` (for 1.9's board).
    - **Owner notes:** (1) with D6, 1.8a includes a deterministic check that the 1.4b missing-photo fallback renders the brand-tinted placeholder and keeps the alt text and the credit; (2) for U4, verify that the viewport change causes no layout side effects on non-chat routes (`/` and `/app/*`). The viewport meta belongs to the hosts, so it lands and is verified in 1.8b; 1.8a ships the composer's `field-sizing`.
    - **States (19):** PLAN's 13 (idle, streaming, citations, property cards, slot picker, approval card, booked, `SLOT_TAKEN` alternatives, replay, rate-limited, Turnstile, error, offline) plus thinking, stopped, approval-busy, declined, replay-budget and turn-limit.
    - **Research (2026-12-09):** streaming text must not sit in a live region (announce completed messages through a polite status region; `role="log"` is polite by default; `aria-busy` support varies, so it only supplements); AI SDK tool parts use `approval-requested`, `approval-responded` and `output-denied` states, answered with `addToolApprovalResponse`; Turnstile sizes are normal 300×65, flexible 100% (min 300) × 65 and compact 150×140, with `appearance: "interaction-only"`; `field-sizing` became Baseline in June 2026 (Firefox 152); iOS Safari still lacks `interactive-widget` (WebKit bug 259770); Streamdown handles incomplete Markdown but ships Shiki and plugins. Sources are in ADR-0018.
    - **Execution order (owner):** this bookkeeping; the local pre-use docs commit (ADR-0018, design-system §11, PLAN 1.8a/1.8b; not pushed); build 1.8a; full verification (`pnpm verify`, `pnpm check:bundle`, `white-label:validate` real estate and agency, `fixtures:validate`, the negative probes, the Playwright + axe checker over all 19 states × both hosts × 390/1440 with 768/1920 spot checks, light/dark, RTL, reduced motion); serve the `127.0.0.1:4519` gate (contact sheet + live server) and **pause before committing 1.8a**.

32. **Step 1.8a gate (owner, 2026-12-09; PLAN 1.8a, ADR-0018 "Gate (1.8a)", design-system §11 "Chat widget"):**
    - **Signed off** the `127.0.0.1:4519` review (contact sheet with 314 screenshots and the live pages; all 19 states and 6 variants, hero and drawer, light and dark, 390 and 1440).
    - **Five choices confirmed:** (1) the Replay badge only on the two replay preview states (every mock reply in the 1.8b widget is labelled Replay); (2) the approval card at the end of its message, after the text; (3) "New conversation" in the hero header and the drawer's panel header; (4) both extra approval variants (assistant-requested, read-only; a time the server never offered, Book disabled); (5) **for 1.8b:** focus rings on the dock, segmented switcher and tabs become instant (their `transition-colors` fades `outline-color` over 140–220 ms).
    - **Also approved:** the side-panel width test waits for the end state (below).
    - **Implementation choices reported at the gate:** view-model types and `ChatThread` in `packages/ui` (presentational), formatting in the platform; chips glued to their word and punctuation; Sources lines name a document's section; an intrinsic grid for name and email (no container query); a stopped or failed answer hides a cut-off marker; the unsent bubble outlined at full contrast; `verifyApproval` accepts REST `SLOT_TAKEN` alternatives and defaults a picker's listing to the first searched listing cited in its message; MSW also boots on `/__preview/*` (the D6 cache); fixtures at Thu 10 Dec 2026 10:00 Atlanta time, "slot taken" alternatives nearest the taken time; `packages/ui` declares the contracts package (3 lockfile lines, 0 new packages).
    - **Findings that changed code:** the Chromium press-scroll in a `container-type` element (gate checker; "Not now" and "Book" clicks never landed in a scrolled conversation); the stopped answer's raw `[[c`; the unsent bubble's and the photo fallback's contrast; the preview bar's link targets; the slot chips' fading ring; chips wrapping away from their word; repeated document titles in the Sources line; truncated fields in the drawer.
    - **Side-panel test (1.7 gotcha, once more):** the stop hook's `pnpm verify:fast` failed once on "opens to its width" (0 instead of 344 px) while the gate checker drove Chromium in parallel. 0 of 19 instrumented reruns (8 alone, 8 four-way parallel, 3 full suites in parallel) reproduced it. The test now waits for the end state (width ≈ 344 px, up to 3 s) instead of for animations; a panel that never opens still fails.
    - **Carried into 1.8b (PLAN 1.8b):** the instant rings above; the phone sheet's initial focus on the composer, not the first header button; keep the checker's real mouse clicks in a scrolled conversation.
    - **Teardown:** the review server (`127.0.0.1:4519`, PID 424033 and its `workerd`) and two leftovers (the dev server's real node process on 5179 and its `workerd`, plus the first review server's node process: killing the shell wrapper's PID had left them running) were stopped; 4519 and 5179 refuse connections. Production was rebuilt, so `.wrangler/deploy/config.json` points at `dist/worker/wrangler.json`. `/tmp/orvix-previews/step-1-8a/` (builds, `review/`, the Unsplash cache) and `/tmp/orvix-1.8a/` (checker, probes, logs) are scratch on tmpfs.

33. **Step 1.8b (owner, 2026-12-09; PLAN 1.8b, ADR-0018 "Implementation (1.8b)", design-system §11):**
    - **Start (owner):** D1–D8 and U1–U7 were already approved (decision 31), so the owner asked to proceed directly after the bookkeeping (record the 1.8a push and CI, delete the temporary memory note, fix the hero-height test's duplicate key), and to pause before the commit for a hands-on review of the live hero and workspace assistant on `127.0.0.1`, with a 2-minute screen-reader checklist.
    - **Research (2026-12-09):** the AI SDK UI message stream names `tool-approval-request` (with `approvalId`, `toolCallId`; v7 adds `isAutomatic`), `tool-output-denied` and `tool-output-available`, confirmed against the AI SDK docs; the iOS keyboard fallback for fixed bottom elements is `innerHeight − (visualViewport.height + offsetTop)`, recomputed on `visualViewport` resize and scroll, with reports that iOS 26 can leave a stale `offsetTop` after the keyboard closes (so the lift applies only while a field has focus). No new service, limit or env var (ledger unchanged).
    - **Choices for the owner to confirm at the gate (within the approved plan):** (1) the suggestion chips are the vertical's showcase scenario labels ("Ask about homes", "Book a showing", "Renting with pets"), so no config field is added; (2) "Back to samples" starts a new conversation; (3) the hero's Replay badge labels live-mode answers (no label line); the drawer keeps its Replay row with the label; (4) the toolbar keeps hidden places for Replay and "New conversation" (hero) and the drawer's Replay row from the first send (CLS 0); (5) only the phone sheet opens on the composer (the tablet end sheet keeps Base UI's default focus); (6) the scripted agent books for the visitor when they give an email (the model-initiated approval path).

34. **Step 1.8b gate (owner, 2026-12-09; PLAN 1.8b, ADR-0018 "Gate (1.8b)", design-system §11):**
    - **Signed off** after testing hands-on: the live hero (`/`), the workspace assistant (`/app/pipeline`, Ctrl+J / Alt+J) and the contact sheet (`/__review/`, 54 + 314 screenshots) on `127.0.0.1:4520`, with the 2-minute screen-reader checklist.
    - **Six choices confirmed (decision 33):** (1) the suggestion chips reuse the showcase scenario labels (no config field); (2) "Back to samples" starts a fresh conversation; (3) the hero uses the compact Replay badge, the drawer keeps its Replay row with the explanation; (4) reserved places for the hero's Replay badge and "New conversation" and the drawer's Replay row (CLS 0); (5) only the phone sheet focuses the composer on open, the tablet sheet keeps the default focus; (6) the scripted agent opens the assistant-initiated booking card when the visitor gives an email.
    - **Also approved:** `fast-check` as a platform devDependency (already in the catalog; 3 lockfile lines, 0 new packages).
    - **Teardown:** the review server (`127.0.0.1:4520`, node PID 471080 and its `workerd` 471138) was stopped with `SIGTERM` to the node process; no vite or `workerd` process is left and 4520 is free. Production was rebuilt (`pnpm check:bundle`), so `.wrangler/deploy/config.json` points at `dist/worker/wrangler.json` again; then `pnpm verify --force`, both validators and `fixtures:validate` ran green on it. `/tmp/orvix-previews/step-1-8b/` (builds, `review/`, the 54-file Unsplash cache) and `/tmp/orvix-1.8b/` (checker, probes, logs) are scratch on tmpfs.
    - **Push:** one local commit (`Step: 1.8b`); the push to `origin/main` waits for the owner's approval, then the owner watches CI before `/clear`ing into 1.9.
    - **Pushed (owner-approved):** `af4d3d0`; CI `48315697252` green (section 1).

35. **Step 1.9 plan (owner, 2026-12-09; PLAN 1.9a/1.9b, new ADR-0019, ADR-0014 "Revision 1.9", ADR-0011 "Client (1.9b)", ADR-0017 "Revision 1.9", design-system §11 "Pipeline"):**
    - **D1–D9 and U1–U4 approved as recommended:**
      - **D1:** the fifth stage label stays "Closed lost" from config (the brief said "Closed"; "Deal agreed" is the won stage).
      - **D2:** split into **1.9a** (board, table, filters, lead drawer, menu and drag moves with Undo, scroll cue, `/__preview/pipeline/<state>`; gate `127.0.0.1:4521`) and **1.9b** (realtime client, live card moves including the Ctrl+J assistant's bookings, toast de-duplication, `?live=demo`, the New inquiry badge, Ctrl+K client search; gate `127.0.0.1:4522`). Each has its own gate, commit and push; the owner `/clear`s between them.
      - **D3:** the "Move to…" menu (card, table row, drawer) is the keyboard, screen-reader and single-tap path; dragging is for mouse and tablet touch; no dnd-kit keyboard sensor (WCAG 2.5.7: keyboard equivalence alone isn't enough).
      - **D4:** the Pipeline badge counts clients in New inquiry. **D5:** phones get stage tabs over snapping columns and no dragging. **D6:** five per-stage queries on the board (a single list paged at 50 would starve columns), one for the table. **D7:** optimistic moves, Undo for 10 s paused on hover or focus, rollback with Retry. **D8:** `?live=demo` in dev and preview builds. **D9:** no create or edit, no lead versioning (last write wins), no assignment, notes, bulk moves or custom stages.
      - **U1:** a `Board` primitive in `packages/ui` on `@dnd-kit/core` 6.3.1 (measured 13.9 KiB gzip vs `@dnd-kit/react` 0.5.3 at 34.0 KiB and Pragmatic drag and drop at 9.3 KiB). **U2:** `LeadListQuery` gains `urgency`, `source`, `sort`. **U3:** the brand registry gains the qualification labels. **U4:** `check:bundle` keeps dnd-kit and the drawer off the first load and the landing.
    - **Owner notes for 1.9a:** (1) the lead drawer and the assistant (or Appearance) panel are mutually exclusive, keeping the assistant's conversation, so the board is never squeezed by two panels at 1440 px; (2) opening or closing `?lead=` (close button, Esc, Back) keeps `view`, `q`, `urgency`, `source`, `stage` and `sort`.
    - **Probes P1–P2 approved** before building 1.9a; only a React 19.3 blocker in P1 reopens the library choice (pitch Pragmatic drag and drop first).
    - **Research (2026-12-09):** WCAG 2.5.7's Understanding document (a single-pointer alternative; its task-board example uses a pop-up move menu); Atlassian's Pragmatic drag and drop accessibility guidelines and GitHub Primer (an action menu covering every move, results in a live region); `pnpm view` for `@dnd-kit/core` 6.3.1 (2024-12-05), `@dnd-kit/react` 0.5.3 (2026-10-31, pre-1.0), `@atlaskit/pragmatic-drag-and-drop` 4.0.0 (2026-11-19); sizes measured with esbuild in a scratch install (`/tmp/orvix-1.9-research/`). No new service, limit or env var (ledger unchanged); the new build constant `__ORVIX_REALTIME__` arrives in 1.9b.
    - **Facts found in the code:** no client subscribes to `/api/realtime` yet (MSW's `ws.link()` handler and the store's events exist); `LeadListQuery` had only `stage`, `q`, `cursor`; `PATCH /api/leads/:id` takes `{ stage }` with no version; leads have no position (no sortable list needed); the brand registry had stage labels but no qualification labels; there's no create-lead endpoint.
    - **Bookkeeping done:** 1.8b's push and CI recorded from the CI log (section 1); the temporary memory note `step-1-8b-pushed` and its `MEMORY.md` line deleted.
    - **Execution order (owner):** this bookkeeping and the local pre-use docs commit (not pushed); P1 and P2; build 1.9a; full verification (`pnpm verify`, `check:bundle`, both `white-label:validate` runs, `fixtures:validate`, the negative probes, the checker across every state at 390/1440 with 768/1920 spot checks, light/dark, RTL, reduced motion, a real mouse drag, a touch long-press, a keyboard move, the scroll cue); serve the `127.0.0.1:4521` gate (contact sheet, live `/app/pipeline` and the state pages) and **pause before committing 1.9a**.

36. **Step 1.9a gate (owner, 2026-12-09; PLAN 1.9a, ADR-0019 "Implementation (1.9a)" and "Gate (1.9a)", design-system §11 "Pipeline"):**
    - **Signed off** after a hands-on walkthrough of `127.0.0.1:4521`: board drag and Undo, the edge fade, the Move menu, the client drawer with a live citation popover, the mutually exclusive `Ctrl+J` handoff, table sorting and filters, dark mode, the `/__review/` contact sheet (20 live + 118 state screenshots).
    - **Five deviations approved** (recorded in ADR-0019 and design-system §11): (1) the "Move to …" hint rides under the dragged card instead of at the column's end; (2) phones get real stage tabs with a swipe gesture; (3) the edge fade follows the scroll position, not sentinels; (4) uniform two-line table rows (name, then email or "No email given" / "No name given"; one truncated intent line, the full text on hover and in the drawer); (5) "Open details" in the Move menus of cards and table rows (the drawer's own Move menu, already the details, lists the stages only).
    - **Three out-of-scope fixes approved:** (1) the 1.5b monogram fix: letters that expand when upper-cased (`ﬀ` → `FF`, `ß` → `SS`) keep one grapheme, with two regression cases (fast-check's random seed found "ﬀ 0" → "FF0" in an uncached verify); (2) the 1.5b sheet test waits for its end position (it once sampled −348 px mid-slide under load; the 1.8a side-panel pattern); (3) a 30 s timeout on the config logo test (0.55 s alone, 5.3 s once under 21 parallel tasks with a dev server running; the 1.5a precedent).
    - **Also reported at the gate:** the failed-move toast is polite (Base UI's high-priority toast is an `aria-hidden` alert dialog that stays focusable); initial JS +0.79 KiB (the route's `validateSearch` stays in the route tree); the pipeline page +60.38 KiB lazy against a 35–50 KiB estimate (the workspace's first Select, Menu and Tabs; 1.10–1.11 reuse those chunks).
    - **Teardown:** the review server (`127.0.0.1:4521`, node PID 526253 and its `workerd` 526350) was stopped with `SIGTERM`; no vite, `workerd`, headless Chromium or checker process is left, and ports 4521 / 5179 / 4520 are free. Production was rebuilt (`pnpm check:bundle`), so `.wrangler/deploy/config.json` points at `dist/worker/wrangler.json`; then `pnpm verify --force`, both validators and `fixtures:validate` ran green. `/tmp/orvix-previews/step-1-9a/` (builds, `review/`, the 54-file Unsplash cache) and `/tmp/orvix-1.9a/` (probes, checkers, logs) and `/tmp/orvix-1.9-research/` (the size measurements) are scratch on tmpfs.
    - **Push:** `410834a` (pre-use docs) + the 1.9a commit, both local; the push to `origin/main` waits for the owner's approval, then the owner watches CI before `/clear`ing into 1.9b.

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
- **Versions tested in the 0.2 compatibility test:** vite 8.4.1, wrangler 4.171.0 and `@cloudflare/vite-plugin` (1.72.1 installed in 0.4), and tsx 4.23.15 (installed in 0.11) are now in the repo. **Still not installed:** drizzle-kit 0.31.11 and drizzle-orm 0.45.4. Re-resolve them with `pnpm view` when 2.1 installs them.
- drizzle-kit 0.31.11 pulls in deprecated sub-dependencies (`@esbuild-kit/*`). Recheck at step 2.1.
- The local git identity is configured globally. Commits use it as-is.
- **CI vs local Node:** CI resolves `.nvmrc` `22` to the newest patch (v22.23.5 on 2026-12-06); local is v22.14.0. Both satisfy `engines >=22.14`.
- **Throwaway spike resources (torn down in 0.12):**
  - ~~Workers `orvix-spike-db` and `orvix-spike-auth`~~ **deleted 2026-12-08 in 0.12** (`wrangler delete`, explicit names, from the scratchpad, after `--dry-run`; Wrangler auto-confirmed in the non-interactive shell). Checks: `wrangler deployments list` → 10007 for both; both URLs 404 with error 1042; `wrangler secret list --name orvix-spike-auth` → "Worker not found", so `BETTER_AUTH_SECRET` went with the Worker; production `/api/health` 200, still 1 deployment (`5b30dabc`, 2026-12-06);
  - ~~Hyperdrive config `orvix-spike-phase0` (`325df80376d34ee29e5c19120ac18023`, cache off)~~ **deleted 2026-12-08 in 0.12**, right after both Workers bound to it (`wrangler hyperdrive delete` → "Deleted"; `wrangler hyperdrive list` is now empty);
  - ~~Neon branch `spike-phase0` with role `hyperdrive_user` and the spike Better Auth tables~~ **deleted by the owner 2026-12-08 in 0.12** (no child branches; 1 branch left, `production`; its roles list only `neondb_owner`);
  - ~~Worker `orvix-spike-ai`~~ **deleted by the owner after the 0.8 push (U5 closed, 2026-12-07):** the old URL returns 404; the Worker, its 3 secrets and its DOs are gone; AI Gateway `default` is untouched;
  - ~~Worker `orvix-spike-embed`~~ **deleted 2026-12-07** after the 0.9 push (owner-approved; its DO went with it; URL returns 404). Wrangler warned it couldn't check for Container apps (`Unauthorized`), which doesn't apply: the spike deployed none. Its Neon objects are already gone: `099_teardown.sql` dropped the 0.9 tables and reset `hyperdrive_user`'s role setting (owner verified: `(none)`, 0 tables);
  - ~~Worker `orvix-spike-realtime`~~ **deleted 2026-12-08** at the end of 0.10 (owner-approved; its `HubDO`/`EvictProbeDO` objects and the spike-only rate-limit namespaces `10010`/`10020` went with it; URL returns 404). It only ran `SELECT`s, so no Neon cleanup is needed;
  - ~~Worker `orvix-spike-bundle`~~ **deleted 2026-12-08** at the end of 0.11 (owner-approved; its 7 versions, DO classes with the one probe DO object, and the spike-only rate-limit namespace `10030` went with it; URL returns 404). It made 0 DB queries, so no Neon cleanup is needed. Raw tail captures (with request headers) stay uncommitted under the untracked `spikes/bundle/results/` on `main`'s working tree;
  - AI Gateway `default` (auto-created by `createAI`): **keep**, production uses it;
  - ~~git branch `spike/phase0`~~ **archived (U1) and deleted 2026-12-08 in 0.12**: bundle `~/orvix-archive/spike-phase0-2026-12-08.bundle` (`git bundle verify` → complete history, head `6419d84`; a test clone listed all 124 `spikes/` files); `git branch -D` → "was 6419d84". It was never pushed (`origin` has only `main`);
  - ~~untracked `spikes/` on `main`~~ **moved to the Trash 2026-12-08** (`gio trash spikes`; about 35 MB of build output, `.wrangler` state and 12 raw tail captures with request headers). Recoverable until the Trash is emptied.
- **Shell gotchas (learned the hard way):**
  - `pkill -f "<pattern>"` kills its own shell when the shell's command line contains the pattern. Stop background processes by PID.
  - Killing the `pnpm exec wrangler tail` wrapper PID leaves its `wrangler` node children running. Check with `pgrep -af wrangler` and stop them by PID. Running `./node_modules/.bin/wrangler tail` with `exec` avoids the wrapper.
  - `wrangler tail --format json` drops many Durable Object events (sampling) and can exit after 5 failed reconnects when the local network blips. Always capture stderr, check the file is growing, and filter `objects` in `jq`.
  - After a deploy, the first requests can still hit the old version for a few seconds (0.8: a new route answered 404 at first).
  - A bare `wait` also waits on a background `wrangler tail` (it hangs). Wait on explicit PIDs (`wait "${pids[@]}"`).
  - In bash, `local a=$1 b=$a` expands `$a` before assigning it. Declare locals separately.
  - Chain commits with `&&` after `pnpm verify` (a `;` once committed past a failed verify, on the spike branch).
  - **(0.9)** Durable Objects kept running the **previous** code for more than 60 s after a deploy (the Worker switched in seconds), so one probe run silently hit old DO code. Check a version-specific response field before measuring DO changes.
  - **(0.9)** postgres.js JSON-encodes a string bound to a **jsonb-typed** parameter a second time ("cannot call jsonb_to_recordset on a non-array"). Use `::text::jsonb` or `sql.json()`. Compute metrics before any store step, so a DB error can't discard paid-for results.
  - **(0.9)** `rm -rf` is denied by the permission rules (CLAUDE.md), even for a build `dist/`. Overwrite in place instead.
  - `wrangler tail` samples fast bursts. Space requests about 0.6–0.8 s apart for full capture.
  - `pnpm` in a folder with no `package.json` falls back to pnpm 12 via corepack (broken). Use `npm view` there.
  - The secret-guard hook blocks any Bash command containing the literal secret-upload phrase, even inside doc text. Write docs with the Write tool, or rephrase.
  - **(0.10)** `cd dir && cmd &` backgrounds the **whole** `&&` list in a subshell, so the main shell never changes directory. Use absolute paths after starting a background job.
  - **(0.10)** In `jq`, `split` fails on `null` (for example `.event.request.url` on WebSocket and RPC events), and the failing events are silently missing from the output. Guard with a `type == "string"` check and compare event counts before trusting an extract.
  - **(0.10)** `wrangler delete <name> --dry-run` doesn't echo the target. Run it with the name explicit from a directory with no `wrangler.jsonc`, so it can't pick up production's config.
  - **(0.10)** Node's `fetch` refuses an `Upgrade` header; use curl to test WebSocket upgrade rejections. Node 22's built-in `WebSocket` is enough for clients (no `ws`, no `websocat`).
  - **(0.11)** `wrangler tail --format json` prints **no "Connected" banner**. Give it a fixed head start (8 s worked) and verify capture from the event count.
  - **(0.11)** A probe script that spawns tail must stop it on every exit path (an unhandled client `ECONNRESET` once orphaned it; stopped by PID). Retry client fetches once.
  - **(0.11)** `ps`/`pgrep` patterns like `wrangler.*tail` also match the Bash tool's own shell. Match `wrangler-dist/cli.js tail` instead.
  - **(0.11)** A custom `vite build --mode` changes `process.env.NODE_ENV` through the Cloudflare plugin (`NODE_ENV || mode`). Use an env var for build switches.
  - **(0.11)** Hono catches errors thrown in handlers (500 + `console.error`). A truly uncaught exception needs a throw outside `app.fetch`.
  - **(0.11)** After switching between `main` and `spike/phase0`, run `pnpm install --frozen-lockfile`: the lockfiles differ (spike packages). (Obsolete since 0.12: the branch is gone.)
  - **(0.12)** `wrangler delete` answers its own "Are you sure?" with "yes" in a non-interactive shell (`Using fallback value in non-interactive context`), and `--dry-run` doesn't echo the target. The `.claude/settings.json` ask rules are the only guard, and a rule matches the command as written: use real paths, never a `$W`-style alias, for destructive commands.
  - **(0.12)** `wrangler secret list --name <deleted Worker>` says "Worker not found"; `wrangler deployments list --name <deleted Worker>` gives code 10007.
- **Step 1.1 gotchas:**
  - `/tmp` is a **tmpfs** on this machine: `/tmp/orvix-previews` and `/tmp/orvix-ref-frames` disappear on reboot. The locked values live in `docs/design-system.md`, and the generator's rules in ADR-0012.
  - A compound Bash command that contains `rm -rf` is denied outright. Leave stale scratch folders alone or use `gio trash`.
  - Headless Chrome `--screenshot` with `--virtual-time-budget` can capture CSS transitions and rAF counters mid-flight. Apply deep-linked state without animation before judging a screenshot.
  - In a CDP `Runtime.evaluate`, `location.reload()` destroys the context and the call returns `undefined`. Navigate in a separate step.
  - Killing the background preview server by its PID gives exit code 144 (the signal), which is expected.
- **Step 1.2 gotchas:**
  - `turbo boundaries` checks the whole dependency closure: a tag's `allow` list must include transitive dependencies (a vertical reaches `contracts` through `config`).
  - Piping `turbo boundaries` into `tail` hides its exit code (1 on violations). Check `$?` without a pipe.
  - Zod 4 runs an object's `.superRefine` even when a nested field's *refinement* failed (only shape errors stop it). Cross-field rules must tolerate refined-invalid values.
  - Biome 2.6 lints `.svg` files (`a11y/noSvgWithoutTitle`). Decorative marks use `aria-hidden="true"`.
  - Exit codes pass through nested `pnpm` scripts unchanged (2 stays 2).
  - Under parallel `turbo run test`, CPU-heavy property tests can pass Vitest's 5 s default timeout. Bound generators (`fc.anything({ maxDepth: 2 })`) and set an explicit timeout.
- **Step 1.3 gotchas:**
  - Zod 4.6.7 counts string `.max()` in **code points**; an HTML `maxlength` counts UTF-16 units (stricter). Byte caps need an explicit UTF-8 check (`utf8ByteLength`; contracts have no `TextEncoder` type with `types: []`).
  - `z.uuid()` rejects hand-made IDs such as `00000000-0000-0000-0000-000000000001` (version and variant bits); `z.guid()` accepts them.
  - `z.url()` accepts `https://user:pass@…`, spaces and an uppercase scheme, so `MediaUrl` uses its own pattern.
  - `z.iso.date()` and `z.email()` emit JSON Schema patterns of several hundred characters, so LLM inputs use `LlmLocalDate`/`LlmEmail` (short pattern + the same check as a refinement).
  - `z.toJSONSchema` emits a nullable boolean as `type: ["boolean", "null"]` but a constrained nullable value as `anyOf`; transforms only fail in `io: "output"` mode.
  - A top-level `z.enum()` isn't tree-shaken: importing one constant from a Zod module pulled 18.3 KB into a client bundle. Constants live in `values.ts`.
  - `vitest run --reporter=json` writes `.vitest/json/output.json` into the package (not git-ignored); trash it afterwards.
  - `describe.each` with an early `return` creates an empty suite, which Vitest fails; filter the cases first.
  - Hono's `c.json(body, status, { "Content-Type": … })` overrides the default content type.
  - `gio trash` can't trash files on `/tmp` (tmpfs, "system internal mount"); scratch copies there vanish on reboot.
- **Step 1.4a gotchas:**
  - MSW captures the leading `*` of a path as param `"0"`; strip numeric keys before validating params with a strict schema.
  - Vite's planned native config loader warns on extensionless relative imports in `vite.config.ts`/`vitest.config.ts`; import `./plugins/vertical-seed.ts` (with `allowImportingTsExtensions` in `tsconfig.node.json`).
  - Our fetch tool refuses pexels.com, unsplash.com, api.coverr.co/docs, zillow.com, nominatim.org and github.com; a `curl` of a refused page is a workaround that auto mode denies. Use web search snippets, the official API itself (when approved) or ask the owner.
  - `tsx` runs a `.ts` file outside a `"type": "module"` package as CommonJS (top-level `await` fails); use `.mts` for scratch scripts.
  - Files written by scripts skip the formatter hook; run `pnpm biome check --write .` before `pnpm verify`.
  - Slot lists are capped at 100 by the contract; tests that look days ahead pass a larger limit to `freeSlots`.
- **Step 1.4b gotchas:**
  - **Coverr's Demo limit is 50 requests per rolling 60 minutes** and answers **403 `Exceeded query limit`** (not 429), with no rate-limit headers. Unsplash resets at the top of the UTC hour. Count Coverr calls yourself and leave headroom for the `PATCH …/stats/downloads` calls. CDN fetches (previews, originals) don't count.
  - Unsplash search ANDs every word: 3–4-word queries return 1–8 results. Use 1–2-word queries, then a photographer's `/users/:username/photos` for a cohesive same-home set.
  - Judge skylines at full preview size, not on contact sheets: the condo clip's "hazy skyline" was downtown Los Angeles, and a rooftop photo showed the Space Needle. House numbers also only become legible at 800 px.
  - This sandbox rejects curl's `-K`/`--config`; fetch in parallel with `xargs -P` instead. Unsplash IDs can start with `-`, so pass paths as `./<id>.jpg` (`file -9…` treated an ID as an option).
  - Biome suppressions must *precede* the node; a trailing `// biome-ignore` does nothing.
  - `fixtures:validate` and `white-label:validate` now fail on any orphaned file in `media/` and on a missing `media/credits.json` when photos are hotlinked.
- **Step 1.5a gotchas:**
  - Vite 8's config loader offers only `bundle` and `native` (`runner` is gone) and leaves workspace packages external, so Node 22 can't import their `.ts` from `vite.config.ts`. `plugins/theme.ts` runs `plugins/theme-data.ts` through `tsx/cli` (`spawnSync`) and reads JSON.
  - `vite build --outDir <elsewhere>` repoints `.wrangler/deploy/config.json` outside the app. Rebuild production afterwards; `check:bundle` now refuses a foreign redirect.
  - The built CSS is minified: `getComputedStyle().getPropertyValue("--surface")` returns `#fff`, not `#ffffff`.
  - Tailwind's automatic source detection would include preview-only classes in production CSS; the entry uses `source(none)`, explicit `@source` lines and `@source not "./preview"`, and the preview has its own utilities sheet.
  - Vite prints kB (1,000) while `check:bundle` prints KiB (1,024): 219.24 kB = 214.1 KiB.
  - `playwright install` deletes "unused" browser builds unless `--no-remove`; Playwright 1.65.2 needs Chromium build 1255 (headless shell 282 MB, `--only-shell`).
  - `@vitest/browser-playwright`'s `cdp().send` types need `"types": ["@vitest/browser-playwright"]` in the browser tsconfig.
  - Biome flags `!important`; the reduced-motion overrides live in `motion.css` with one reasoned `biome-ignore-all`.
  - Turbo caches `ui#test` by `packages/ui` files only; the guards read platform and brand files, so `packages/ui/turbo.json` lists them as `$TURBO_ROOT$` inputs.
  - With the two 1.5 repairs, no `#RRGGBB` seed triple fails (27,220 tried), so the gate's failure path is probed by temporarily tightening a threshold.
- **Step 1.6 gotchas:**
  - Vite 8's dev server resolves every `addWatchFile()` path as a module; a folder fails it (HTTP 500 for the virtual module). Watch files, not folders.
  - The reduced-motion rule (`transition-duration: 1ms` on every element) turns every property change into a 1 ms transition, the focus outline colour too; read computed outline colours a frame after focusing.
  - `msw/vite` in `auto` mode emits `mockServiceWorker.js` into any build that loads `virtual:msw`; the plugin is added only in dev/preview builds, in `worker-only` mode.
  - `vite preview` (workerd assets) indexes the output folder at startup: files added afterwards fall back to `index.html` until the server restarts. It does apply `_headers`.
  - A TanStack `navigate()` that only changes search params scrolls to the top unless `resetScroll: false`.
  - `pgrep -f`/`kill` by a pattern also matched the Bash tool's own shell again (exit 144); use the `[v]ite/bin/vite.js` bracket trick or exact PIDs.
  - In JSX, a Biome suppression for an attribute goes on its own line inside the opening tag, right above the attribute.
- **Step 1.7 gotchas:**
  - `vite preview` with the Cloudflare plugin serves whatever `.wrangler/deploy/config.json` points at and ignores `--outDir`. A production `vite build` after a preview build silently swaps what the review server shows. Build the review last, and rebuild production after the review.
  - Vite 8 refuses a second `vite preview` for the same project (`vite:command-lock`). Stop the review server before serving a probe build.
  - The Cloudflare plugin's `config` customizer is deep-merged, and arrays are concatenated. Return only the changed field: spreading `assets` duplicated `run_worker_first` and dev refused to start.
  - A module script delays `DOMContentLoaded`. To inspect prerendered HTML before hydration, navigate with `waitUntil: "commit"` and wait for an element.
  - Playwright `boundingBox()` is viewport-relative, and a click scrolls the target into view first. Compare document-relative positions (`top + scrollY`).
  - Importing the same `index.ts` path twice in one test run returns the cached module. Give each CLI case its own folder.
  - `Intl` `hour: "numeric"` in `en-GB` gives `9:30`, not `09:30`.
  - Reduced motion clamps loops to a single 1 ms run, so `animationPlayState` still reads `running`. Check `animation-duration` instead.
  - Vitest browser mode keeps one Playwright pointer per tab across test files. A click at the top-left, where every test renders (the theme switch, since 1.6), hovers the next file's first control. That broke the collapsed rail's fit check by its 2 px hover nudge (CI `48219898872`; locally 2 of 8 parallel runs) and a Button's gradient check; 1.7's new tests only changed the file order. `cleanup()` now moves the pointer to (-1, -1) through CDP, which clears `:hover`. (0, 0) doesn't, because the test frame starts there, and `userEvent.unhover` hovers the middle of `<body>`.
  - With that fix, the side panel's "opens to its width" check measured 0 instead of 344 in 2 early runs out of 28 parallel runs, then passed 22 in a row (14 with a probe that never fired). No link to the pointer was found. If it recurs, capture `getAnimations()` and the computed `inline-size` at the failure.
- **Step 1.8a gotchas:**
  - **Chromium (headless shell 1255) scrolls a scroll container when a button inside a `container-type: inline-size` element (Tailwind `@container`) is pressed with the mouse.** The press moved the chat log about 400 px before the release, so the click landed on the card and never fired. No code scrolled (traced `scrollTop`, `scrollIntoView`, `scrollTo`, `focus`); programmatic `focus()` didn't scroll. It reproduced on the full preview page but not in a Vitest browser iframe. Prefer intrinsic grids (`repeat(auto-fit, minmax())`) over container queries in scrolling chat content, and keep a real mouse click in the page checker.
  - Tailwind 4's `transition-colors` includes `outline-color`, so a focus ring fades in; a ring test that reads the colour right after focus sees it mid-transition. Transition only `background-color`, `border-color` and `color` on focusable controls.
  - The 12-step scales check steps 11–12 against steps 1–2 only: text on step 3 can fail contrast (the photo fallback did).
  - Opacity on a bubble changes its contrast against whatever is behind it; the same bubble passed on one backdrop and failed on another.
  - Killing a server started through `./node_modules/.bin/vite` stops only the shell wrapper; the node process (and its `workerd`) keeps the port. Start servers with `node ./node_modules/vite/bin/vite.js …` and take the PID from `ss -ltnp`.
  - `grep -v` exits 1 when it prints nothing, so `grep -v … > new && mv new old` skips the `mv` when the last line is removed.
  - Playwright's `context.route` sees only real network requests: requests a service worker answers never reach it, so it counts external requests correctly with MSW serving cached images.
  - Biome bans components defined inside test functions (`noComponentHookFactories`); a module-level `Controlled` helper with an exposed setter drives re-renders instead.
  - Running a long Chromium checker while the stop hook runs `pnpm verify:fast` loads the machine enough to trip timing-sensitive browser tests. Wait for the checker in the foreground (`tail --pid=<pid> -f /dev/null`) before stopping.
- **Step 1.8b gotchas:**
  - **Chrome counts a moving inline element as a layout shift even inside a scrolling log.** A streaming caret (`inline-block`, 2 px) reported ≈1e-6 per delta; a fresh element per delta (a changing `key`) isn't tracked. Content inserted *above* what is shown (a label line, a Replay row) is a real shift even when the log follows the bottom: keep its place instead.
  - `hadRecentInput` covers 500 ms after input: a change that waits for the server (a badge set by the first answer's metadata) counts toward CLS. Tie layout changes to the input itself, or reserve the space.
  - Base UI mounts a dialog popup after the host component's effects run, so `ref.current` is `null` in the host's effect; pass a callback ref into state.
  - Playwright's `locator.click()` scrolls the target into view first, which can unpin a following log; a real person does the same by scrolling up to pick. Make UI that appears because of a pick reveal itself.
  - Playwright's `fill`/`press` scroll the page to the field: `window.scrollY` changes in traces are the test's own doing.
  - A component defined inside a `describe` (Biome `noComponentHookFactories`) and array-index keys fail lint in tests too; module-level helpers with text keys.
  - `vitest` browser mode doesn't forward the iframe's `console.log` in this setup; put diagnostics into the assertion (e.g. each layout-shift source) instead.
  - A flex item sizes to its content: a test that puts the hero frame in a flex row sees it widen as text grows (a phantom shift); give it `flex-1` like its real grid cell.
  - MSW's `ws.link()` adds a BroadcastChannel listener each time it is called: create the handlers once per test file and `store.reset()` between tests.
  - `cmp`-checked probe runner: Biome may rewrap the line a probe anchors on; check that the anchor applied (an unapplied probe "passes").
- **Step 1.9a gotchas:**
  - **TanStack Router's `retainSearchParams([...])` copies back any retained key that is *absent* from the next search.** Deleting `panel` from a search object brought it back; set it to `undefined` (the key present) and the router drops it from the URL.
  - `validateSearch` stays in the route tree (automatic code splitting moves only components), so a route's search parser ships in the first-load entry.
  - A `mask-image` on a focusable scroller also fades its own focus ring and any `position: fixed` descendant (a drag overlay): draw the ring on an unmasked wrapper and render overlays outside the masked element.
  - An auto-layout `<table>` re-sizes its columns when data replaces skeleton rows, so its header moves (a layout shift); render the table only once its data is there.
  - Base UI renders a `priority: "high"` toast as an `aria-hidden` alert dialog that stays focusable (axe `aria-hidden-focus`); keep toasts polite unless something is blocked.
  - ICU builds differ: Node gave "$1.00M" and Chromium "$1M" for compact currency until `minimumFractionDigits: 0` was set; `formatRange` collapses shared affixes ("$1–1.25M") and its spacing varies ("$2,800 – $3,200"), so tests match ranges with a pattern.
  - Chrome counts a script's `.click()` as no input: a move a preview page performs by script is a layout shift (`hadRecentInput` only follows real input). Measure CLS around real input.
  - Playwright's `getByRole(..., { name })` matches substrings case-insensitively: "Table" matched the Appearance panel's "Comfortable". Use `exact: true`.
  - A panel taller than the viewport has its bounding-box centre below the fold (over the fixed mobile dock); touch at a visible point.
  - The Vitest browser frame is 414 px wide by default; `page.viewport()` sets desktop widths for a file (reset it in `afterAll`).
  - Tailwind 4 orders `px-*` after `ps-*`, so a component's own `px-3` beat a passed `ps-9`; use the important modifier (`ps-9!`).
  - dnd-kit's drop animation flies the overlay back to the dragged item's original node; when the drop moves the card, pass `dropAnimation={null}` and let the card settle in its new column.
  - A randomized property test can fail on a latent bug in unrelated code (the monogram ligature): read the counterexample before calling a failure flaky.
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
- ~~Whether SQLite Durable Objects activate on Free with no card~~ done in 0.8 (no prompt); ~~WebSocket Hibernation and the Rate Limiting binding~~ done in 0.10 (both work on Free with no prompt). Hyperdrive opens with no card prompt; binding use is tested in 0.7.
- ~~Tool calling on GLM and the Groq models, plus the Gemini low-thinking parameter~~ done in 0.8.
- `gemini-3.8-flash` tool calling and 503 rate (0.8 got 4/4 × 503; re-check in 3.1).
- Whether Gemini accepts calls from EEA data centres (a `weur` DO may land there; 0.8 only tested LHR).
- ~~DB round-trip latency from an `enam` DO to Neon in Frankfurt~~ done in 0.9 (~88 ms from EWR) and 0.10 (~95 ms from MIA).
- Gemini from the chat DO's actual `enam` landing (ORD in 0.8, EWR in 0.9, MIA in 0.10); only ORD and LHR were tested with Gemini (re-check in 3.1).
- ~~Embedding model dimensions, neuron cost and latency~~ done in 0.9 (ledger, ADR-0004).
- ~~Whether a DO-held DB socket lets an idle DO be evicted~~ done in 0.10 (probe E): default options pinned the DO for at least 200 s; turn-scoped `sql.end()` and `idle_timeout: 5` were evicted from 20 s. U3 adopts the turn-scoped client.
- ~~The edge idle timeout for WebSockets~~ 0.10: a silent socket was not dropped in 390 s; longer windows are untested.
- The `.describe()` saving on the real hybrid query (3.3; 0.10 verified it on a simple statement).
- ~~Better Auth anonymous-session CPU time on Workers Free~~ done in 0.6 (boundary pass; re-measure gate in 2.9).
- ~~Workers AI neuron accounting~~ verified in 0.9: `usage` × rate matches the dashboard; bge-m3 has no `usage` (0.358 neurons per 1,000 characters).
- ~~Groq free-tier limits~~ verified in 0.3 (console + headers); only the reported Dec 14 cut is open (above).
- pnpm 10's end-of-life date. A third-party tracker says about 2027-04-30; pnpm hasn't confirmed it.

**Blockers:** none.

## 4. Exact Next Step

**Step 1.7 is closed** (pushed with `b80b1a3`; CI `48224312023` green). The live site isn't redeployed in 1.7; on the next deploy, re-check `404-page`, the shells and `_headers` live (ledger).

**1.8a is closed** (pushed as `4c19cfa` + `f7b1bc1`; CI `48240188565` green). The 1.8a push checklist is closed: the 67 chat browser tests and the side panel's end-state wait ran in CI, `check:bundle` 14/14, the route-tree drift step stayed clean.

**1.8b is closed** (pushed as `af4d3d0`; CI `48315697252` green). The 1.8b push checklist is closed: ui 252 incl. 193 Chromium tests and platform 353 ran in CI, `check:bundle` 17/17 (U6/D4 checks included), the route-tree drift step stayed clean.

**1.9a is done** (PASS, owner sign-off, decision 36): committed locally on top of `410834a` (`Step: 1.9a`), **not pushed**. Next: the owner approves the push of both commits to `origin/main`; then watch CI (expect `pnpm verify` 21/21 with ui 283 incl. 222 Chromium tests and platform 374, `check:bundle` 18/18 incl. the new U4 check, the route-tree drift step clean) and record the run here.

**Then: 1.9b The live pipeline** (`PLAN.md` 1.9b, ADR-0019 §14), in a fresh session after `/clear`: Startup Protocol first; gate on `127.0.0.1:4522`. It builds the realtime client (`__ORVIX_REALTIME__`, a new build constant: dev and preview builds only until 2.13), live card moves (the Ctrl+J assistant's bookings), the toast slot with de-duplication, `?live=demo`, the New inquiry badge and Ctrl+K client search. P2 already proved MSW answers the page's WebSocket in a preview build. Carried from 1.9a: the pipeline's `onIntent` prefetch and `useMoveLead`'s `onApplied` are the hooks for the live highlight; keep the drawer/panel exclusivity and URL rules (owner notes 1–2).

Carry-overs from 1.4b:
- ~~1.6 serves `verticals/<key>/media/` at `/media/<key>/`~~ done in 1.6 (immutable caching, hashed names enforced).
- ~~1.7: a high-priority hero image~~ done in 1.7: `/` uses self-hosted clip stills only (D4, no `preconnect`); the hero `<h1>` is the LCP element at every width, so the still is eager without `fetchpriority="high"` (decision 30). The covers keep their `<picture>` rule in the widget and workspace.
- ~~1.8~~ a fallback for withdrawn photos: done for the chat's property cards in 1.8a (brand-tinted placeholder of the same size, alt text and credit kept); 1.10 reuses it for its cards (1.9a's cards and drawer show no photos).
- 1.14: a local Unsplash cache for screenshots. Started in 1.8a (D6): `mocks/image-cache.ts` serves a URL → file manifest from `/__unsplash/` in preview builds. 1.8b's scratch fill script (`/tmp/orvix-1.8b/fill-cache.mjs`) covers every listing's AVIF cover (54 files); 1.14 makes it a repo script and extends it to every image it shoots.
- 1.15: the heavy covers.

**Media upkeep:**
- Originals: `~/orvix-archive/media-originals/coverr/`.
- Scratch: `/tmp/orvix-1.4b/` (tmpfs; not needed again).
- To rebuild the clips, run `pnpm media:build` (it needs the originals and the system ffmpeg).

**Still scheduled:** on or after **2026-12-14**, re-run the Groq header test (`x-ratelimit-limit-requests` on `openai/gpt-oss-20b`) and check the console for the reported 100-RPD cut. Update the ledger and ADR-0009.

**Open owner decisions:**
- A per-day cap on guest-upload embeddings (by 3.8; worst case about 4,300 neurons/day with bge-m3).
- The hourly new-session cap mechanism (3.8, U5).
- Later: whether to ship a live in-app Appearance customizer.
- Later: a code license for the public repo (none yet).

**Owner-approved for 3.2:** the env var name **`EMBEDDING_MODEL`** (value `@cf/baai/bge-m3`). Add it to `docs/env.md` before first use.
