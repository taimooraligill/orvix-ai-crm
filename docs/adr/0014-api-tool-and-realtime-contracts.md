# ADR-0014: API, tool and realtime contracts: wire rules, a Zod-free values entry, RFC 9457 problems, an endpoint registry and LLM-portable tool inputs

- **Status:** Accepted (owner, 2026-12-08: upgrades U1–U7, decisions D1–D3, and the portfolio-realism fields). **Revised 2026-12-08 in step 1.4a** (rentals, responsive images, media credits; see "Revision 1.4a"). **Revised 2026-12-09 for step 1.9** (owner, U2 of the 1.9 plan: lead list filters and sorts; see "Revision 1.9"). **Revised 2026-12-22 at the 1.10a gate** (owner: attribute text holds to the wire rule); see "Revision 1.10". **Revised 2026-12-26 for 1.11** (owner, decision 43; ADR-0021): holidays in `CalendarResponse`, `excludeBookingId` on `AvailabilityQuery`, the `availability.changed` event and the meaning of `Resource.origin`; see "Revision 1.11". **Revised 2026-12-29 for 1.12** (owner, decision 50; ADR-0022): the Insights and test-run shapes; see "Revision 1.12".
- **Date:** 2026-12-08
- **Plan step:** 1.3 (built), 1.4a (revised; MSW against the registry), 1.9a (revised; lead list query), 2.11 (routes), 3.4–3.7 (tools, chat, extraction)

## Context
- **One source for every wire shape.** `CLAUDE.md` makes `packages/contracts` the single source of every API and tool shape. It depends on `zod` only (`docs/architecture.md`), so it can't import `@orvix-ai-crm/config`.
- **Client bundle cost (measured 2026-12-08, esbuild 0.28.2, minified, gzip -9):**
  - Importing only `LEAD_STAGES` from the 1.2 `enums.ts` added **18.3 KB** of Zod, because a top-level `z.enum()` call can't be tree-shaken.
  - A small object schema costs **26.2 KB** with standard Zod and **6.6 KB** with `zod/mini`.
  - An `import type` costs nothing.
  - The landing budget is 250 KB of JS (PLAN 1.15). The Zod docs advise standard Zod "unless you have uncommonly strict bundle size constraints" ([Zod Mini](https://zod.dev/packages/mini), checked 2026-12-08).
- **Zod 4.6.7 behavior (checked locally):**
  - `.max()` on strings counts **code points**, while an HTML `maxlength` counts UTF-16 units, so the browser is the stricter of the two.
  - `z.uuid()` rejects hand-made IDs like `00000000-…-0001` and accepts v4 and v7.
  - `z.iso.datetime()` rejects offsets by default; `precision: 3` pins the exact `Date#toISOString()` form.
  - `z.url()` accepts credentials, spaces and an uppercase scheme.
  - Zod's fast path needs `new Function`, which Workers forbid, so Zod falls back to its slower interpreted validator there.
  - For LLM inputs, `z.iso.date()` and `z.email()` emit patterns of several hundred characters, and a nullable boolean comes out as `type: ["boolean", "null"]`.
- **LLM chain portability (ADR-0009).** The chain mixes Gemini, Groq and Workers AI.
  - Gemini's `parametersJsonSchema` must describe an object, and Google lists no complete keyword set ([FunctionDeclaration](https://docs.cloud.google.com/gemini-enterprise-agent-platform/reference/rest/Shared.Types/FunctionDeclaration), [structured-output update](https://blog.google/technology/developers/gemini-api-structured-outputs/); checked 2026-12-08).
  - Groq's strict mode uses constrained decoding over closed schemas where every key is required. Community threads report mixed results on gpt-oss ([Groq structured outputs](https://console.groq.com/docs/structured-outputs); checked 2026-12-08).
  - Groq allows only 8K tokens per minute (step 0.8), so prompt tokens matter.
- **Errors.** RFC 9457 ([text](https://www.rfc-editor.org/rfc/rfc9457.html)) defines `application/problem+json` with `type`, `title`, `status` and `detail`, plus extension members. Through 1.2 the Worker answered unknown API paths with `{ "error": "not_found" }`.
- **Durable Object deploys.** DOs keep the previous code for up to 300 s after a deploy (ADR-0010, ADR-0011), so the Worker, the DOs and the SPA can briefly disagree.
- **Portfolio realism (owner, 2026-12-08).** The demo is the Orvix Systems flagship and a white-label template for cold outreach. Listings need galleries, a walkthrough clip, a believable address and a rich description, and team members need a role title and an avatar. The "Demo" badge and honest eval numbers stay.

## Decision
`packages/contracts` holds Zod schemas for every API body and response, tool input and output, chat part and realtime event. The rules:

1. **Wire rules (all contracts).**
   - No `.default()` or `.transform()`: the validated type equals the input type, JSON Schema generation works, and `hono/client` types are exact. Services normalize after validation.
   - Objects are strict.
   - Responses use `null` for absent values, with keys always present. Only partial-update bodies use optional keys.
   - Instants are UTC in the `Date#toISOString()` form. Calendar days (`YYYY-MM-DD`), wall-clock times and IANA zones are separate fields. Display labels are formatted on the server in the tenant's zone and locale.
   - Money is in minor units with an ISO 4217 code (`priceCents`, `budgetMinCents`).
   - Text rejects control characters and bidi embeddings, overrides and isolates (Trojan-Source-style spoofing). Byte caps are checked in UTF-8 bytes.
   - Query strings carry only strings: enums, dates, keys and cursors. Nested input goes in a body.
   - Validate once, where untrusted data comes in. Never re-validate our own responses or Worker-to-DO payloads at runtime; tests do that.
2. **U1: endpoint registry** (`ENDPOINTS`). Every `/api` endpoint has its method, path, access level (`public` or `session`), kind (`json`, `sse` or `websocket`), params, query and body schemas, status, response and domain errors.
   - It's the checklist for MSW in 1.4 and for the Hono routes in 2.11.
   - Handlers check their bodies with `satisfies`.
3. **U2: Zod stays out of the client.** `@orvix-ai-crm/contracts/values` (`values.ts`) holds every fixed enum array, error code, limit, tool name and protocol constant, and never imports Zod; a test enforces this. The package sets `"sideEffects": false`. Landing and widget code use `import type` plus `/values`. Admin routes may use runtime schemas, in lazy chunks. Standard Zod stays; `zod/mini` only if 1.15 needs it.
4. **U3: RFC 9457 problems** with a `code` extension.
   - `status` always equals `ERROR_STATUS[code]`, and `title` is `ERROR_TITLE[code]`.
   - `type` is the request origin plus `problemTypePath(code)`, an absolute URI on every white-label deploy. Clients switch on `code`.
   - Extensions: `issues` (`VALIDATION_FAILED`), `alternatives` (`SLOT_TAKEN`) and `retryAfterSec` (`RATE_LIMITED`, `UNAVAILABLE`).
   - Strict objects, so no stack trace can leak through.
   - The Worker's unknown-path 404 now uses this format.
5. **U4: LLM-portable tool inputs.** `llmSchemaProblems` checks the JSON Schema that Zod generates:
   - a closed root object with every key required, and `null` for "absent";
   - scalars or arrays of scalars only. "X or null" is the one union allowed, in either form Zod emits;
   - every field described; patterns of at most 100 characters; formats limited to `date`, `date-time` and `email`;
   - no defaults or transforms;
   - **no server-derived keys** (tenant, user, session, conversation, idempotency key, tool-call ID, version).

   LLM money fields are **whole major units of the tenant's currency**, named `…WholeUnits` and described without naming any currency (owner refinement), so US and European verticals share one contract.

   Every tool has an `input`, an `output` (what the UI renders) and a trimmed `modelOutput`: no IDs, media or long text, capped at ≤ 6 slots, 3 alternatives, 5 listings and 4 chunks.

   `search_catalog`'s input is compiled per vertical by `searchCatalogInput({ categories, filters })` from plain filter specs, so contracts never import config. A `range` field `x` becomes `xMin` and `xMax`, `options` becomes an enum array, and `toggle` becomes a boolean.
6. **U5: citation handles.**
   - The model cites `[[c3]]`, not `[[c:<uuid>]]`.
   - Handles `c1`–`c999` are assigned per conversation and are stable per target: a chunk or a catalog item.
   - The server maps them to real IDs and keeps only handles retrieved in the current turn. Validated citations travel in a `data-citations` part.
   - `book_appointment.itemRef` takes the same handle.
7. **U6: separate write tools.** `reschedule_booking` and `cancel_booking` replace `reschedule_or_cancel`, so no argument is conditionally required and each has its own approval card. All three writes need approval (`TOOL_APPROVAL`).
8. **U7: shared field types.** `Slug`, `FieldKey`, `Currency`, `TimeOfDay`, `TimeZone`, `WeeklyHours`, `WEEKDAYS` and `dayHoursProblems` moved from config into contracts unchanged. Config re-exports them, so its API and messages are the same. Config's `filterKind` returns the contracts' `FilterKind`.
9. **D1: one booking service, two entry points.**
   - Chat: `book_appointment` after the approval click, with the tool-call ID as the idempotency key.
   - REST: `POST /api/bookings` from the widget slot picker or admin, with a client UUID. `GET /api/availability` feeds that slot picker.
10. **D2: the server resolves dates.** `check_availability` takes the visitor's own words (`when`) plus optional exact `fromDate`/`toDate`. The 2.4 resolver turns `when` into a range in the tenant's zone, or returns `needs_clarification`.
11. **D3: server-verified approval cards.** `SlotOffer` carries the token together with its display fields. The approval card shows only the `SlotOffer` from a server-produced `check_availability` output with the same token; with no match, approval is disabled. Text from the model is never displayed as the slot.
12. **Portfolio realism (owner).**
    - Catalog items carry `media` (images `{url, alt, width, height}` cover-first, up to 20, plus an optional `video` `{url, posterUrl, alt, durationSec}`), a display `location` (label, address line, area, locality, region, postal code, country), `description` (plain-text paragraphs, ≤ 4,000), `highlights` (≤ 8) and `priceInterval` (`one_time` or `month`, for sales and rentals).
    - Resources carry `roleTitle` and `avatarUrl`.
    - `MediaUrl` accepts only root-relative static paths (no `..`, no `//`) or `https:` URLs with a dotted host name (no credentials, IP, port, fragment, whitespace or backslash).
    - Cards and model views carry only the cover image, the location label and ≤ 3 highlights.
13. **Realtime.** Events are thin `{type, id}` with 7 types; heartbeats are the plain strings `ping`/`pong`. Event types and data parts only ever gain members, and clients treat an unknown type as "refetch everything".
14. **Not in contracts:** the AI SDK `UIMessage` generic (built in `packages/ai` in 3.5 from these metadata, data-part and tool schemas); the widget's own history reload format (3.5); fixture file shapes (1.4).

## Revision 1.4a (owner, 2026-12-08)
Building the demo fixtures showed three gaps, and the media sources for 1.4b need visible credits.
- **U1: sale vs rent search.** `CatalogSearchRequest.priceInterval` (`one_time` | `month` | `null`) and a `priceInterval` key in every `search_catalog` input (described vertical-neutrally: a one-off price or a monthly rent or fee). Without it, one price range mixed sale prices with monthly rents: "under 500,000" matched every rental too.
- **U2: lead budget interval.** `budgetInterval` (`one_time` | `month` | `null`) on lead cards and details, and in `LeadExtractionBase`; schema column `leads.budget_interval` (PLAN C2.1).
- **U3: responsive images.** `MediaImage.variants`: up to 6 `{url, width, type}` entries (`image/avif`, `image/webp`, `image/jpeg`), no repeated format and width; `url` stays a format every browser and link preview can show.
- **Owner addition: `credit`.** `MediaImage.credit` and `MediaVideo.credit`: `{authorName | null, authorUrl | null, sourceName, sourceUrl}` or `null`, with `HttpsUrl` (the `MediaUrl` rules, `https:` only) and "an author link needs an author name". Unsplash and Coverr API terms require visible attribution, so the field exists before 1.4b.
- **Count correction:** the registry has **31** endpoints (1.3's notes said 32; nothing is missing).

## Revision 1.9 (owner, 2026-12-09; ADR-0019 U2)
The pipeline board and table (1.9a) filter and sort lists that are paged at 50, so filtering or sorting only the loaded page would be wrong.
- **`LeadListQuery` gains three optional keys:** `urgency` (`LeadUrgency`), `source` (`LeadSource`) and `sort` (`LeadSort`, default `recent`). `stage`, `q` and `cursor` are unchanged.
- **`LEAD_SORTS`** in `values.ts` (Zod-free), each with a fixed direction: `recent` (last update, newest first), `score` (highest first, unscored last), `name` (A to Z, case-insensitive, unnamed last) and `next_showing` (the soonest upcoming confirmed booking first, none last). Ties fall back to the last update, then the ID, so pages never repeat or skip a row.
- **No new endpoint:** the registry keeps **31** entries. `PATCH /api/leads/:id` stays `{ stage }` with no version (last write wins, ADR-0019 D9).
- **For 2.11:** the SQL implements the same orders; an index on `(tenant_id, stage, updated_at desc)` likely serves the board's per-stage queries.

## Revision 1.10 (owner, 2026-12-22; ADR-0020 gate round 1, answer 3)
- **Attribute text holds to the wire rule for all text** (§1: no control characters, no bidi embeddings, overrides or isolates). Two places allowed any string: the string branch of `AttributeValue` in `catalog.ts` (`z.string().min(1).max(500)` → `singleLine(500)`) and config's compiled `text` field (`z.string().min(1).max(maxLength)` → `singleLine(maxLength)`, `fields.ts`). `AttributeValue` also types lead qualification values, so they follow too. Enum values (slugs) and dates (`YYYY-MM-DD`) already passed.
- **Why now:** 1.10a ships the first editor that writes attribute text (real estate's `neighborhood`). The editor's hand-written check follows (ADR-0020 U3), and the two-way property test proves the contract, config and client agree, with hostile input.
- **No endpoint or shape change:** the registry keeps 31 entries. Fixtures still validate (`pnpm fixtures:validate`).

## Revision 1.11 (owner, 2026-12-26; ADR-0021, decision 43)
The calendar admin (1.11a, 1.11b) needs three additions and one clarification. Each is additive: the registry keeps **31** endpoints, and no member changes meaning.
- **Holidays (D3, 1.11a).** `CalendarResponse.holidays`: `{ date: LocalDate, name }[]` (the name ≤ 48 characters, like config's), at most one per day of the range. The server resolves the vertical's holidays inside the requested range, recurring `MM-DD` entries included. **Rule:** a holiday closes the weekly hours, and an extra opening on a holiday opens that time.
- **`excludeBookingId` (U3, 1.11a).** `AvailabilityQuery` gains an optional `excludeBookingId` (a UUID, so still a string in the query), so a reschedule can be offered the times next to the showing's own slot. **For 2.6:**
  - the server checks that it names a booking of the session's tenant (the golden rule: the tenant comes from the session) and otherwise answers `NOT_FOUND`, the endpoint's declared error, so another tenant's booking looks the same as none (the mock does the same);
  - a token issued for an overlapping time and used for a **create** still fails at insert with `SLOT_TAKEN` (the exclusion constraint decides, ADR-0003);
  - reschedule's `UPDATE bookings SET during=… WHERE id=… AND version=…` gains `AND status = 'confirmed'`, and a cancelled row answers `STALE_VERSION` (C2.2).
- **`availability.changed` (D4, 1.11b).** `REALTIME_EVENT_TYPES` gains `availability.changed`, with `id` the agent's ID. It's sent after an agent's hours are saved and after an exception is added or deleted. Clients refresh `["calendar"]` and `["availability"]`. An older client treats it as unknown and refetches everything (§13).
- **`Resource.origin` means the origin of the agent's weekly hours (e).** Agents themselves are inherited read-only (C2.3); saving hours copies that agent's rules into the sandbox (`own`). No shape change.

## Revision 1.12 (owner, 2026-12-29; ADR-0022, decision 50)
The first page that reads Insights (1.12) showed what the 1.3 shapes couldn't say. Nothing has shipped on them, so they change in place; the registry keeps **31** endpoints. ADR-0022 defines every number.
- **`INSIGHTS_WINDOWS`** is `7d` and `30d` (was `24h`, `7d`, `30d`).
- **`InsightsSummary`** (`GET /api/insights`, whose only key is still `window`):
  - `scope` (`demo` | `business`), `timeZone`, `from`, `to` (the last day is today), `generatedAt`;
  - `countingSince` and `lastConversationOn`: days, or `null`. **No clock time of anything a visitor did leaves the server;**
  - `current`, and `previous` or `null` when counting hadn't begun by the first day of the earlier period. Each has `conversations`, `replayConversations`, `bookings` as its two parts (`byAssistant`, `picked`; the page adds them, so a total can't disagree with them), `replies` (`finished`, `stopped`, `failed`), and three pairs of percentiles: `replyMs`, `firstWordsMs`, `tokensPerConversation`. Each percentile is `null` on its own when there are too few;
  - `days`: one entry per day of the window, with `conversations`, `bookings`, `replies` (finished ones) and `replyMs`. The counts are `null` before counting began;
  - `models` (`provider`, `model`, `replies`) and `actions` (`tool`, `worked`, `failed`, `declined`): counts, so a rate is never shown without its number.
- **`EvalRunSummary`** has `cases`, `passedFirst` and `passedEvery` instead of `passRate` and `passAllK`. **`EvalRunsResponse`** is `{ timeZone, live, replay }`, at most 30 and 10 runs, newest first. It names the zone itself (added while building), so the runs can be dated when the counts are late or failed. Two lists, because with one list of 60, the frequent Replay runs could push every live run out. Full runs of the session's vertical only.
- **`AGENT_EVENT_KINDS`** gains `reply` and `booking`.
- **The slot token's payload** gains the conversation's own ID, optional (2.5), never the `conversation_key`: the token is signed, not encrypted (corrected at the gate, decision 51). The contract sees no change: a token is an opaque string of at most 256 characters.

## Alternatives considered
| Option | Why not |
|---|---|
| `zod/mini` everywhere | 6.6 vs 26.2 KB, but `import type` plus a Zod-free `values` entry gives the client 0 KB and keeps standard Zod's API for server code and `config` |
| Contracts imported at runtime by the SPA (validate responses) | 18–31 KB of client JS, plus CPU spent re-validating our own server's output |
| `{ error: { code, message } }` (the 0.4 shape) | Non-standard; RFC 9457 is the IETF format, with a media type clients and tools recognize |
| `type: "about:blank"` with a `code` | RFC 9457 §4.2.1 reserves `about:blank` for problems with no meaning beyond the HTTP status; ours have domain meaning |
| `@hono/zod-openapi` as the registry | A new runtime dependency tied to one validator; our registry is plain data. OpenAPI can be generated later with `z.toJSONSchema` |
| One generic `search_catalog` input with `filters: Record<…>` | Records and unions aren't portable to strict tool schemas, and the model wouldn't see the vertical's real filter names |
| Prices in minor units for the LLM | "Under $500k" would have to be sent as 50,000,000 cents; it's error-prone |
| Prices named "dollars" | Breaks the European vertical (4.5); whole units of the tenant's currency fit every vertical |
| `[[c:<uuid>]]` citations (plan as first written) | ~36 characters per citation against Groq's 8K TPM, and models garble long IDs |
| `reschedule_or_cancel(action, newSlotToken?)` | A conditionally required argument that JSON Schema can't express; one approval card for two different writes |
| The model computes dates | Date arithmetic and DST are where models hallucinate; the plan already has a deterministic resolver (B2.10) |
| Approval card built from tool-call arguments | The model could word the card one way while the token books another slot; only server-produced `SlotOffer`s are displayed |
| `z.url()` for media | Accepts `https://user:pass@…`, spaces and an uppercase scheme |
| (1.4a) Rentals as their own category | Category is the property type (an apartment can be rented or sold); sale vs rent is the price interval |
| (1.4a) Responsive sizes by file-name convention (`…-960.avif` next to `url`) | Implicit coupling; external images have no siblings. Explicit `variants` work for local files and image CDNs alike |
| (1.4a) Credits only in a separate manifest | The UI must render attribution next to the media, so it travels with the media |

## Consequences
- **Positive:**
  - One definition per wire shape, with a test that every exported schema has examples.
  - The client pays nothing for contracts.
  - Errors are a standard format with exact status codes.
  - The tenant can't come from a request or a tool argument; tests enforce it.
  - Tool schemas stay small and portable, and prompts stay lean.
  - Demo listings can look like a real brokerage's.
- **Negative:**
  - Two import styles (types plus `/values` on the client).
  - Handles need a per-conversation map on the server (3.5).
  - The registry is a checklist, not runtime routing: handlers must keep their `satisfies` checks.
  - The schema gains columns (C2.1): `catalog_items` (`price_interval`, `description`, `highlights`, `location`, `media`), `resources` (`key`, `role_title`, `avatar_url`), `leads` (`budget_*_cents`) and the `documents.status` / `leads.source` enums.
  - The Worker gained 1.35 KiB raw / 0.67 KiB gzip for the problem 404 (the `ERROR_STATUS` and `ERROR_TITLE` maps).
- **Revision 1.4a consequences:** the schema gains `leads.budget_interval`; `catalog_items.media` JSON gains `variants` and `credit`; every `search_catalog` prompt gains one nullable enum key (about 40 tokens).
- **Still to verify:**
  - That each provider accepts the tool schemas, live (3.1, 3.4), including the `type: [X, "null"]` form.
  - The `toModelOutput`-style AI SDK hook and the `UIMessage` data-part option names on the installed `ai` version (3.4, 3.5).
  - The Turnstile token length cap (2,048) and its ledger row (3.8).
  - The slot-token format and its length (2.5); the contract only checks the character set and a 256-character cap.
  - Stable keys for fixtures and eval citations (`catalog:maple-st-3bed`) (1.4, 2.2).

## Verification
- **Step 1.3 (2026-12-08): PASS.**
  - `pnpm --filter @orvix-ai-crm/contracts test` → **741 passed, 0 skipped** across 6 files:
    - `contracts.test.ts` 527: every exported schema (enums from their options, aliases through their target) accepts its valid examples and returns them unchanged through `JSON.stringify` → `JSON.parse` → validate; rejects its invalid ones at the expected path; rejects unknown keys; and has identical input and output JSON Schemas (no default or transform).
    - `endpoints.test.ts` 158: unique routes; path params equal the params schema; no body on GET or DELETE; string-only query schemas; response vs status and kind; valid, non-implicit error codes; only health, warm and me are public.
    - `tools.test.ts` 31: every tool input and the extraction base are portable; 200 random vertical filter specs compile to portable inputs; the builder flattens, bounds and rejects collisions; the price description names no currency; 15 non-portable shapes are caught; no endpoint request or tool input has a tenant, user or session key.
    - `properties.test.ts` 12 (fast-check): timestamps round-trip and sort as strings; `LlmLocalDate` ≡ `LocalDate` (1,000 runs); `LlmEmail` ≡ `Email`; dangerous URL schemes are never accepted (500 runs); clean paths are always accepted; control characters; code-point limits; range filters; each problem code only with its own status.
    - `values.test.ts` 10: `values.ts` loads with `zod` mocked to throw, and a control module that imports Zod fails under the same mock; error maps are complete; citation markers; `utf8ByteLength` equals `TextEncoder` (500 runs, including lone surrogates).
    - `index.test.ts` 3.
  - **Negative probe:** a `tenantId` field temporarily added to `book_appointment`'s input failed 4 tests ("is derived by the server and must never be a model argument"). The file was restored byte for byte (`cmp`) and the tests passed again.
  - **U7:** `@orvix-ai-crm/config` still **151/151**, real estate 3/3, agency 2/2; `pnpm white-label:validate real-estate` → valid, 0 warnings.
  - **Worker:** 3/3 tests. `/api/health` is checked against `HealthResponse`; an unknown path gives a 404 `application/problem+json` that passes `Problem`, with `type` resolved against the request origin.
  - `pnpm verify`: Biome 120 files clean; `turbo boundaries` 70 files in 10 packages, no issues; turbo **21/21**.
  - `pnpm check:bundle`: PASS. Upload **23.18 / 9.01 KiB** (was 21.83 / 8.34); local startup median 16.5 ms. The built Worker contains no Zod: only the two error maps and `problemTypePath` from `/values`.
  - **Client imports (esbuild 0.28.2, minified):**
    - `import type` of contracts: 0 bytes from contracts.
    - `LEAD_STAGES` from `/values` **and** from the main entry: 254 B gzip, no Zod (was 18.3 KB).
    - A runtime schema (admin pages only): 31 KB gzip.
- **Step 1.4a (2026-12-08): PASS.** Contracts **753 passed** (was 741): new examples for `HttpsUrl`, `MediaCredit`, `MediaVariant`, both media shapes, the rental search and the monthly extraction; the `search_catalog` key list includes `priceInterval`; LLM portability unchanged. MSW (`apps/platform/src/client/mocks`) serves all **31** registry endpoints, checked by a parity test against `ENDPOINTS` and by contract parsing of every response (ADR-0015).
