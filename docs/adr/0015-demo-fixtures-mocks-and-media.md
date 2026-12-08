# ADR-0015: Demo fixtures and API mocks: slug keys with UUIDv5 IDs, relative time, honesty labels, MSW 3 against the registry, and the media plan

- **Status:** Accepted (owner, 2026-12-08: U5–U9, monogram avatars, the Atlanta market, and the revised 1.4b media plan with Unsplash and Coverr)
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
10. **Media (1.4b):** listing photos are **hotlinked** from Unsplash via its API (Imgix `variants`, `ixid` kept, `download_location` pinged, `credit` with UTM links, 0 MB in git); three walkthrough clips come from Coverr's API (`is_ai_generated:false`), are transcoded locally and self-hosted with credit.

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
- **To verify:**
  - 1.6: how MSW boots in `vite preview` (the `msw/vite` plugin is a no-op in production builds; `worker-only` mode or `msw init` may be needed for preview).
  - 2.2/2.10: seed bookings written to Neon are materialized at seed time and go stale there; re-anchor them when a sandbox clones them, or re-seed on deploy.
  - 3.5: the chat stream chunk shapes against the installed `ai` version.
  - 1.4b: live Unsplash and Coverr limits and the two Coverr doc conflicts (ledger).

## Verification
- **Step 1.4a (2026-12-08): PASS.**
  - `pnpm fixtures:validate` → `✔ verticals/real-estate: fixtures valid at now + 6 anchor dates (24 listings: 16 for sale, 8 for rent, 2 inactive; 30 leads (booked 7, qualified 8, new 8, won 3, lost 4); 5 transcripts; 10 bookings; 2 exceptions; 8 docs / 40 sections)`.
  - Core 18 tests (DST property tests across 9 zones, SHA-1 vs WebCrypto, UUIDv5 RFC vector); config 187; real estate 12; platform 248 (mocks 245: registry parity, 31 endpoints answering valid requests with their contract, input validation, every declared and implicit error as a valid problem, booking flows, catalog, pipeline, knowledge, chat, realtime, DST/Sunday anchors).
  - **Negative probes** (each reverted byte for byte): a route returning `{ ok: false }` → TS2322; a missing route → TS2741 and the parity test fails; an overlapping fixture booking → `fixtures:validate` exit 1 at now and at every anchor.
  - `pnpm check:bundle`: Worker 23.18 / 9.01 KiB (unchanged); the client bundle hash is unchanged; no `msw`, seed or mock strings in `dist/`.
