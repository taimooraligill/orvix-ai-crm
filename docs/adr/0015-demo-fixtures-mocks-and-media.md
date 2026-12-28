# ADR-0015: Demo fixtures and API mocks: slug keys with UUIDv5 IDs, relative time, honesty labels, MSW 3 against the registry, and the media plan

- **Status:** Accepted (owner, 2026-12-08: U5–U9, monogram avatars, the Atlanta market, and the revised 1.4b media plan with Unsplash and Coverr; revised at the 1.4b gates: layout B, two clips). **Revised 2026-12-22 for 1.10** (owner, ADR-0020 U4: mocks that follow PLAN C2.3), **extended 2026-12-25 for 1.10b** (the chunker's full scope and `?docs=indexing`, decision 41) and **at the 1.10b gate, 2026-12-26** (`?docs=elsewhere`, decision 42); see "Revision 1.10". **Revised 2026-12-26 for 1.11** (owner, decision 43; ADR-0021): the calendar and slot-engine fixes and `?live=calendar`, **and at the 1.11a gate, 2026-12-27** (`?latency=` and `?live=calendar`'s soonest free showing, decision 44), **and before 1.11b, 2026-12-27** (`?live=availability`, decision 45); see "Revision 1.11". **Revised 2026-12-29 for 1.12** (owner, decision 50; ADR-0022): the generated Insights sample and `?insights=`; see "Revision 1.12".
- **Date:** 2026-12-08
- **Plan step:** 1.4a (built), 1.4b (media), 1.6 (MSW boots in dev and preview), 2.2 (seed script), 2.4 (slot engine), 2.10 (sandbox clone)

## Context
- **The demo must read like a real, operating US brokerage** (owner, 1.3): homes and apartments for sale and rent, believable places and prices, real-looking agent profiles, always badged "Demo", with honest eval numbers.
- **Dates go stale.** Absolute dates in fixtures (bookings "next Tuesday", a lead's move date) are wrong within days (1.2 note).
- **IDs.** `z.uuid()` rejects hand-made IDs (1.3), eval cases need stable citation keys (`catalog:<key>`), and `pnpm white-label new` copies a vertical folder, so fixed IDs in files would collide across tenants.
- **Honesty rules** (`CLAUDE.md`, ADR-0006): canned output is never presented as live; Orvix eval numbers stay strictly honest.
- **MSW is at 3.x** (checked 2026-12-08): subpath imports (`msw/http`, `msw/ws`), `onUnhandledFrame`, a `msw/vite` plugin, no install scripts, Node ≥ 22.12. `sse()` is browser-only; our chat is a POST stream.
- **Licensing:** Pexels paused new API keys; the Unsplash API requires hotlinking; Pixabay counts resized copies as standalone redistribution; Unsplash and Pexels terms exclude rights to recognizable people (ledger, "Demo content sources").

## Decision
1. **Fixture files are authoring formats** (`verticals/<key>/seed/`): `catalog.json`, `leads.json`, `bookings.json`, `docs/*.md`. Shapes live in `packages/config/src/seed-files.ts` (not in contracts: they aren't wire shapes, ADR-0014 §14). Rows have slug `key`s; prices and budgets are whole currency units.
2. **U5: IDs are UUIDv5** of `vertical/kind/key` under a fixed namespace (`0743e6d6-…`), computed by a pure SHA-1 in `core` (tested against WebCrypto and the RFC 9562 vector). Stable keys for evals: `catalog:<key>`, `lead:<key>`, `booking:<key>`, `doc:<file>`, `chunk:<file>#<heading-slug>`.
3. **U6: relative time.** Bookings give `dayOffset` (never 0) and a wall-clock `time` in the tenant zone; they roll away from today to the nearest day the agent is open for the whole appointment. A blackout rolls to an open day inside its hours; an `extra` opening to the nearest fully closed day. Lead and listing timestamps are "hours/days ago"; qualification dates may be `"+45d"`. `core.zonedTimeToEpochMs` resolves DST like Temporal's `"compatible"` option.
4. **One pure builder:** `materializeSeed(config, source, now)` in `config` returns contract-shaped rows or every problem: file shapes, cross-references, vertical attributes and qualification, overlapping bookings (buffers included, the exclusion constraint's rule), horizon, fictional contacts (`example.com/.net/.org`, 555-0100–0199), citation markers vs targets, the fair-housing scan, and a final parse of every row with its contract schema. `pnpm fixtures:validate` and `white-label:validate` run it at now and at six **anchor dates** (both DST switches, Christmas Eve, New Year's Eve, two Saturdays).
5. **U7: honesty labels.** Seed leads have `source: "seed"`; seeded transcripts and every mock chat reply are `mode: "replay"` (labelled Replay); mock telemetry names models `mock: …` and uses the placeholder SHA `0000000`. Mock code never reaches a production bundle (checked in 1.4a by grepping the build; 1.6 gates the MSW boot).
6. **U8: fair-housing copy scan** of listing text and seed documents (24 CFR Part 109 categories and HUD's 1995 advertising guidance), plus the "primary bedroom" convention. A conservative guard, not legal review.
7. **MSW 3.0.9 against the registry.** Handlers are generated from `ENDPOINTS` (paths prefixed with `*` so they match any origin, in browsers and in Node). Each request is checked like the Worker will: forced scenario → params, query and body schemas (`VALIDATION_FAILED` with issues) → a typed route (`{ [K in EndpointId]: MockRoute<K> }`, responses typed by the contract). An in-memory store holds the materialized seed and the session's changes (sandbox on first write, reset, realtime events over a `ws` handler with ping/pong). The chat route streams the AI SDK UI message stream format. Vertical seed files reach the browser through a small Vite plugin (`virtual:orvix-seed`, standard seed layout).
8. **Agent avatars are monograms** from initials and brand tokens (owner). `booking.resources[].avatar` stays for clients' consented photos.
9. **Market: Atlanta metro** (owner). Prices are synthetic, calibrated against Zillow figures (`seed/market-notes.md`); street names are invented and checked against Nominatim; ZIP codes are real.
10. **Media (1.4b; built and revised by the owner at the two sign-off gates, 2026-12-08):**
    - **Photos:** 74 Unsplash photos, **hotlinked** (0 MB in git), in a 5/3/1 layout (featured / other active / inactive). Cohesive sets where one photographer shot the whole home; otherwise style-matched. Each image is a centre-cropped 3:2 `1920×1280` WebP `url` plus AVIF and WebP `variants` at 960 and 1920 px (Imgix `w`, `h`, `fit=crop`, `fm`, `q`; AVIF q50, WebP q70), always keeping the API's `ixid`. Every photo has `download_location` triggered once, a `credit` with UTM links, and an entry in `media/credits.json` (provider ID, CDN path, page, author, tracked date).
    - **Featured listings (layout B, owner):** the Decatur farmhouse, the Midtown corner condo and the Midtown 2-bed apartment (the mill loft was featured in 1.4a).
    - **Clips: two, not three (owner).** Coverr has no loft footage, and the corner condo's candidate turned out to show downtown Los Angeles, so it is a **photo-only flagship**. The farmhouse and the 2-bed apartment have self-hosted Coverr clips (`is_ai_generated:false`), credited "Video from Coverr" (no creator is listed on Coverr's in-house clips).
    - **`pnpm media:build`** (`packages/config/src/media-cli.ts`, system ffmpeg) reads `media/clips.json`, verifies the archived original's SHA-256 (`~/orvix-archive/media-originals/`, never in git), and trims it to 10–12 s of muted 1080p H.264 (`+faststart`, metadata stripped), raising the CRF until the file fits 4 MiB. It cuts a **bright mid-clip poster** (middle half of the clip, mean luma ≥ 80) as WebP plus an AVIF sibling, writes content-hashed files to `verticals/<key>/media/` (served at `/media/<key>/`), deletes that listing's stale outputs and updates the catalog fixture.
    - **`checkMedia`** (run by `pnpm fixtures:validate` and the tests) enforces the image-host allowlist (mirrors CSP `img-src`), `ixid`, intrinsic sizes, credits, same-photo variants, no photo in two listings, clips only on featured listings, budgets, both manifests and no orphaned files. Alt text joins the fair-housing scan.

## Revision 1.10 (owner, 2026-12-22; ADR-0020 U4)
The catalog and knowledge admin (1.10a, 1.10b) exercises the mocks' write paths, and three of them diverged from PLAN C2.3 or the contracts.
- **Catalog writes check attributes (1.10a).** `catalog.create` and `catalog.update` run the vertical's `compileAttributes` over `attributes` (a create's full record; an update's merged record) and answer `VALIDATION_FAILED` with issues at `body.attributes.<key>`, as the server will (`CatalogItem` contract comment).
- **Deleting an inherited document hides it (1.10b).** `documents.delete` on an `inherited` document removes it from the session's store, as `catalog.delete` already does (C2.3: "Deleting adds only the hide override"); a sandbox reset brings it back. **This flips a committed test on purpose:** `mocks.test.ts` "caps guest uploads at 3 and keeps inherited documents" expected `FORBIDDEN` for an inherited document; it will expect `204` and the document gone from `documents.list` (renamed to say so).
- **The preview chunker windows long sections (1.10b).** A section over 4,000 characters (the `ChunkPreview.content` cap) is split at paragraph breaks into consecutive chunks with the same heading path, so a 20 KiB upload without `##` headings shows all its text. Seed documents are far below the cap, so their chunks don't change. It stays the mock's preview chunker; 3.2 brings the real one.
  - **Full scope (owner, 2026-12-25; ADR-0020 A14, decision 41).** The old chunker lost text in more ways: a second `# ` line (shell comments in a code block) sent it to a fallback cut at 4,000 characters, as did a blank first line; a `## ` heading with no text under it vanished; a bare `## ` or a heading with a tab produced a heading path that breaks `ChunkPreview`; cuts at 80 and 4,000 counted UTF-16 units; sections past 500 were dropped. The chunker is now forgiving and never calls `parseSeedDoc` (which stays strict for seed files): the title line is skipped only when it reads `# <title>` (ADR-0020 A1); a fenced code block (```` ``` ```` or `~~~`) never starts a section; a `## ` heading, or a later `# ` heading, with text after the marker starts a section (heading path `[title, heading]`); a heading with no text under it becomes its own chunk (its line); a heading whose text is blank once cleaned stays body text; heading-path entries are cleaned (control characters become spaces, bidi characters are removed, cut at 80 code points on a code-point boundary) while the chunk keeps the line as written; a section over 4,000 code points is windowed at blank lines, then at line breaks, then cut hard on a code-point boundary (at the last space in the window's second half when there is one); over 500 sections, neighbouring sections are packed into chunks of at most 4,000 code points. A fast-check property proves that every non-blank line appears in a chunk (a line over 4,000 code points in order across consecutive chunks), that the chunks' text equals the body's text apart from whitespace, that every chunk passes `ChunkPreview` and the whole response `DocumentDetail`, and that the 8 seed documents give their seed chunks (apart from the IDs).
- **`?docs=indexing` (1.10b; ADR-0020 A12).** A dev and preview scenario, parsed in `mocks/browser.ts` like `?live=` and kept inside the mocks: a created or updated document comes back `pending` with no chunks (`chunkCount: 0`), and 3 s later the store sets it `ready` with its chunks, keeps `updatedAt` (indexing isn't an edit) and emits `document.changed`. A flip uses the document's text at that moment and only applies while it is still `pending`. Without the scenario the mock answers `ready` at once (no simulated processing). **`?docs=elsewhere`** (added at the 1.10b gate, for the live check of "This document changed since you opened it"): 4 s after this tab first opens a document, the store saves a change to that document's text, as another tab would, and emits `document.changed` (once per session).
- **Unchanged:** a copy-on-write edit keeps its ID in the mock (the real server may give the copy a new one; the editor follows whatever ID the response carries, and a test forces a new-ID response).

## Revision 1.11 (owner, 2026-12-26; ADR-0021, decision 43)
The calendar admin exercises the calendar, availability and booking mocks, and several of them diverged from C2.2, C2.3 or the contracts (gaps (c), (g), (h) and (k) in ADR-0021). The mock slot engine stays a stand-in for 2.4–2.6, but it follows the same rules, which those steps inherit as tests.
- **1.11a:**
  - **`calendar.get` returns what overlaps the range** (`start < rangeEnd && end > rangeStart`), for bookings and exceptions, instead of what starts in it (c). A time-off block that starts the week before now shows.
  - **Holidays** (ADR-0014 "Revision 1.11"): `calendar.get` resolves the vertical's holidays inside the range, recurring `MM-DD` entries included.
  - **Slot starts on the step grid (g):** an opening that starts off the grid (for example 09:10) offers its first slot at the next step (09:15), so `slotForToken` accepts every slot `freeSlots` offers.
  - **Windows merged (g):** an extra opening that overlaps the weekly hours is merged with them, so no slot is offered twice.
  - **Blackouts re-checked (g):** `isFree` checks blackouts, so a token issued before a blackout was added can't book or move a showing into it (create and reschedule).
  - **Reschedule keeps the agent and service (h):** a token for another agent or service answers `SLOT_TOKEN_INVALID`. C2.2's `UPDATE` changes only `during`.
  - **A cancelled booking can't be rescheduled (h):** it answers `STALE_VERSION` instead of being confirmed again (C2.2 gains `AND status = 'confirmed'` for 2.6).
  - **`excludeBookingId` (U3):** `availability.list` ignores that booking when it checks conflicts, and answers `NOT_FOUND` for an ID it doesn't hold.
  - **`?live=calendar` (U5):** a dev and preview scenario, parsed in `mocks/browser.ts` like `?live=demo` and kept inside the mocks (`mocks/calendar-live.ts`), once per session, counted from the first realtime connection. At 4 s the store books **the soonest free showing**, from today to the horizon, for a synthetic Jordan Okafor (`booking.created` + `lead.upserted`; owner, 1.11a gate round 1: "in the current week" fails on a Saturday afternoon, when the week has no time left). At 8 s it moves the soonest upcoming showing at least an hour later, with the same agent and service within 3 days (`booking.updated`). At 12 s it cancels the next upcoming one (`booking.cancelled`).
  - **`?latency=<ms>` (added at the 1.11a gate, owner, decision 44):** a dev and preview scenario, parsed in `mocks/browser.ts` and kept inside the mocks. Every API answer waits that long first (a whole number of milliseconds above 0, capped at 2,000; the realtime socket isn't delayed), so the gate can measure layout shifts at real-looking latency. Playwright can't delay what MSW's service worker answers, and `check:bundle`'s "mock code in the build: none" keeps it out of production.
  - **Unchanged:** the mock still lets a past showing be cancelled (k). The UI offers no action on it, and 2.6 refuses it.
- **1.11b:**
  - **`availability.changed`:** emitted by `resources.setHours`, `exceptions.create` and `exceptions.delete`.
  - **`exceptions.delete` calls `touch()`**, like every other write (the first write creates the sandbox, C2.3). Exceptions are cloned with the bookings on the first write (ADR-0021 D2), so the mock's per-session copy already behaves like the clone.
  - **`?live=availability` (owner, decision 45; ADR-0021 B6):** with MSW every change happens in this tab, so this scenario changes an agent's hours and exceptions as someone else would. It's a fourth `?live=` value (`?hours=` is the editor's own param), dev and preview builds only, kept in `mocks/calendar-live.ts`, once per session, counted from the first realtime connection. Every step but the last sends `availability.changed`:
    1. at 6 s, an hour of time off for Priya Raman on the next working day (an open hours editor must not show its notice);
    2. at 12 s, Priya's Tuesday opens at 7:00 AM (the editor shows the notice; the held range and the agent's hours line wait for the next input);
    3. at 18 s, the seed's "Closing appointment" is deleted (an open sheet on it says it no longer exists);
    4. at 24 s, early extra hours for Maya Chen, before the grid's first hour (the band is cut at the edge while the range is held);
    5. at 30 s, a showing booked inside them (`booking.created` and `lead.upserted`), so the range widens at once: a showing is never hidden.
  - Its synthetic client's name joins the markers of `check:bundle`'s "mock code in the build", so a leak into production is named.

## Revision 1.12 (owner, 2026-12-29; ADR-0022, decision 50)
- **The Insights mock was written by hand and contradicted itself** (a 24-hour p95 above the only day in it, 62 booking calls against 10 bookings). It's now **one generated list of replies, model calls and actions**, seeded by the day, so a day's numbers stay the same while the window moves. Every number on the page is counted from it by the pure functions that define them, so two numbers can't disagree.
- **Test runs get stable IDs** (UUIDv5, like the fixtures); they were new on every request.
- **A "Sample numbers" chip** stands on the page wherever the mocks answer (`__ORVIX_PREVIEW__`). The "Mock data" pill the mock's comment promised was never built.
- **`?insights=<scenario>`** (dev and preview builds): `empty`, `quiet` (nothing in 7 days, something in 30), `first-days` (counting began a few days ago) and `few` (too few replies to say how fast).

## Alternatives considered
| Option | Why not |
|---|---|
| Random v4 UUIDs committed in the files | Copying a vertical duplicates them; keys would still be needed for eval citations |
| Absolute dates plus a periodic refresh script | Still stale between refreshes, and a cron against Neon is forbidden ("warm on intent") |
| Fixtures as TypeScript modules | JSON and Markdown are what a non-developer edits in a white-label copy; TS invites logic in data |
| `import.meta.glob` inside the vertical package | Couples a content package to Vite; the platform plugin keeps verticals plain data |
| MSW 2.x | 3.x is current and has no install script; the registry-generated handlers make the upgrade cost small |
| Hand-written MSW handlers per endpoint | Paths and methods could drift from the registry; generation plus a parity test can't |
| Photos of real people (Pexels/Unsplash) as named agents | Implied endorsement; Unsplash terms grant no rights to recognizable people |
| AI-generated portraits | EU AI Act Art. 50(4) disclosure on each realistic face; uncanny artifacts; accidental resemblance |
| Committing listing photos to git | Public-repo redistribution risk and ~25–30 MB of history; Unsplash's API requires hotlinking anyway |
| Pexels | New API keys paused (owner, 2026-12-08) |

## Consequences
- **Positive:**
  - Demo data never goes stale, survives DST and holidays, and is identical in the browser mocks, the CLI and (2.2) the seed script.
  - Copied verticals get fresh IDs automatically; eval cases cite stable keys.
  - Every endpoint's mock is proven against its contract, its declared errors and the booking rules before any backend exists.
  - The demo can't accidentally present canned output as live, or contain a real phone number, email or street.
- **Negative:**
  - The mock slot engine and unsigned `mock.` slot tokens duplicate rules that 2.4 (core) and 2.5 (HMAC) will own; they are replaced, not reused.
  - The Vite plugin reads the standard seed layout only; a vertical with custom seed paths needs it updated (the mock store checks).
  - Hotlinked photos depend on Unsplash at runtime: visual tests (1.14) should route `images.unsplash.com` to a local cache for stable screenshots, and the UI needs a graceful fallback if a photo is withdrawn.
  - One flagship has no clip, so the landing page and cards must look complete without one (1.7, 1.8).
  - `media:build` needs the archived originals and a system ffmpeg; CI only checks the committed outputs. Re-encoding on another ffmpeg build changes the hashed file names.
  - Clips are static assets of the Worker (25 MiB per file, 20,000 files; ledger), so 1.6 must serve `verticals/<key>/media/` at `/media/<key>/` in dev, preview and the build.
- **To verify:**
  - 1.6: how MSW boots in `vite preview` (the `msw/vite` plugin is a no-op in production builds; `worker-only` mode or `msw init` may be needed for preview).
  - 2.2/2.10: seed bookings written to Neon are materialized at seed time and go stale there; re-anchor them when a sandbox clones them, or re-seed on deploy.
  - 3.5: the chat stream chunk shapes against the installed `ai` version.
  - ~~1.4b: live Unsplash and Coverr limits and the two Coverr doc conflicts~~ settled 2026-12-08 (ledger "Demo content sources").

## Verification
- **Step 1.4a (2026-12-08): PASS.**
  - `pnpm fixtures:validate` → `✔ verticals/real-estate: fixtures valid at now + 6 anchor dates (24 listings: 16 for sale, 8 for rent, 2 inactive; 30 leads (booked 7, qualified 8, new 8, won 3, lost 4); 5 transcripts; 10 bookings; 2 exceptions; 8 docs / 40 sections)`.
  - Core 18 tests (DST property tests across 9 zones, SHA-1 vs WebCrypto, UUIDv5 RFC vector); config 187; real estate 12; platform 248 (mocks 245: registry parity, 31 endpoints answering valid requests with their contract, input validation, every declared and implicit error as a valid problem, booking flows, catalog, pipeline, knowledge, chat, realtime, DST/Sunday anchors).
  - **Negative probes** (each reverted byte for byte): a route returning `{ ok: false }` → TS2322; a missing route → TS2741 and the parity test fails; an overlapping fixture booking → `fixtures:validate` exit 1 at now and at every anchor.
  - `pnpm check:bundle`: Worker 23.18 / 9.01 KiB (unchanged); the client bundle hash is unchanged; no `msw`, seed or mock strings in `dist/`.
- **Step 1.4b (2026-12-08): PASS** (owner signed off both local gates).
  - **Sources, live:**
    - Unsplash: 45 API calls (`X-Ratelimit-Limit: 50`, reset at the top of the UTC hour) and 74 `download_location` pings in two windows (45 + 29), all HTTP 200, never a 429.
    - Unsplash+: 0 of 1,045 results.
    - Coverr: 49 GETs and 3 `PATCH …/stats/downloads` (204, then a 403 from the rolling 50/hour limit, retried to 204). 2 originals archived with their SHA-256.
  - **Renditions:** 296 unique hotlinked URLs fetched, all HTTP 200 with the expected type and width. 960 px AVIF covers average 85 KB (max 187 KB).
  - **Clips:** 12.01 s / 3.37 MiB and 12.00 s / 2.99 MiB at CRF 25 (H.264 High, 1080p, no audio, `moov` before `mdat`). Posters: luma 137 and 95; WebP 73 / 40 KiB, AVIF 41 / 16 KiB. A second `media:build` run is byte-identical.
  - **Checks:**
    - `pnpm fixtures:validate` → valid (3 featured; 74 photos, 2 clips); `white-label:validate` → 0 warnings.
    - `pnpm verify` → 21/21 with 0 cached (config 216 incl. 29 media tests; real estate 19).
    - `pnpm check:bundle` → 23.18 / 9.01 KiB; client JS 214.11 / 66.26 KiB (both unchanged).
  - **Negative probes** (reverted byte for byte):
    - an orphaned `media/` file → exit 1;
    - a credit that differs from the manifest → exit 1;
    - missing originals → `media:build` exit 1 with no files changed;
    - an unknown key → exit 2.
