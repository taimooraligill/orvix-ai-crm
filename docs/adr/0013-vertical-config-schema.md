# ADR-0013: VerticalConfig: config folders as workspace packages, fixed lead stages, declarative fields, locale rules and AI disclosure

- **Status:** Accepted (owner, 2026-12-08: upgrades U1, U2, U4 and U5, the validation rules, and the US + Europe market split). **Revised 2026-12-08 in 1.3 (ADR-0014, U7):** `Slug`, `FieldKey`, `Currency`, `TimeOfDay`, `TimeZone`, `WeeklyHours`, `WEEKDAYS` and `dayHoursProblems` moved to `@orvix-ai-crm/contracts` unchanged and are re-exported by config; `filterKind` returns the contracts' `FilterKind`; the reserved catalog and lead keys gained the 1.3 fixed fields (`description`, `highlights`, `location`, `media`, `priceInterval`, `origin`; `budgetMinCents`, `budgetMaxCents`, `budgetMinWholeUnits`, `budgetMaxWholeUnits`, `currency`). **Revised 2026-12-08 in 1.4a** (resources gain `roleTitle`/`avatar`; rentals in the real-estate config; seed files are validated; `config` may depend on `core`); see "Revision 1.4a". **Revised 2026-12-09 for 1.7** (agency `copy` and `landing`; vertical `showcase`); see "Revision 1.7". **Revised 2026-12-22 for 1.10** (`catalog.priceIntervals` labels, ADR-0020 U2; at the 1.10a gate: `countNoun` on count fields and the text rule); see "Revision 1.10". **Revised 2026-12-29 for 1.13** (`site`, `sampleContact`; ADR-0023); see "Revision 1.13".
- **Date:** 2026-12-08
- **Plan step:** 1.2 (U3, the package-boundary check, is recorded in ADR-0008)

## Context
- **What has to be configurable.** PLAN C2.6 defines `VerticalConfig`, the only thing a white-label fork edits:
  - brand, copy, terminology, services, booking rules
  - catalog, qualification and agent policy
  - seed and eval files

  ADR-0012 added two brand layers (agency + client) and the three-seed colour model. Design-system §12 sets copy limits.
- **Config is TypeScript, not JSON.** It can't be read by packages that don't declare `@orvix-ai-crm/config`: pnpm only links workspace packages into the projects that depend on them.
- **The database already fixes some vocabularies** (PLAN C2.1): `leads.stage` is `new|qualified|booked|won|lost`, and `resources.kind` is `agent|staff|room`. A free-form `pipeline.stages` list would let config disagree with the database.
- **Four consumers need one field definition.** `qualification` and `catalog.attributes` feed:
  - LLM extraction, which needs JSON Schema
  - CRM card labels
  - catalog filters (range, options or toggle, plus units)
  - seed validation

  Hand-written Zod would hide labels and units in `.meta()`, so the UI would have to read Zod internals. Transforms also break JSON Schema: `z.toJSONSchema` throws on them (checked on Zod 4.6.7).
- **Locale facts (checked locally on Node 22.14, 2026-12-08):**
  - `Intl.Locale#getTextInfo()` isn't Baseline, and Node 22 only has the deprecated `textInfo` getter ([MDN](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl/Locale/getTextInfo)).
  - `Intl` has no `square-foot` or `square-meter` unit (RangeError).
  - `Intl.DateTimeFormat` accepts `+05:00` and maps `EST` to `America/Panama`.
  - `Intl.getCanonicalLocales` accepts `english` (a 5–8-letter language subtag is valid grammar).
  - Whitespace word counts fail for scripts without spaces: a Japanese phrase counts as 1 word by spaces and 5 by `Intl.Segmenter`.
- **AI disclosure.** EU AI Act Art. 50(1) requires telling people they're talking to an AI system, at the latest at the first interaction. It has applied since 2026-08-02, and the Digital Omnibus didn't delay it ([Goodwin, 2026-08](https://www.goodwinlaw.com/en/insights/publications/2026/08/alerts-technology-dpc-eu-ai-act-transparency-obligations-now-in-force), [Jones Walker](https://www.joneswalker.com/en/insights/blogs/ai-law-blog/yes-august-2-still-matters-the-eu-approved-a-high-risk-ai-delay-but-most-trans.html)). EEA visitors use the widget.
- **CPU budget.** Workers Free gives 10 ms of CPU per request, so runtime code shouldn't parse config.

## Decision
1. **U1: config folders are workspace packages.**
   - `verticals/<key>/` is `@orvix-ai-crm/vertical-<key>`, and `agency/` is `@orvix-ai-crm/agency`. Each depends on `@orvix-ai-crm/config`.
   - Each folder has its own `index.test.ts`, so `turbo run test` (and CI) validates every vertical and the agency on every push, with per-package caching.
   - `pnpm white-label:validate <key>` runs the same checks from the command line.
2. **U2: fixed enums live in `packages/contracts`.**
   - `LeadStage` and `ResourceKind` are the first contracts.
   - `pipeline.stages` is an exhaustive record of labels over `LeadStage`: verticals rename stages and never add or remove them.
   - `resource.kind` is a `ResourceKind`.
3. **U4: declarative field lists.**
   - `qualification.fields` and `catalog.attributes` are lists of `{ key, type, label, description, unit?, min/max, options, optional? }`.
   - The types are `text`, `number`, `integer`, `boolean`, `enum`, `multiEnum` and `date`.
   - Config compiles a list to Zod:
     - catalog attributes are required unless marked `optional`
     - qualification values are all nullable, with every key present (strict structured-output friendly)
     - both reject unknown keys
   - `qualificationJsonSchema()` emits JSON Schema with titles, descriptions and units.
   - A filter's kind comes from its field type, so a mismatch can't be written.
4. **U5: `agent.disclosure` is required.** It's a short string the widget shows when it opens. The assistant has no human name.
5. **No defaults and no transforms.**
   - A parsed config equals its source object (a type test asserts `z.input` = `z.output`).
   - Runtime code imports the object without parsing.
   - Validation runs in tests and the CLI only. The entry point `@orvix-ai-crm/config` has no Node APIs; file checks live in `@orvix-ai-crm/config/node`.
6. **Validation rules** (owner-approved; full list in `docs/white-label.md`):
   - Every object is strict (unknown keys and typos fail).
   - Copy:
     - limits from design-system §12, plus FAQ question ≤ 80 characters, 3–8 FAQs, eyebrow ≤ 32, CTA headline ≤ 8 words, buttons ≤ 3 words and ≤ 24 characters
     - characters counted as graphemes, words with `Intl.Segmenter` in the config's locale
     - copy must be NFC, trimmed, with no double spaces, control or bidi characters, or emoji
     - hype words and "!" give warnings only
   - Locale:
     - `locale` is a canonical BCP 47 tag with a 2–3-letter language
     - text direction comes from the locale's script, never configured
     - terminology carries exactly the plural forms the locale uses (`Intl.PluralRules`)
     - `currency` is a known ISO 4217 code; prices are minor units
   - Brand:
     - seeds are opaque `#RRGGBB` only
     - the wordmark is text and must spell `brand.name` (WCAG 2.5.3)
     - logo SVGs must be in the folder, ≤ 8 KB, with a `viewBox` and no script, `<style>`, `foreignObject`, event handlers, external links, `data:`/`javascript:` URLs, animation or text
     - marks are `aria-hidden`: the text wordmark is the accessible name
   - Booking:
     - time zones are `UTC` or an IANA Area/Location name
     - weekly hours are named `mon…sun` (all required, `[]` = closed), `HH:MM` and in order, with a break between intervals and no overnight intervals
     - slot steps divide an hour; durations are multiples of 5; the horizon is ≤ 60 days
     - holidays are `YYYY-MM-DD` or recurring `MM-DD`
     - every resource names real services, and every service has a resource with opening hours
   - Field keys can't reuse fixed `catalog_items` or `leads` column names, `budget` included.
   - `system.md`:
     - only allow-listed placeholders (`{{brand.name}}`, `{{terminology.lead.other}}`, …)
     - ≤ 6,000 rendered characters (Groq's 8K tokens/minute, step 0.8)
     - a literal brand name gives a warning
   - Config paths are relative and inside the folder; real paths are checked too (symlinks).
   - The CLI checks `<key>` is a slug before using it as a path. Exit codes: 0 valid, 1 invalid, 2 usage.
7. **Markets (owner).**
   - The agency layer is globally neutral, in US English (`en-US`).
   - The real-estate flagship is US: `en-US`, USD, `America/New_York`, sq ft. Terminology is Buyer / Showing / Agent / Property; the brand is the fictional **Cairnfield Realty**, always badged "Demo".
   - The second demo vertical uses a European or UK locale (£ or €, a European time zone), so switching verticals shows multi-region, multi-currency white-labeling.

## Revision 1.4a (owner, 2026-12-08)
- **Resources:** optional `roleTitle` (≤ 48 characters) and `avatar` (an image inside the vertical's `media/` folder, served at `/media/<key>/…`, at most 64 KiB, checked to exist). **Demo agents use monogram avatars** drawn from initials and brand tokens (owner): no photos of real people as fictional agents. `avatar` is for a client's consented team photos.
- **Rentals (U4, real estate):** category `apartment`; the lead term "Client"; the `won` stage reads "Deal agreed"; qualification field `lookingTo` (buy / rent / either), with buyer-only fields labelled as such; copy "Homes for sale and rent"; out-of-scope topic "Topics unrelated to buying or renting a home"; the system prompt asks whether the client wants to buy or rent. `budgetInterval` joins the reserved lead keys.
- **Seed files are validated:** `white-label:validate` (and the new `pnpm fixtures:validate`) parse `seed/catalog.json`, `seed/leads.json`, `seed/bookings.json` and `seed/docs/*.md` and materialize them at now and six anchor dates (ADR-0015). The 1.2 note "file existence is checked once 1.4 creates them" is closed for seeds; the eval cases file is still checked in Phase 3.
- **Package boundary:** `config` may depend on `core` (relative-time and UUIDv5 helpers); verticals and the agency reach `core` through `config`, so their allow lists include it.

## Revision 1.7 (owner, 2026-12-09: D3, D5, D7 of the 1.7 plan)
- **`AgencyConfig = { locale, brand, copy, landing }`.**
  - `copy` is the shared `CopySchema` with the same limits and checks as a vertical's (hero, 3–4 value props shown as the landing's proof strip, 3–8 FAQs, closing call to action).
  - `landing` holds what `CopySchema` doesn't cover:
    - `seo`: `title` ≤ 60 characters, `description` ≤ 160, `siteUrl` (an `https:` origin with no path, used for the canonical and Open Graph URLs);
    - `trust`: 2–3 short trust-row items (≤ 32 characters each);
    - `sections`: a short label (nav link and eyebrow) and a headline (≤ 8 words, ≤ 60 characters) per landing section, with an optional lede (≤ 160);
    - `steps`: 3–4 "how it works" steps (title ≤ 32, body ≤ 90);
    - `verticals`: the featured demo verticals in display order (1–6 slugs; one today, the switcher in 4.6).
  - Every string goes through the same copy rules (graphemes, `Intl.Segmenter` words, NFC, no emoji or bidi controls, hype-word warnings). The validator checks that each featured vertical exists.
- **`VerticalConfig.showcase` (new; the vertical owns and validates its own seed):**
  - `scenarios`: 1–3 (owner-approved at the 1.7 gate; real estate uses 3), each with a chip `label` (≤ 24 characters, ≤ 3 words), the key of a seed lead whose replay conversation it shows, and how many of its opening messages to show (2–4); labels and leads are unique;
  - `listings`: 0–2 active listing keys whose walkthrough clip supplies a self-hosted still (D4: no hotlinked photo on the landing page; a vertical without clips shows none; real estate uses 2).
  - `white-label:validate` and `fixtures:validate` check that the keys exist, the conversation is long enough and opens with the visitor, a shown booking has its booking fixture, and each listing is active with a clip poster under `/media/<key>/`.
- **Agency validation (1.7):** `pnpm white-label:validate agency` validates the agency folder (schema, logo files, contrast gate, featured verticals that exist, copy voice warnings), and the build refuses an agency config that fails the schema, like the brand contrast gate.
- **Why the scenarios live with the vertical:** the vertical's validator already loads and checks its seed, and each vertical brings its own scenarios to the 4.6 switcher. The agency only chooses which verticals to feature.

## Revision 1.10 (owner, 2026-12-22; ADR-0020 U2)
- **`catalog.priceIntervals` (new, required):** `{ one_time, month }`, the labels of the two price intervals (`PRICE_INTERVALS`) as the catalog's filters, sort hints, table and editor show them. Real estate: "For sale" / "For rent"; a clinic might say "One-off" / "Monthly plan". Labels follow the copy rules (graphemes, NFC, no emoji or bidi controls) with at most 24 characters and 3 words, like button labels.
- **Why:** a price range only compares within one interval (ADR-0014 "Revision 1.4a" U1), so the catalog asks which one; the words are the vertical's, never app code's (no brand or vertical literal in app code, ADR-0012 §5).
- **Client side:** the labels reach the browser in the lazy `virtual:orvix-catalog` module with the rest of the catalog spec (ADR-0020 U1), not in the first-load brand registry.
- **`countNoun` on `number` and `integer` fields (new, optional; 1.10a gate round 1, answer 4):** the noun after a count, in the plural forms the locale uses, the shape `terminology` has (`PluralLabel`, now shared in `primitives.ts`). Real estate: bedrooms `{ one: "bedroom", other: "bedrooms" }`, bathrooms `{ one: "bathroom", other: "bathrooms" }`. Validated like terminology (exactly the locale's forms); a field has a `unit` or a `countNoun`, not both.
- **One fact formatter:** the landing page's showcase, the chat's property cards and the catalog's cards all format a fact with `factLabel`: a unit ("1,850 sq ft"), a count noun picked by `Intl.PluralRules` ("1 bedroom", "2.5 bathrooms"), or, with neither, the label first ("Year built 1962"), which reads right at any count. Before, a unitless count read "1 bedrooms" in the chat (4 of the 24 seed listings have 1 bedroom, 4 have 1 bathroom).
- **Text fields follow the wire rule** (ADR-0014 "Revision 1.10"): config compiles a `text` field to `singleLine(maxLength)`.

## Revision 1.13 (owner, 2026-12-29; ADR-0023, decision 52)
- **`site` (new, required):** `"demo"` or `"business"`, with no default: every vertical's file says which one it is. The notice about personal data, the booking form's sample details and Insights' `scope` follow it. The "Demo" chips follow in 4.6.
- **`sampleContact` (new):** `{ name, email, phone }`, what a demo's booking form opens with. A demo must have it and a business site must not: both are validation errors. It lives in the vertical's folder because a number that's fictional in one country can be real in another.
  - The seed validators check it by the rules for seed clients (`example.com`, `.net` or `.org`; 555-0100 to 555-0199), and that no seed client has the same address: bookings match clients by email.
  - The phone rule knows only US numbers today (4.5).
- **The landing page features demos only:** the build refuses a `business` vertical in `landing.verticals`.
- **The scaffold (4.5) always writes `"demo"`.** Making a site a client's is a deliberate edit.

## Alternatives considered
| Option | Why not |
|---|---|
| Verticals as plain folders imported by path | pnpm doesn't link `@orvix-ai-crm/config` for them; no per-vertical type-checking or cached validation in CI |
| Config's own test validating every vertical | Turbo's cache for `config#test` doesn't see vertical files, so a broken vertical could pass from cache |
| Free-form `pipeline.stages` (C2.6 as first written) | Can disagree with the `leads.stage` DB enum |
| Hand-written Zod for `qualification` and attributes (C2.6 as first written) | Labels, units and filter kinds would hide in `.meta()`; transforms and refinements silently break JSON Schema |
| Schema defaults (e.g. `roundness` 0.55, conventional seed paths) | Runtime readers of the raw object would miss them, or every consumer would have to parse (CPU) |
| `Intl.Locale#getTextInfo()` for direction | Not Baseline; Node 22 has only the deprecated getter |
| Word counts by splitting on spaces | Wrong for scripts without spaces |
| A `<title>` with the brand name inside each SVG | Duplicates `brand.name` in an asset (renames take two edits); the visible wordmark already names the logo |

## Consequences
- **Positive:**
  - A new vertical is one folder validated on every push.
  - Config typos fail.
  - Stage labels can't drift from the database.
  - One field definition feeds extraction, cards, filters and seeds.
  - RTL and plural-heavy locales work from config alone.
  - Prompts never hard-code the brand.
- **Negative:**
  - Each vertical carries a `package.json`, `tsconfig.json` and `turbo.json` (`white-label new` copies and renames them).
  - Field types are a fixed set, less expressive than arbitrary Zod.
  - Cross-field rules run only after field shapes are valid (Zod's two-pass behaviour), so a fix can reveal new errors.
  - Zod still runs cross-field rules after a field *refinement* fails, so every rule must tolerate refined-invalid values. A fuzz test guards this.
- **Still to verify:**
  - Provider-specific JSON Schema limits for extraction (Gemini's subset, Groq strict mode) in 3.6.
  - Seed and eval file existence in 1.4 and Phase 3.
  - SVG rendering, the contrast gate and the brand-literal guard in 1.5.
  - Per-tenant full-text-search language for non-English verticals in 2.1 (`chunks.tsv` hard-codes `'english'`).

## Verification
- **Step 1.7 (2026-12-09): PASS.** Config **266 passed** (was 218): 32 new rejection rows (22 agency, 10 showcase), the agency type and invalid-locale tests, `buildShowcase` (projection with renumbered citations, card facts and stills; no lead name, email or phone in the output; the booked card; each seed error), the agency validator (featured verticals, voice warnings) and CLI path (exit 0 / 1). `pnpm white-label:validate real-estate`, `pnpm white-label:validate agency` and `pnpm fixtures:validate` valid; a listing without a clip in the showcase fails both seed validators; a 9-word agency headline fails the CLI (exit 1) and the build.
- **Step 1.4a (2026-12-08): PASS.** Config **187 passed** (was 151): the seed builder (33 tests, incl. a 300-run property over any "now" from 2026 to 2028), fixture-file loading, anchor-labelled errors and the `fixtures:validate` CLI (exit 0 / 1 / 2). Real estate **12 passed** (docs state the configured hours, lead time, horizon, service lengths, holidays and agents; listings sit in real ZIPs with consistent neighborhoods and calibrated prices). `pnpm white-label:validate real-estate` → valid, 0 warnings.

- **Step 1.2 (2026-12-08): PASS.**
  - `pnpm --filter @orvix-ai-crm/config test`: **151 tests passed**, including:
    - one rejection test per rule (93 rows)
    - property tests: copy limits, word counts, an opening-hours model, and a fuzz test (any single value corrupted or removed, 1,000 runs, never throws)
    - temp-folder file and CLI tests
  - **Bugs found by these tests and fixed:**
    1. An invalid locale crashed the cross-field rules (`Intl.Segmenter` RangeError).
    2. The SVG `href`/`url()` patterns rejected same-document `#fragment` links (regex backtracking).
  - `pnpm white-label:validate real-estate` → `✔ verticals/real-estate: valid (0 warning(s))`, exit 0.
  - **Exit 1 (real CLI):** a bad seed plus a 12-word headline reported both errors. The files were then restored byte for byte.
  - **Exit 2:** `../../etc`, no argument and an unknown key, all through `pnpm`.
  - Package tests: agency 2/2, real-estate 3/3, contracts 3/3.
