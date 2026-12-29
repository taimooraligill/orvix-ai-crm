# White-label template

> Goal: a new vertical or client demo in **about 2 hours or less**. Measured and published in Phase 4 (steps 4.5 and 4.6).

## What a vertical is

Each vertical is one folder, `verticals/<key>/`, and one workspace package, `@orvix-ai-crm/vertical-<key>`. It's validated against `VerticalConfig` (`packages/config`, ADR-0013).

| File | Purpose |
|---|---|
| `package.json`, `tsconfig.json`, `turbo.json` | Workspace package (depends on `@orvix-ai-crm/config`; boundary tag `vertical`) |
| `index.ts` | `export default defineVertical({ key, site, sampleContact, locale, currency, … })`, assembling the files below. `site` says whether this is a demo or a client's site (see "A demo or a client's site") |
| `index.test.ts` | Runs the full validation in `turbo run test`, so CI checks every vertical on every push |
| `brand.ts` | Name; logo (`mark` SVG, optional `tile`, text `wordmark` that spells the name); three seed colours (`primary`, `secondary`, `tint`, optional `primaryDark`); roundness; heading style. Tokens are generated and contrast-checked at build time (ADR-0012, `docs/design-system.md`) |
| `assets/mark.svg` | The logo mark: `aria-hidden`, no text, no scripts or external links (checked) |
| `copy.ts` | Hero, 3–4 value props, 3–8 FAQs, CTA (length-limited) |
| `terminology.ts` | `terminology`: lead / booking / resource / catalogItem labels with the locale's plural forms (for example Buyer / Showing / Agent / Property). `pipeline`: labels for the five fixed lead stages |
| `services.ts` | Bookable services: duration, buffer, price in minor units of `currency` |
| `booking-rules.ts` | Time zone, slot step, lead time, horizon, weekly hours (`mon`…`sun`), resources, holidays |
| `catalog.ts` | Categories, attribute field list, card fields, filter fields, the price intervals' labels |
| `qualification.ts` | Field list for lead extraction; also drives the CRM card fields |
| `agent.ts` | Persona, AI disclosure, escalation message, out-of-scope topics, prompt path |
| `prompts/system.md` | Persona, scope, policy. Uses placeholders such as `{{brand.name}}` instead of literals |
| `seed/` | `docs/*.md`, `catalog.json`, `leads.json`, `bookings.json`, `market-notes.md` (all synthetic; 1.4a). Rows use slug keys (IDs are derived), whole currency units and relative dates; contacts use `example.com` and 555-0100–0199 numbers (ADR-0015) |
| `media/` | Self-hosted listing clips and posters (content-hashed, served at `/media/<key>/`), `clips.json` (clip sources, trims and credits; input to `pnpm media:build`) and `credits.json` (provenance of every hotlinked photo). Listing photos themselves are hotlinked, so they take 0 bytes here (1.4b) |
| `evals/cases.yaml` | Vertical-specific eval cases (Phase 3) |

**The agency layer** (Orvix Systems) lives in `agency/` (`@orvix-ai-crm/agency`): `{ locale, brand, copy, landing }` from 1.7 (ADR-0013 "Revision 1.7": the landing copy, SEO with the site's `https:` origin, trust row, section titles, steps and the featured verticals). Each vertical brings its own landing `showcase` (1–3 replay scenarios and up to 2 listings with self-hosted stills). `pnpm white-label:validate agency` checks the agency folder. A fork that resells under its own name swaps that folder.

## A demo or a client's site (1.13, ADR-0023)

Every vertical says which one it is: `site: "demo"` or `site: "business"`. There is no default.

| | `"demo"` | `"business"` |
|---|---|---|
| The notice not to enter real personal details | at every place where free text is stored or sent to an AI provider | none |
| The booking form | opens with `sampleContact`, which can be changed | opens empty; `sampleContact` is a validation error |
| Insights | "this demo's assistant" | "your assistant" |
| Can be featured on the agency's landing page | yes | no, the build refuses it |
| The "Demo" chips and "this demo" in some sentences | shown | **still shown until 4.6** |

- **A client's site may drop the notice only with paid keys that keep no data** (zero data retention). The ledger accepts Gemini's free tier only with the notice, because Google may use the text and let people read it.
- `sampleContact` uses an `example.com` address that no seed client has, and a phone number reserved for fiction. The check knows only US numbers today (4.5).
- `white-label new` always writes `"demo"`.

## Markets (owner, 2026-12-08)

- **Agency:** globally neutral, US English spelling.
- **Real estate (flagship):** US market (`en-US`, USD, `America/New_York`, sq ft); the fictional brand **Cairnfield Realty**, always badged "Demo".
- **Second demo vertical (clinic, 4.5):** a European or UK locale (£ or €, a European time zone). Switching verticals on the landing page then shows multi-region, multi-currency white-labeling.

## What `pnpm white-label:validate <key>` checks

Exit codes: **0** valid (warnings allowed), **1** invalid config, **2** usage error. `<key>` must be a slug before it's used as a path.

- **Structure:**
  - Every object is strict: unknown keys and typos fail.
  - `key` matches the folder name and the package name.
  - There are no schema defaults, so the config file is exactly what runs.
  - `site` is there; a demo has a `sampleContact`, a business site has none (1.13).
- **Brand:**
  - Seeds are opaque `#RRGGBB` only.
  - `roundness` is 0–1.
  - The wordmark spells `brand.name` (WCAG 2.5.3).
  - **Contrast gate (1.5a, ADR-0012):** the generator fits the three seeds in both modes; any text or control pair under WCAG 2.2 AA (4.5:1 text, 3:1 large text, borders and focus rings, incl. the sidebar ring and the 12-step scales) is an error naming the mode, the pair and the ratio. The platform build fails on the same result.
  - **Logo SVGs:**
    - inside the folder (real path checked), ≤ 8 KB, with a `viewBox`
    - no `<script>`, `<style>`, `foreignObject`, event handlers, external links, `data:` or `javascript:` URLs, animation, or text
- **Copy (design-system §12):**

  | Field | Limit |
  |---|---|
  | Hero headline | ≤ 8 words and ≤ 60 characters |
  | Subhead | ≤ 160 |
  | Eyebrow | ≤ 32 |
  | Value props | 3–4: title ≤ 32, body ≤ 90 |
  | FAQs | 3–8: question ≤ 80, answer ≤ 280 |
  | CTA headline | ≤ 8 words |
  | Buttons | ≤ 3 words and ≤ 24 characters |

  - Characters are graphemes; words come from `Intl.Segmenter` in the vertical's locale.
  - Text must be NFC and trimmed, with no double spaces, line breaks, bidi controls or emoji.
  - Hype words and "!" are **warnings**.
- **Locale:**
  - `locale` is a canonical BCP 47 tag; direction (LTR or RTL) is derived from its script.
  - Terminology has exactly the plural forms the locale uses.
  - `currency` is a known ISO 4217 code.
- **Booking:**
  - **Time zone:** `UTC` or an IANA Area/Location name (no `EST` or `+05:00`).
  - **Weekly hours:**
    - all seven days are required; `[]` means closed
    - times are `HH:MM`, in order, with a break between intervals and nothing past midnight
  - **Steps and ranges:**
    - the slot step divides an hour
    - durations are multiples of 5
    - the horizon is ≤ 60 days, and the lead time is shorter than the horizon
  - **Holidays:** `YYYY-MM-DD` or recurring `MM-DD`, real dates only.
  - Every resource offers real services, and every service has a resource with opening hours.
- **Fields:**
  - Keys are camelCase and unique, and never a fixed `catalog_items` or `leads` column (`price`, `email`, `budget`, …).
  - Enum options are unique.
  - Card and filter fields exist, and filters are numeric, enum or boolean (or `price`).
  - A `number` or `integer` field may carry a `countNoun` in the plural forms the locale uses (`{ one: "bedroom", other: "bedrooms" }`): cards then read "1 bedroom", "3 bedrooms". A field has a `unit` or a `countNoun`, not both; with neither, cards put the label first ("Year built 1962").
  - `text` fields follow the wire rule for all text: one line, not blank, no control or bidi characters (ADR-0014 "Revision 1.10").
  - How the catalog editor shows a field follows from its spec (1.10a): an `integer` with `max − min ≤ 20` gets a stepper (typing works); other numbers a text field with the unit as a suffix; `enum` a select; `multiEnum` checkboxes up to `maxItems`; `boolean` a switch; `date` a date field. A range filter on a number with `max − min ≤ 10` is a minimum select ("Any", "1+" …); wider ones get Min and Max fields.
  - `catalog.priceIntervals` labels both price intervals (`one_time`, `month`; for example "For sale" / "For rent"): at most 24 characters and 3 words each, and different from each other (1.10a, ADR-0013 "Revision 1.10").
  - Qualification fields are always nullable (no `optional`).
- **Agent:**
  - `disclosure` is required.
  - `system.md` exists in the folder, uses only allow-listed placeholders, and renders to ≤ 6,000 characters.
  - A literal brand name in the prompt is a warning.
- **Paths:** seed and eval paths are relative and inside the folder. Seed files are parsed, cross-checked and materialized at now and six anchor dates (1.4a); the eval cases file is checked from Phase 3.
- **Team photos:** `booking.resources[].avatar` is optional (a consented photo inside `media/`, ≤ 64 KiB). Without it the UI draws a monogram from the name and brand tokens; demo verticals always use monograms.
- **Listing media (1.4b):**
  - Photos are hotlinked only from allow-listed hosts (`images.unsplash.com`, mirrored by the CSP), keep `ixid`, carry their intrinsic size and a credit, appear in `media/credits.json`, and aren't reused across listings.
  - Only featured listings may carry a clip: 10–12 s, ≤ 4 MiB, with a bright mid-clip poster ≤ 300 KiB.
  - Files in `media/` that the catalog doesn't reference fail validation.
  - New clips: download the original to `~/orvix-archive/media-originals/`, add an entry to `media/clips.json` (source, SHA-256, trim, poster time, alt, credit), then run `pnpm media:build <key>`.
  - Alt text is fair-housing scanned like the rest of the listing copy.

## New vertical process (`/white-label`)

1. `pnpm white-label new <key> --from real-estate` copies the folder and renames the keys, including the package name.
2. Edit brand, copy, terminology, services, rules, catalog, qualification, agent, prompt, and seed data.
3. `pnpm white-label:validate <key>`: the checks above, plus the seed fixtures (`pnpm fixtures:validate <key>` runs only the fixture checks).
   - To theme it in the app, add its import to `THEMED_BRANDS` in `apps/platform/plugins/theme-data.ts` (scope key = the vertical key). No component changes: the scope's tokens are generated at build time.
4. `pnpm seed --vertical <key> --reset --embed`.
5. `pnpm evals --mode=live --cases=<key>`. Record replays.
6. `/visual-preview`, then owner review.

## Client deployments (paid, outside the $0 demo)

- **First, `site: "business"`** in the vertical's `index.ts`, and take `sampleContact` out (above). Until 4.6 the site still shows the "Demo" chips.
- **Data retention:** swap the LLM env vars to paid zero-data-retention keys. No code change. Without them the notice has to stay, so the site stays `"demo"`.
- **Single-tenant deploy:** set `DEFAULT_TENANT` and disable guest sandboxes.
- **Object storage:** enable the R2 adapter behind the `BlobStore` port.

**Deploy targets:**

| Target | Status |
|---|---|
| Cloudflare Workers (default) | primary, supported |
| Vercel **Pro** | possible via the Hono adapter (Hobby is non-commercial; ADR-0007) |
| Node/Docker | possible via the Hono Node adapter, with `pg` in place of Hyperdrive |

Each extra target needs its own ADR and its own verification before being offered to a client.
