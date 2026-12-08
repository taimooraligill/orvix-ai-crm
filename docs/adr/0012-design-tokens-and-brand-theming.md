# ADR-0012: Design tokens and brand theming: two brand layers, three seed colours, build-time OKLCH generation, WCAG 2.2 AA gate

- **Status:** Accepted (owner sign-off of the step 1.1 preview, 2026-12-08). The production generator and its tests are built in 1.5.
- **Date:** 2026-12-08
- **Plan step:** 1.1 (decided), 1.2 (schema), 1.5 (implementation)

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
   - Semantic tokens are generated per brand × mode: canvas, surfaces, text, borders, link and ring, primary with gloss stops, soft chips, sidebar, glass, ambient light and a 6-step ramp.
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

## Alternatives considered
| Option | Why not |
|---|---|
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
- **To verify in 1.5:**
  - The TypeScript generator matches the preview generator's output for the six presets.
  - Property tests pass: "for any seed triple, every pair meets its threshold".
  - The nested-scope Tailwind test passes.
  - The brand-literal guard test passes.

## Verification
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
