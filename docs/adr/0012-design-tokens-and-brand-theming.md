# ADR-0012: Design tokens and brand theming: two brand layers, three seed colours, build-time OKLCH generation, WCAG 2.2 AA gate

- **Status:** Accepted (owner sign-off of the step 1.1 preview, 2026-12-08). **Revised 2026-12-08 for step 1.5** (owner: D1, U1, U3, U8): 12-step scales replace the 6-step ramp, ring tokens on every surface, the runtime model for scopes and modes; see "Revision 1.5". The production generator and its tests are built in 1.5a.
- **Date:** 2026-12-08
- **Plan step:** 1.1 (decided), 1.2 (schema), 1.5a (implementation), 1.5b (components)

## Context
- **Two brands share every screen.** Orvix Systems' agency brand wraps the landing page. Each client or vertical brand (for example the real-estate demo) themes the live widget and the admin app. A white-label fork must be able to swap either one without touching components.
- **Accessibility is a hard requirement:** WCAG 2.2 AA (4.5:1 for text, 3:1 for large text and for borders, focus rings and other non-text UI). A client's brand colour must never produce an unreadable build.
- **Runtime colour maths isn't dependable yet** (checked 2026-12-07):
  - Relative colour syntax (`oklch(from var(--x) …)`) has been Baseline only since 2024-09. Widely available is projected for 2027-03, and Firefox has gaps with `currentcolor` and `light-dark()` ([web-features](https://web-platform-dx.github.io/web-features-explorer/features/relative-color), [caniuse](https://caniuse.com/css-relative-colors)).
  - `contrast-color()` reached Baseline only in April 2026, and it picks black or white only ([web.dev Baseline digest, April 2026](https://web.dev/blog/baseline-digest-apr-2026)).
- **The WCAG 3 contrast method (APCA or an alternative) is still undecided** as of April 2026 ([Roselli](https://adrianroselli.com/2026/04/wcag3-contrast-as-of-april-2026.html)). So WCAG 2.2 stays the gate.
- **Evidence from the step 1.1 preview** (`/tmp/orvix-previews/step-1-1`, local only):
  - Glass text is only safe above a minimum tint: 0.86 in light mode and 0.80 in dark, against the worst-case backdrop.
  - The danger red `#be2323` measures 2.97:1 on dark cards, so dark mode needs its own danger text colour.
  - A single brand colour can't produce a readable light canvas, sidebar and button at once. v9's "primary, secondary and tint together" model can.

## Decision
1. **Two brand layers through scoped attributes.**
   - The agency brand applies at the page level.
   - A client or vertical brand is a nested `data-preset` scope on the widget or the admin root.
   - The mode (`data-mode`: light or dark; `System` follows `prefers-color-scheme`) lives on `<html>`.
   - Utilities must read the CSS variable where it's used (the shadcn `@theme inline` pattern), so nested scopes re-theme correctly. 1.5 proves this with a test.
2. **Three seed colours per brand:**
   - `primary`: buttons, active icons, focus ring.
   - `secondary`: sidebar, brand surfaces, selected tabs.
   - `tint`: the page's hue.

   An optional `primaryDark` seed can give dark mode a more vivid source. The brand also carries `roundness` (0–1), `heading` (`sans` | `serif`) and `logo`. This replaces the planned `primary` + `accent` in `VerticalConfig.brand.tokens` (PLAN 1.2).
3. **Build-time generation in OKLCH.**
   - Semantic tokens are generated per brand × mode: canvas, surfaces, text, borders, link and ring, primary with gloss stops, soft chips, sidebar, glass, ambient light and a 6-step ramp (the ramp was replaced by 12-step scales in revision 1.5).
   - The rules:
     - Fit lightness so the button label passes 4.6:1 even on the brightest gloss stop. Labels are white when that's possible, otherwise ink.
     - Gloss stops sit at L +0.045 (top) and −0.06 (base).
     - The light canvas comes from the tint at L 0.958.
     - The sidebar comes from the secondary seed at L ≤ 0.36.
     - The dark surfaces are fixed: `#0B0E14`, `#121620` and `#171C26`.
     - Glass tint is 0.86 in light mode and 0.80 in dark.
   - The output is plain CSS custom properties. It's static and costs no request-time CPU.
   - 1.5 ports the preview generator to pure TypeScript in `packages/core` (package boundaries are checked then) with fast-check property tests.
4. **WCAG 2.2 AA gate.**
   - Every generated text and control pair is checked: text 4.5:1; large text and non-text 3:1. Glass is checked against its worst-case backdrop.
   - Seeds that can't be fitted fail `white-label:validate`, with a message naming the pair.
   - APCA is advisory only.
5. **Hard-coded brand guard.** A Vitest test fails if a brand name or brand colour literal appears in components outside the brand config (U7).
6. **Defaults (owner, 2026-12-08).**
   - **Lagoon** is the Orvix Systems palette.
   - Navy, Cobalt, Brass & Pine, Harbour and Terracotta are client and vertical presets.
   - Defaults are deliberately restrained: ambient glow 0.35, glass blur 20 px, 5% glass sheen.

## Revision 1.5 (owner, 2026-12-08)
1. **D1: 12-step scales replace the 6-step ramp.** Per brand × mode, three OKLCH scales: `--primary-1…12`, `--secondary-1…12` and `--neutral-1…12` (neutral = the tint hue at low chroma), plus `--{scale}-contrast` (the label colour for steps 9–10).
   - Step roles: 1–2 backgrounds, 3–5 component fills (normal, hover, pressed), 6–8 borders, 9–10 solid fills (normal, hover), 11–12 text (secondary, primary).
   - Checks: steps 11 and 12 on steps 1 and 2 ≥ 4.5:1; step 8 on step 1 ≥ 3:1; the contrast label on steps 9 and 10 ≥ 4.5:1.
   - Light and dark scales differ (dark steps 1–2 sit near the dark canvas). The ramp was mode-independent, so it couldn't serve subtle backgrounds and borders in both modes.
   - **The semantic tokens don't change:** for the six presets they must equal the 1.1 output exactly (`packages/core/src/color/__fixtures__/golden-1.1.json`: 6 presets × 2 modes × 28 tokens, plus the 197 checks).
2. **U1: focus rings are checked on every surface.** The 1.1 checks covered the ring on the canvas only; measured before this revision, the ring on the light sidebar was 2.33:1 (Lagoon) and 1.74:1 (Brass & Pine), under the 3:1 minimum.
   - New token `--sidebar-ring`, fitted to at least 3:1 on `--sidebar`.
   - New checks: ring on card, raised surface and the worst-case glass backdrop in both modes; sidebar ring on the sidebar (and on the dark glass sidebar over the brightest bloom).
   - Rings are drawn with `outline` (2 px, 2 px offset), so they survive forced-colors mode; `forced-colors` fallbacks replace gradients and glass with system colours.
3. **Fitting stays exactly 1.1's for the presets; a repair pass handles other seeds.** The 1.1 rules run first. Only when a check fails does a repair step refit the token involved against the extra backgrounds (for example, the link also against the soft chip). Repairs therefore never change a preset's output. A brand that still fails is reported with the pair named.
4. **Where the code lives (U8 boundaries `ui → core, contracts`, `platform → agency`):**
   - `packages/core/src/color/`: colour maths, fitting, checks and `generateBrandTheme(seeds)` (pure). The **six named presets** live there too (`presets.ts`, data only): core's golden test, `packages/ui`'s browser tests, config's tests and the preview pages all need them, and `ui` may not depend on `config`.
   - `packages/ui`: `themeCss(scopes)` turns generated themes into CSS; the Tailwind mapping and the craft CSS.
   - `apps/platform/plugins/theme.ts`: `virtual:orvix-theme.css` runs the generator at build time over the agency brand and the configured verticals. **The build fails if a brand can't be fitted**, on top of the `white-label:validate` gate. No colour maths reaches the browser.
5. **Scopes and attributes.**
   - `data-preset` values are scope keys: `agency`, each vertical key (`real-estate`), and the six preset names only in preview builds.
   - A scope carries the brand's colour tokens **and** its roundness and heading tokens (design-system §3 said colour only; heading and roundness are brand fields too, and real estate uses sans headings). Every scope block defines the complete token set (a test checks it), so nothing leaks from an outer scope.
   - On `<html>`: `data-mode` (`light` | `dark`, resolved), `data-surfaces` (`glass` | `solid`), `data-motion` (`full` | `reduced`), `data-density` and `data-text`. The stored preference (`light` | `dark` | `system` and the rest) lives in `localStorage`.
   - Shared status tokens (success, danger, warning, Replay, live, `--danger-text` per mode) are emitted once, not per brand.
6. **Zero-flicker mode switching.**
   - An inline script under 1 KB in `<head>`, before the stylesheet, applies the stored preference (resolving `system` with `matchMedia`), sets `color-scheme` and `theme-color`, and follows system changes and other tabs. Without JavaScript the HTML default applies (Dark, design-system §13).
   - Its SHA-256 is recorded for the step 4.3 CSP (`script-src 'sha256-…'`, `docs/security.md`); a test fails if the script changes without the recorded hash.
   - **U3:** a mode change cross-fades through a same-document View Transition (420 ms; Baseline since October 2025, [web.dev](https://web.dev/blog/same-document-view-transitions-are-now-baseline-newly-available), checked 2026-12-08) instead of transitioning colours on every element. It's instant under reduced motion or without the API. Nothing animates on first load.

## Alternatives considered
| Option | Why not |
|---|---|
| Keep the 6-step mode-independent ramp (1.1) | One ramp can't give subtle backgrounds, borders and text steps that pass in both modes (replaced in revision 1.5, D1) |
| Presets in `packages/config` | `packages/ui` may depend only on `core` and `contracts` (U8), and its browser tests need the presets |
| Transitioning colours on every element for theme changes (1.1 preview) | Costly on large pages, and mid-transition frames can fail contrast; a View Transition cross-fades two finished frames |
| Runtime relative colour syntax (`oklch(from var(--brand) …)`) | Baseline only since 2024-09 with Firefox gaps; contrast can't be guaranteed or tested ahead of time |
| `contrast-color()` for button labels | Baseline only since 2026-04; picks black or white only; doesn't help with links, chips or sidebars |
| Hand-picked palettes per client, no gate | Every fork re-does the accessibility work by eye; one bad hex ships unreadable text |
| Two seeds (`primary` + `accent`, the original C2.6 plan) | Can't produce a readable branded sidebar and a tinted canvas together; the owner's references use three |
| W3C Design Tokens (DTCG 2025.10) JSON as the source of truth | Fine as an export format for designers later; the source stays in TypeScript config so Zod validates it |
| APCA as the gate | WCAG 3's contrast method is undecided; WCAG 2.2 AA is the enforceable standard |

## Consequences
- **Positive:**
  - Any client brand becomes a readable light and dark theme from three colours.
  - Switching brands is an attribute swap.
  - Contrast failures are caught in CI rather than in review.
  - Agency chrome and client brand never bleed into each other.
- **Negative:**
  - Brands are config files, not colours picked at runtime. A live in-app Appearance customizer is deferred (owner).
  - Some brand colours render slightly darker on buttons than the client's brand guide, so that labels pass 4.5:1.
  - The generator becomes a build step that must stay deterministic and fast.
- **To verify in 1.5a:**
  - The TypeScript generator matches the preview generator's output for the six presets (semantic tokens, exact hex, and the 197 check ratios).
  - Property tests pass: "for any seed triple, the generator either returns tokens where every pair meets its threshold, or reports the failing pairs; it never emits a failing pair".
  - The 12-step scales and the new ring checks pass for every preset and both modes.
  - The nested-scope browser test passes (a nested scope re-themes only its subtree).
  - The brand-literal guard test passes.
  - The head-script hash test passes.

## Verification
- **Step 1.5a (2026-12-09): PASS** (owner signed off the `127.0.0.1` gate).
  - **Golden:** `generateBrandTheme` reproduces all 28 semantic tokens of the 6 presets in both modes exactly; the 197 legacy checks are present and pass, within 0.10 of the 1.1 ratios (1.1 measured unrounded OKLCH, 1.5 measures the emitted hex).
  - **Totals:** 82 checks per brand (light 42, dark 40) + 5 status = **497 for the presets, 0 failures**. Tightest: Lagoon dark button label on the top stop 4.61; Harbour and Terracotta light primary 11 on 2 4.62 / 4.60; Brass & Pine dark primary 8 on 1 3.09 (min 3).
  - **U1:** light-sidebar ring 2.33 → 4.39:1 (Lagoon, `#44a49d`) and 1.74 → 3.38:1 (Brass & Pine, `#ba8918`); a browser test checks a 2 px outline at ≥ 3:1 on canvas, card, raised and sidebar for every preset and mode, and the forced-colors outline.
  - **Repairs:** with the chip refit and the dark-glass darkening (both only when a pair would fail), 27,220 seed triples (the 19³ cube of extreme colours, extreme dark primaries, 20,000 random) all fit; fast-check (300 runs) re-checks every pair from the emitted tokens with an independent WCAG implementation.
  - **Nested scopes:** a browser test proves a nested `data-preset` re-themes only its subtree (colour, radius and heading font) in both modes and falls back when removed; planting `@theme` without `inline` fails it.
  - **Gate:** the generator failure path, `white-label:validate` (exit 1 naming the pair) and the build (fails naming every brand's pair) were probed by temporarily tightening a threshold.
  - **Head script:** applies exactly what the runtime would for 1,000 random stored values; hash `sha256-ReAphmRCY7FGE1KoVRKQJN5rA5h//yLe9iEcdrYgct8=` recorded in `docs/security.md` and checked in the build.
  - **Brand-literal guard:** catches a planted name and seed colour in platform code.
- **Step 1.1 (2026-12-08): PASS.**
  - **Contrast:** the preview generator (`tools/build-tokens.mjs`, local only) ran **197 checks across 6 presets × 2 modes plus status colours, with 0 failures**. Tightest pairs:
    - Lagoon: light button label on the top gloss stop 4.66:1, dark 4.63:1.
    - Light glass secondary text over a black backdrop: 4.60–4.70:1.
    - Dark field borders: 3.48:1 (minimum 3).
  - **Behaviour:** a scripted headless-Chrome test confirmed that a nested `data-preset` re-themes only the widget (its `--primary` differs from the page's). All 8 interaction flows passed, with 0 runtime errors and 0 external requests.
  - **Owner sign-off:** recorded in `PROGRESS.md` (step 1.1).
  - **Full measured table:** `docs/design-system.md` → Contrast.
- **Step 1.2 (2026-12-08): schema in place.**
  - `BrandSchema` (`packages/config`) is shared by the agency and every vertical: opaque `#RRGGBB` seeds, optional `primaryDark`, `roundness` 0–1, `heading`, and a text wordmark that must spell the brand name.
  - `agency/` (Lagoon) and `verticals/real-estate/` (Brass & Pine, Cairnfield Realty) both validate.
  - Details in ADR-0013.
