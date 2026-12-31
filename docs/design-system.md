# Design system & visual gate

> **Status:** direction locked in step 1.1 (owner sign-off, 2026-12-08). Decisions: ADR-0012.
> - **Source of truth:** the values below. They were measured from the step 1.1 preview, which was local only, served from `/tmp/orvix-previews/step-1-1` on `127.0.0.1` and is not in the repo.
> - **1.5a built the token generator** in `packages/core` (revision 1.5 of ADR-0012: 12-step scales, ring tokens) and the CSS pipeline; **1.5b built the primitives and craft layer** in `packages/ui` (ADR-0016, "1.5b additions"; owner sign-off 2026-12-09).

## 1. Principles

- **Executive-grade, not fancy.** Craft shows in light, depth and motion, but every effect is restrained:
  - one glowing primary action per view
  - no neon outlines and no glow on text
  - glass only on navigation and floating panels, never under long-form text

  The product must read as a serious, established firm to traditional business owners and to corporate executives.
- **Scannable.** Short headlines, three or four value props, generous whitespace, no walls of text. Zod max lengths in `VerticalConfig.copy` enforce the copy limits (section 12).
- **Trust signals over hype.**
  - Real numbers only: measured eval results, the race-test proof.
  - Sample data is labelled "Demo", and Replay output is always labelled "Replay".
  - No developer jargon on screen.
- **Dark and light are both first-class.** Dark is a deep charcoal canvas with coloured ambient light and smoked glass. Light is a tinted canvas, a rich branded sidebar and crisp white cards.
- **Mobile-first and accessible.**
  - WCAG 2.2 AA (section 6), with keyboard operation everywhere and a visible focus ring.
  - Reduced-motion and reduced-transparency fallbacks, and 44 px touch targets.
- **Worldwide-ready.** Use logical CSS properties only (RTL-safe) and `Intl` for dates, numbers and currency. Leave room for 30% longer translations, and never put text inside images.

## 2. Brand: Orvix Systems

| Decision | Choice | Notes |
|---|---|---|
| Direction | **B · Assurance** | Classic serif headlines with a modern sans UI: an established-firm voice. Direction A (Modern headings, sans only) remains a supported `heading: "sans"` option |
| Palette | **Lagoon** (owner) | Teal primary, espresso secondary, sea-glass tint (section 5) |
| Logo mark | **1 · Orbit gap**, with the **Tile** variant for favicon and app icon | Placeholder until the final asset. To swap it, replace the files referenced by `brand.logo` |
| Display font | Source Serif 4 (variable, **optical-size file**: owner, 1.5a gate, 2026-12-09) | Headlines of 28 px and up only. 122 KB Latin; first load with Inter 166.62 KiB, budget 170 KiB (ADR-0016) |
| UI font | Inter (variable, weight-only file, 48 KB Latin; step 1.5 U2) | Everything else; tabular figures for numbers |

### Logo

The ink is `currentColor`. The node uses the brand's link colour (`--link`: Lagoon `#04746E` in light mode, `#46C1B9` in dark), so the mark follows any brand and either mode.

**Asset files (1.2):** `agency/assets/mark.svg` and `tile.svg` hold the shapes below with `aria-hidden="true"` and no `role` or `aria-label`, so the brand name lives only in config. In the lockup, the text wordmark is the accessible name. Where the mark stands alone (the collapsed rail, the favicon link), the component labels it from `brand.name`.

```svg
<!-- Mark 1 · Orbit gap (24 × 24 grid) -->
<svg viewBox="0 0 24 24" role="img" aria-label="Orvix Systems">
  <path d="M20.21 9.8A8.5 8.5 0 1 1 14.2 3.79" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>
  <circle cx="18.01" cy="5.99" r="2.2" fill="var(--link)"/>
</svg>

<!-- Tile variant · favicon / app icon -->
<svg viewBox="0 0 24 24" role="img" aria-label="Orvix Systems">
  <rect x=".5" y=".5" width="23" height="23" rx="7" fill="var(--primary)"/>
  <rect x=".5" y=".5" width="23" height="11" rx="7" fill="rgba(255,255,255,.14)"/>
  <g transform="translate(4.2 4.2) scale(.65)">
    <path d="M20.21 9.8A8.5 8.5 0 1 1 14.2 3.79" fill="none" stroke="var(--primary-foreground)" stroke-width="3" stroke-linecap="round"/>
    <circle cx="18.01" cy="5.99" r="2.4" fill="var(--primary-foreground)"/>
  </g>
</svg>
```

- **Lockup:** the mark, a 10 px gap, then **Orvix** (Inter 680, −0.02em) and **Systems** (Inter 420, secondary text colour).
- **Minimum sizes:** mark 20 px; tile 16 px. **Clear space:** at least the node's diameter on every side.
- **The other two candidates are not used:** mark 2 survives only as the tile variant, and mark 3 (orbit ring) loses detail below 24 px.

## 3. Two brand layers

| Layer | Scope | What it styles | Example |
|---|---|---|---|
| Agency | `<html data-preset="agency">` (the agency brand, Lagoon) | Landing page, page chrome | Orvix Systems |
| Client / vertical | nested `data-preset="<vertical key>"` on the widget root or the admin app root | The live assistant, the admin workspace, emails | Cairnfield Realty (fictional demo) in Brass & Pine, `data-preset="real-estate"` |
| Mode | `<html data-mode="light \| dark">` | Everything; `System` follows `prefers-color-scheme` | — |

- Tokens are plain CSS custom properties. A nested scope overrides the brand's colour, roundness and heading tokens, and always defines the complete set, so a client brand never leaks into the agency chrome, or the other way round (ADR-0012, revision 1.5).
- The six named presets (Lagoon, Navy, Cobalt, Brass & Pine, Harbour, Terracotta) are scopes only in preview builds; production emits `agency` and the configured verticals.
- Tailwind utilities must read the variable where it's used (the shadcn `@theme inline` pattern) so nested scopes work. 1.5 proves this with a test.
- **Hard-coded brand guard (U7):** a test fails if a brand name or brand colour literal appears in components outside the brand config.
- **Overlays keep the scope (1.5b):** a nested brand is opened with `<BrandScope preset dir>`, which also owns a body-level portal host carrying the same `data-preset` and `dir`. Dialogs, sheets, popovers, menus, selects, tooltips and toasts opened inside render there, so they keep the client brand and direction (a browser test checks every overlay in both modes).

## 4. Colour model: three seeds per brand

Each brand defines **`primary`** (buttons, active icons, focus ring), **`secondary`** (sidebar, brand surfaces, selected tabs) and **`tint`** (the page's hue). An optional **`primaryDark`** seed makes dark mode more vivid. The generator (ADR-0012) fits everything else in OKLCH.

| Token | Light-mode rule | Dark-mode rule |
|---|---|---|
| `--primary`, `--primary-hi`, `--primary-lo`, `--primary-hover` | Seed lightness fitted so the label passes 4.6:1 on the brightest gloss stop. Stops at L +0.045 / −0.06; hover −0.05 (white label) or +0.03 (ink label) | Same rule from `primaryDark`; ink labels for bright seeds (brass, orange) |
| `--primary-foreground` | `#FFFFFF` where it passes, else ink `#141821` | Same |
| `--canvas` · `--surface` · `--surface-2` | Tint hue at L 0.958 · `#FFFFFF` · L 0.982 | `#0B0E14` · `#121620` · `#171C26` (fixed) |
| `--foreground` · `--muted-foreground` | Secondary hue L 0.21 · tint hue fitted to 4.6:1 on canvas, card and glass | `#F0F2F4` · `#A7ABB3` |
| `--border` · `--input` | L 0.905 · fitted to 3.1:1 on white | `rgba(255,255,255,.08)` · `#686D76` |
| `--link` · `--ring` | Primary where it passes 4.6:1; else primary hue fitted darker | Primary hue fitted lighter to 4.6:1 |
| `--sidebar-ring` (1.5, U1) | Primary hue fitted to ≥ 3:1 on `--sidebar` | `--ring` (checked on the glass sidebar over the brightest bloom) |
| `--soft` · `--soft-foreground` | Primary hue L 0.94 · link | Primary at 16% alpha · link |
| `--sidebar` · `--sidebar-foreground` · `--sidebar-muted` · `--sidebar-active` | Secondary at L ≤ 0.36 · near-white · fitted 4.6:1 · canvas colour (inverted pill) | Smoked glass `rgba(18,22,32,.80)` · `#F0F2F4` · `#A7ABB3` · `rgba(255,255,255,.09)` |
| `--glass` · `--glass-edge` · `--glass-border` | `rgba(255,255,255,.86)` · `.95` white · 8% ink | `rgba(18,22,32,.80)` · 13% white · 7% white |
| `--bloom-a` · `--bloom-b` · `--glow-color` | Primary L 0.78 at 0.38 · secondary L 0.84 at 0.32 · primary at 0.45 | Primary L 0.62 at 0.24 · secondary L 0.55 at 0.18 · primary at 0.55 |
| `--primary-1…12` · `--secondary-1…12` · `--neutral-1…12` · `--{scale}-contrast` (1.5, D1; replace the 6-step ramp) | Steps 1–2 backgrounds, 3–5 component fills, 6–8 borders, 9–10 solids, 11–12 text; neutral uses the tint hue | Same roles, dark lightness (steps 1–2 near the dark canvas) |

**Status colours** are shared by every brand: success `#137738`, danger `#BE2323`, warning `#8D5406`, Replay `#953490` (always labelled "Replay"), live dot `#22B35E`. Text and outline danger is `#BE2323` in light mode and **`#FF8A80` in dark** (`--danger-text`; the plain red measures 2.97:1 on dark cards).

## 5. Palettes

### Lagoon: the Orvix Systems default

Seeds: primary `#0F7F79`, primaryDark `#14A19A`, secondary `#3A2E29`, tint `#E2EBEA`.

| Token | Light | Dark |
|---|---|---|
| canvas / surface / surface-2 | `#EAF3F2` / `#FFFFFF` / `#F3FBFA` | `#0B0E14` / `#121620` / `#171C26` |
| foreground / muted | `#201511` / `#585F5F` | `#F0F2F4` / `#A7ABB3` |
| border / input | `#D9E2E1` / `#818A89` | `rgba(255,255,255,.08)` / `#686D76` |
| primary (hi · lo · hover) | `#04746E` (`#20817B` · `#03615C` · `#01645F`), white label | `#08746F` (`#22827C` · `#05615D` · `#036863`), white label |
| link / ring | `#04746E` | `#46C1B9` |
| soft chip | `#D2F3F0` with `#04746E` | primary 16% with `#46C1B9` |
| sidebar / text / muted / active | `#3A2E29` / `#EFF7F6` / `#B6A7A1` / `#EAF3F2` | glass / `#F0F2F4` / `#A7ABB3` / 9% white |
| scales | 12-step primary, secondary and neutral, generated per mode in 1.5a (the 1.1 ramp is retired) | generated |

### Client and vertical presets

| Preset | Seeds (primary · primaryDark · secondary · tint) | Light primary (label) | Light sidebar | Light link | Dark primary (label) | Dark link |
|---|---|---|---|---|---|---|
| Navy | `#1C3A66` · `#1579E6` · `#0D2140` · `#E8EDF4` | `#1C3A66` (white) | `#0D2140` | `#1C3A66` | `#0066C9` (white) | `#76ADF5` |
| Cobalt | `#295FD4` · `#3577EE` · `#101F45` · `#EAEEF8` | `#295FD4` (white) | `#101F45` | `#295FD4` | `#1F61D6` (white) | `#7FABF6` |
| Brass & Pine | `#E0A82E` · `#E0A82E` · `#2F4A3E` · `#E3E7E2` | `#E0A82E` (ink) | `#294438` | `#805C03` | `#E0A82E` (ink) | `#D1A348` |
| Harbour | `#E08A3C` · `#E08A3C` · `#2F4A66` · `#E1E5EA` | `#E08A3C` (ink) | `#243F5A` | `#935000` | `#E08A3C` (ink) | `#E29758` |
| Terracotta | `#B84F2C` · `#D4663F` · `#1F4447` · `#EFE7E0` | `#B04724` (white) | `#1F4447` | `#B04724` | `#B0451C` (white) | `#EB8F70` |

The real-estate demo vertical ships in **Brass & Pine**, so the white-label layer is visibly different from the agency brand.

## 6. Contrast (WCAG 2.2 AA; measured 2026-12-08)

**197 checks across 6 palettes × 2 modes plus status colours, 0 failures** (1.1). **Step 1.5a (2026-12-09): 497 checks, 0 failures**: 82 per brand (light 42, dark 40: the 1.1 pairs, the ring on card, raised, glass and sidebar, and the 12-step scales) plus 5 status. The 1.1 ratios below are reproduced within 0.10 (1.5a measures the emitted hex). New tightest pairs: Brass & Pine dark primary 8 on 1 3.09 (min 3); Harbour / Terracotta light primary 11 on 2 4.62 / 4.60; light-sidebar rings Lagoon 4.39, Brass & Pine 3.38 (were 2.33 / 1.74).
- Glass is checked against its worst-case backdrop: pure black under light glass; the brightest ambient bloom and the brightest button under dark glass.
- APCA is advisory only (WCAG 3's contrast method is undecided).

| Lagoon pair | Light | Dark | Minimum |
|---|---|---|---|
| Text on canvas / card | 15.80 / 17.79 | 17.21 / — | 4.5 |
| Secondary text on canvas / card | 5.78 / 6.50 | — / 7.85 (raised 7.41) | 4.5 |
| Button label on top / middle / base stop | 4.66 / 5.63 / 7.33 | 4.63 / 5.60 / 7.28 | 4.5 |
| Button label on hover | 7.01 | 6.66 | 4.5 |
| Link on canvas / card | 5.00 / 5.63 | 8.78 / 8.22 | 4.5 |
| Chip text on chip | 4.79 | 7.20 | 4.5 |
| Focus ring on canvas | 5.00 | 8.78 | 3 |
| Field border on card | 3.55 | 3.48 | 3 |
| Sidebar text / secondary on sidebar | 12.05 / 5.65 | (glass) | 4.5 |
| Text / secondary on glass, worst backdrop | 12.85 / 4.70 | 15.51 / 7.56 (over a button 6.34) | 4.5 |

| Every palette · mode | Tightest pair |
|---|---|
| Lagoon light / dark | Button label on top stop 4.66 / 4.63 |
| Navy light / dark | Glass secondary (worst) 4.62 / button label 4.64 |
| Cobalt light / dark | Glass secondary (worst) 4.63 / button label 4.64 |
| Brass & Pine light / dark | Glass secondary (worst) 4.61 / glass secondary over a button 5.18 |
| Harbour light / dark | Glass secondary (worst) 4.62 / field border 3.48 (min 3) |
| Terracotta light / dark | Button label on top stop 4.60 / 4.65 |
| Status | White on success 5.64; danger 6.08; warning 6.17; Replay 6.62; dark danger text 7.92 |

## 7. Typography

| Role | Size | Family · weight · tracking |
|---|---|---|
| Hero headline | `clamp(2.9rem, 5.2vw, 4.7rem)` (Modern: `clamp(2.6rem, 4.3vw, 3.9rem)`) | Display · 560 (Modern 680) · −0.014em (Modern −0.035em) · line-height 1.04 |
| Section headline | `clamp(2rem, 3.4vw, 2.9rem)` | Display |
| Page title (app) | 2rem | Display |
| Lede | 1.15rem / 1.55 | Inter 400, secondary colour |
| Body | 1rem / 1.5 | Inter 400 |
| UI label | 0.875rem | Inter 520–650 |
| Small · caption | 0.8125rem · 0.75rem | Inter |
| Eyebrow | 0.6875rem, uppercase | Inter 650 · +0.14em |
| KPI figure | 1.75rem | Inter 680 · −0.03em · tabular figures |

- **Fonts are self-hosted** (ADR-0016). Fontsource variable Inter 5.3.1 and Source Serif 4 5.3.2 (OFL), our own `@font-face` rules for Latin + Latin Extended only, Latin files preloaded, `font-display: swap`. Inter uses the weight-only file; Source Serif 4 uses the optical-size file (owner, 1.5a gate). Preloaded first-load fonts: 166.62 KiB, budgeted at 170 KiB in `check:bundle`. Metric-matched fallbacks (Arial / Liberation Sans for Inter: 107.12% / 90.44% / 22.52% / 0%; Times New Roman / Liberation Serif for Source Serif 4: 110.77% / 93.53% / 30.24% / 0%) are re-derived from the font files by a test (CLS 0 on the 1.5a gate page). The OFL licences ship with the fonts.
- Fallback stack: `ui-sans-serif, system-ui, "Segoe UI", Roboto, "Noto Sans", "Noto Sans Arabic"`. Code uses the system monospace stack (no download).
- **Text size** is a setting: S / M / L = 15 / 16 / 17 px root. Every page is checked at S, M and L and at Chrome's "Large" (20 px root), at 390, 768 and 1440 px: nothing is cut and nothing overlaps (1.14a). The week view's hours and lanes grow with the text (`useTextScale`), and never get smaller than at M.
- Headings use `text-wrap: balance`; paragraphs use `text-wrap: pretty`.

## 8. Space, shape, density

- **Spacing** uses a 4 px base: 4, 8, 12, 16, 20, 24, 32, 40, 48, 64, 72, 88.
- **Density** `--space`: 1 (comfortable) or 0.78 (compact). It scales card padding, board gaps and button height.
- **Roundness** `--round`: 0–1, default 0.55.

  | Token | Formula | Default |
  |---|---|---|
  | Surfaces (`--r-surface`) | 10 px + 18 × round | ≈ 20 px |
  | Floating panels (`--r-panel`) | 14 px + 18 × round | ≈ 24 px |
  | Controls and fields (`--r-control`) | 8 px + 10 × round | ≈ 14 px |

  Buttons, chips, segmented controls and badges are full capsules (999 px).

## 9. Surfaces and light (restrained defaults)

| Surface | Recipe |
|---|---|
| Card | `--surface` + 1 px `--border`. Light: inset white top highlight, plus `0 1px 2px` and `0 14px 34px −20px` ink shadows. Dark: 3.5% white top sheen fading out by 46%, 5.5% inset top highlight, deep soft shadow |
| Floating panel | `--r-panel` radius, `--shadow-float` |
| Glass (navigation, drawers, popovers, toasts) | `--glass` with a 5% white top sheen fading out by 34%; `backdrop-filter: blur(20px) saturate(1.5)`; 1 px `--glass-border`; inset 1 px `--glass-edge` top highlight. Solid fallback with `prefers-reduced-transparency` and the user's "Solid surfaces" setting (Safari lacks the media query) |
| Primary capsule | Vertical gradient `--primary-hi` → `--primary` (55%) → `--primary-lo`. A top-half sheen 26% → 0; a 1 px inset rim highlight at 34%; a slight inset base shade. The underglow `0 12px 28px −6px var(--glow-color)` is scaled by `--glow` |
| Smoked capsule (secondary) | Light: `#FFFFFF` → `#EEF1F5`; dark: `#262B37` → `#151922`. 1 px border at 9–11%, top edge highlight, soft drop shadow |
| Ambient light | Three large radial blooms (`--bloom-a`, `--bloom-b`) near the edges, drifting over 26–38 s. Opacity = `--glow`, **default 0.35** |

**Restraint rules:**
- one underglowing action per view (plus success states)
- glass never under body text
- at most three blurred layers visible at once
- no neon outlines, no text glow, no textures (wood, clay)
- skeuomorphic and neumorphic styles are out

## 10. Motion

| Token | Value | Use |
|---|---|---|
| `--d1` · `--d2` · `--d3` | 140 · 220 · 320 ms | Hover and press · colour and fades · larger fades |
| `--ease` · `--ease-out` | `cubic-bezier(.2,0,0,1)` · `cubic-bezier(.16,1,.3,1)` | Standard · entrances |
| `--spring` (snappy) | 465 ms, k 420, c 34, ζ 0.83, 0.7% overshoot | Indicators: sliding lens, Spotlight beam, switch knobs, toasts, match bud |
| `--spring-soft` (smooth) | 685 ms, k 200, c 28.3, ζ 1.0, no overshoot | Panels, drawers, morphs, cards moving between columns |

```css
--spring: linear(0, .063, .21, .365, .527, .665, .767, .851, .907, .949, .976, .992, 1.001, 1.006, 1.007, 1.007, 1.006, 1.005, 1.004, 1.003, 1.002, 1.001, 1.001, 1, 1);
--spring-soft: linear(0, .066, .198, .345, .482, .6, .696, .772, .833, .877, .91, .934, .952, .966, .975, .982, .987, .991, .994, .995, .997, .998, .998, .999, 1);
```

- **Motion is pure CSS** (`linear()` is Baseline since 2023-12) plus small Web Animations calls for FLIP card moves and particles. No motion library.
- **Only transform and opacity move**, except the shell's panel widths (three elements).
- **Theme changes** cross-fade for 420 ms through a same-document View Transition (1.5, U3); instant under reduced motion, without the API, or inside an iframe (1.5b: Chromium 159 crashed the renderer when an iframe started one alongside a CSS transition). Nothing animates on first load.
- **Enter and exit** use Base UI's `data-starting-style` / `data-ending-style` with CSS transitions (popups on `--spring`, dialogs and sheets on `--spring-soft`, exits on `--ease` at `--d1`–`--d3`).
- **Reduced motion:**
  - Applies under `prefers-reduced-motion` and the user's "Reduced" setting.
  - Transitions collapse to 1 ms, loops stop and particles are skipped.
  - Functional progress keeps its timing (`.keep-motion`: hold-to-confirm fill, upload progress).
- **Success particles:** 5–8 dots in the state colour, 0.76–1.06 s, decorative only.

## 11. Patterns and components

### Avatars: monograms by default (owner, 2026-12-08)
- Team members without a consented photo (`avatarUrl: null`) get a **monogram**: up to two initials from the name on a disc drawn from the brand tokens, so it re-themes with the brand. Demo agents always use monograms; no photos of real people stand in for fictional agents (ADR-0015).
- Sizes follow the slot picker, approval card and calendar (built in 1.8–1.11). The name stays visible next to the avatar, so the monogram is decorative (`aria-hidden`).

### Shell: floating rail, paired assistant drawer, settings sheet
- **Floating rail** (12 px inset, panel radius).
  - Size: 268 px wide, collapsing to a 72 px icon rail. Collapsed, a glass tooltip shows label and count.
  - Surface: solid `--sidebar` in light mode; smoked glass over the ambient light in dark.
  - Content, top to bottom:
    1. tenant header with a collapse button
    2. **Ask the assistant** capsule (orb, ⌘J)
    3. **Search** (⌘K)
    4. grouped sections (Main, Library, …) with count badges, and a collapsible sub-list with coloured dots
    5. Appearance
    6. profile footer
  - Active item: an inverted canvas-coloured pill in light mode; a 9% white glass pill with a 14% rim in dark.
- **Paired assistant drawer:** 384 px, glass. It slides out **beside the rail** (width and margin on `--spring`), so the board stays in view.
  - Content: header orb and status, messages with citation chips, the approval card, suggestion chips and a capsule composer.
  - Footer: "Bookings always wait for your approval."
- **Settings / Appearance sheet:** 344 px on the right.
- **Shell rules:**
  - Below a 1680 px viewport, only one auxiliary panel is open at a time.
  - Esc closes the focused panel.
  - Ctrl or ⌘ K opens the command menu; Ctrl or ⌘ J opens the assistant. Windows and Linux browsers may reserve Ctrl+J, so **Alt+J** also works there (owner, 1.6; not on macOS, where Option+J types a character). Hints show the platform's keys, and the button always works. No single-key shortcuts.
  - Panel state is deep-linkable (`?panel=ai|appearance|none`) and applied without animation on load. The parameter holds one panel: from 1680 px, with both open, it names the last one opened, and a reload restores that one (owner, 1.6 gate).
- **Breakpoints and mobile (owner, 1.6; ADR-0017):**
  - ≥ 1280 px: the rail is expanded; 768–1279 px: collapsed to 72 px by default (the user's choice is remembered).
  - < 768 px: a compact top bar (mark, page title, search, assistant) and a bottom **floating action dock** with four destinations plus **More**, which opens a `start`-side sheet with the rest of the rail; panels open as sheets.
  - The page scrolls as a whole (the rail is sticky), so scroll restoration stays reliable.
- **Page header:** breadcrumb (its links take `hit-area`: 24 px, 44 px on touch, drawn size unchanged; 1.10a gate), the page `<h1>` (focused after each navigation, with a polite announcement), a per-page actions slot, and the Demo chip or sandbox timer. "Skip to main content" is the first Tab stop; `<main>` carries `data-view` (glow budget).
- **Appearance sheet (owner, 1.6):** mode, surfaces, motion, density and text size. Brand, palette, heading, roundness and glow controls remain the deferred customizer (§13).
- **Route changes** fade the main region in (opacity, `--d2`), with no motion under reduced motion; no View Transition (§10).
- **Brand scopes:** the workspace (rail included) takes the session's vertical brand; the rail's footer link back to Orvix Systems sits in a nested `agency` scope.

### Landing page (1.7; owner sign-off 2026-12-09; ADR-0017 "Revision 1.7")
- **Flow:** a floating glass header (section links from 1024 px; below that a menu button opens an end-side sheet with the links, the theme switch and "Open the demo"); hero; Guarantees (the 3–4 value props, plus measured metric tiles once real results exist); How it works (3–4 numbered steps); Demo (each featured vertical in its own brand scope with its listings); Questions (native `<details>`, several may be open); a closing call to action; the footer.
- **Hero:** eyebrow, the serif headline (at most 18ch wide), the subhead, "Open the demo" (the page's **only glowing action**) and "How it works", then a 2–3-item trust row. Beside it (below it under 1024 px) sits the **assistant slot** (`#assistant-slot`): the featured vertical's widget frame in its own brand scope, labelled **Demo** and **Replay**, with the sliding glass switcher over 1–3 sample conversations. Every scenario shares one grid cell, so switching never moves the page; the hidden ones are `inert`. 1.8 mounts the live widget in the same slot.
- **Citations in replayed answers:** a numbered chip (inline-start margin only, so punctuation follows it with no gap) and a "Sources: 1 …" line under the answer.
- **Section links** move focus to the section heading and scroll it into view: smoothly, or instantly under reduced motion.
- **Prerendered, then hydrated:** anything that depends on the stored appearance is right before the page's JavaScript runs. The uncontrolled theme switch takes its look from `<html data-mode>`, and the sliding switcher's chosen segment draws the lens look until the lens is measured. Display strings are formatted at build time.
- **Images:** self-hosted clip stills only (`<picture>`, AVIF then WebP, intrinsic size set); eager in the hero, lazy below the fold; no `fetchpriority="high"`, since the hero `<h1>` is the LCP element.

### Chat widget (1.8; plan approved, 1.8a and 1.8b signed off 2026-12-09; ADR-0018)
- **One widget, two hosts.** The landing's hero slot (a frame with a fixed height per breakpoint; the log scrolls inside it) and the workspace's paired assistant drawer (384 px; a bottom sheet on phones, an end sheet on tablets). Both sit in the vertical's brand scope. Display parts live in `packages/ui/src/chat/`.
- **Frame, top to bottom:** a toolbar (hero: the brand tile, name, **Demo** and **Replay** badges, "New conversation"; drawer: "New conversation" sits in the panel or sheet header, and a slim row appears only for **Replay**), the AI disclosure (`agent.disclosure`) as the first line of every conversation, the message log, notices, the composer. The drawer keeps "Bookings always wait for your approval." as its footer.
- **Messages:** visitor bubbles on the inline end in the primary colour (an unsent one is outlined, dashed, at full contrast, with "Not sent"); assistant bubbles on the inline start on `--surface-2` with a hairline border (the 1.7 replay look). Parts render in stream order, except that a picker's approval card sits at the end of its message, after the text. Text is a safe Markdown subset (paragraphs, lists, bold, italic; no links, images or HTML).
- **Thinking and streaming:** three dots in an assistant bubble before the first token (a tool row such as "Searching listings…" while a tool runs); a 2 px caret at the end of streaming text. Stop replaces Send while streaming; a stopped answer keeps its text with a "Stopped" note. Under reduced motion the dots and caret are static.
- **Citations:** the 1.7 chip (inline-start margin only, flush with following punctuation), now a button that opens a popover with the source (document title and heading path, or the listing). The chip stays on the line of the word before it and the punctuation after it. Numbers follow first appearance in the message; a "Sources: 1 … · 2 …" line sits under the answer, naming a document's section. A marker cut off by streaming, Stop or a failure is hidden.
- **Property cards:** a scroll-snap row of compact cards (cover `<picture>` from `variants`, AVIF then WebP, intrinsic size; title, price, up to 3 facts, location; the photo credit under the facts). The next card peeks to signal more. **A missing photo** swaps in a brand-tinted placeholder of the same size showing the alt text, and keeps the credit.
- **Slot picker:** up to 6 server offers grouped by day (day headings and times formatted with `Intl` in the slot's zone and the brand's locale); the agent shown once with a monogram, name and role (per chip when offers span several agents). Choosing a time opens the approval card at once.
- **Approval card** (the canonical write; see "Stateful controls"): the service, the server's slot label, the agent, the listing (only from a server search result) and the visitor's details (editable after a pick, name and email side by side when the card is wide enough; read-only when the assistant asked to book). With no verified slot or listing, Approve is disabled and the card says why. Approve is a primary capsule **without glow**. States: pending → busy ("Booking…", the 1 rem ring) → booked (the 44 px medallion, reference, time, agent, Undo for 10 s) | declined ("No booking made.") | slot taken (three alternative times; choosing one returns to pending).
- **Notices:** a budget banner at the top of the log when Replay replaces live answers; above the composer: rate limited (with the wait), the human check (a reserved 300×65 box; failed → Try again), offline (the message marked "Not sent", Retry), the turn limit (New conversation), and inline in the log a failed answer with Retry. The composer is disabled with its reason while a notice blocks sending.
- **Composer:** a capsule with an auto-growing textarea (`field-sizing: content`, up to about 6 lines), Enter sends, Shift+Enter adds a line, input-method composition never sends, a counter from 540 of 600 characters, and Send or Stop as an icon button. Suggestion chips (smoked, small; the vertical's showcase scenario labels) appear while the conversation is empty.
- **Screen readers:** message text never sits in a live region; the streaming message is `aria-busy`; a polite status region announces each completed message once; `role="alert"` only for blocking errors; focus never moves when a message arrives.
- **States:** 19 plus 6 variants, each at `/__preview/chat/<state>` (`?host=hero|drawer`, `?variant=`, `?dir=rtl`): idle, thinking, streaming, stopped, citations, property-cards, slot-picker, approval, approval-busy, booked, declined, slot-taken, replay, replay-budget, rate-limited, turnstile, error, offline, turn-limit. Variants: thinking `tool`, citations `source-open`, approval `model` and `unverified`, booked `undone`, turnstile `failed`. Focus rings appear at once (no colour transition on `outline`).
- **The hero at work (1.8b):** above the frame, a row of fixed height holds the sample switcher, or "Back to samples" once the visitor has written (it starts over). On first load the frame holds the samples and an uncontrolled composer, so early typing survives hydration and the chat's arrival; Send stays disabled until the page is hydrated. The chat code loads on intent (a pointer over the widget, focus inside it, a click), never on first load. The toolbar keeps the places of Replay and "New conversation" (hidden until needed), and the Replay badge labels the answers (no label line is inserted above them), so nothing the conversation does moves the page.
- **The drawer at work (1.8b):** one conversation for the whole workspace, kept across pages, closing the panel and a sheet's remount (the draft too). ⌘/Ctrl+J or Alt+J toggles it. Only the phone sheet opens on the composer (the tablet sheet keeps the default focus); on iOS it lifts above the keyboard while a field has focus. The Replay row's place is kept from the visitor's first message. A confirmed booking also shows a toast with Undo (the workspace only).
- **Streaming and layout:** the caret is solid while text flows (a fresh element per delta) and its room stays after the stream ends, so lines never rewrap when it finishes. An approval card opened by the visitor's own pick scrolls itself into view; cards that arrive in a message never move the view.
- **Focus rings everywhere:** controls transition the colours they change by name (`transition-[color,background-color,border-color]`); `transition-colors`, `transition` and `transition-all` (which fade `outline-color`) are banned by a guard test (1.8b).

### Pipeline (1.9; plan approved, 1.9a signed off 2026-12-09, 1.9b 2026-12-10; ADR-0019)
- **Page:** the page header keeps the breadcrumb, `<h1>` "Pipeline", the description and the Demo chip; its actions slot holds the **Board | Table** switcher (`Segmented`). Under it a filter row: a search field ("Search clients"), Urgency and Source selects, Stage and Sort in the table only, and "Clear filters" once anything is set. Every choice lives in the URL. The page has no glowing action.
- **Board:** one column per stage in pipeline order, about 288 px wide with the density gap, on a horizontally scrolling region (focusable, named "Pipeline board"). A column is a quiet card: the stage label (the vertical's wording) and its count in a neutral capsule ("50+" while more pages exist), then its cards, then **Load more** when needed. An empty column says "No <clients> here" in muted text.
- **Scroll cue (owner, 1.6 gate):** when columns are hidden, the side they hide on fades over about 48 px (`mask-image`), on the start, the end or both; logical, so RTL mirrors it; nothing fades when every column fits. A focused card is kept clear of the fade (`scroll-padding-inline`).
- **Card:** a compact surface card (`--r-control` radius, 1 px border, the card shadow). Top to bottom: the client's name (or "Unnamed <client>") with the **Move** button (grip icon) at the inline end; the intent (up to two lines); a facts line (budget, per month for rentals; urgency as text with an icon, never colour alone; the score as "Score 82"); the next showing ("Showing Thu, Dec 10 · 2:00 PM", in the booking's zone) when one is booked; "Updated 2 h ago" in caption text. The whole card opens the client drawer; hover strengthens the border to the neutral scale's step 8 (≥ 3:1 on step 1, §6).
- **Moving a card:**
  - **Move menu:** the stages as a radio group, the current one checked, then "Open details" on every card and table row (owner, 1.9a gate); the drawer's own Move menu, already in the details, shows the stages only. The keyboard, screen-reader and single-tap path; also in table rows and in the drawer.
  - **Dragging (mouse; touch on tablets):** the card lifts into an overlay (scale 1.02, `--shadow-float`, on `--spring`); its place keeps a dashed outline; the column under the pointer tints with `--soft` and takes a dashed ring, and a "Move to <stage>" capsule rides under the lifted card, so the target isn't shown by colour alone and the hint stays next to the pointer on tall columns (owner, 1.9a gate). Dropping settles the card into its column on `--spring-soft`; Esc returns it. Phones don't drag.
  - **After a move:** the card sits at the top of its new column (most recent first), and a toast confirms "Moved <name> to <stage>" with **Undo** for 10 s (paused while hovered or focused). A failed move returns the card and the toast offers **Retry**.
  - **Reduced motion:** no lift, settle or glide; the moved card shows a static tint for 1.6 s.
- **Table:** a real `<table>` in a card, with a caption naming the filters. Columns: client (name and email), stage (capsule and Move menu), next showing, intent, budget, urgency, score, updated (next showing moved forward in 1.14a, so it's in view without scrolling). Sortable headers are buttons with `aria-sort` (Updated, Score, Name, Next showing; each one direction). Every row has the same two-line client cell (the name, then the email, or "No email given" / "No name given") and one truncated intent line with the full text on hover and in the drawer (owner, 1.9a gate); the name opens the drawer. While the list loads, a placeholder block stands in for the table, so the table appears whole and nothing shifts. Below 768 px the table becomes a stacked list of cards. **Wider than its card,** either table scrolls sideways and fades the edge that hides more, like the board (`.edge-fade`, `useOverflowEdges`; 1.14a); the frame and the focus ring stay whole.
- **Client drawer:** a modal sheet from the inline end, about 480 px wide (a bottom sheet at 90 dvh on phones), glass edge and solid body (long text never sits on glass). Sections: header (name, stage capsule with the Move menu, Demo chip, source and dates); summary (intent, urgency, score meter, budget); contact; qualification (a two-column description list, "Not stated" in muted text); showings (time, agent monogram, property, reference, status); conversation (the chat's read-only bubbles with citation chips, the source popover and the Sources line; the **Replay** label on replayed conversations; short tool rows such as "Booked a showing"). The drawer and the assistant or Appearance panel are never open together (owner, 1.9).
- **Phones (< 768 px):** Spotlight tabs with each stage's label and count over one stage's panel (arrow keys switch tabs); a horizontal swipe steps to the neighbouring stage in reading order and the panel slides in from that side (none under reduced motion), while vertical scrolling stays native (owner, 1.9a gate). Cards keep 44 px targets; no dragging.
- **States:** 19 in 1.9a at `/__preview/pipeline/<state>`: board (also the scroll start), scroll middle, scroll end, dragging, move menu, moved, move failed, filtered, no results, empty, loading (skeleton columns of the final size), error (with Try again), table, table by score, drawer, drawer with a source open, drawer without a conversation, drawer loading, drawer not found. 1.9b adds live updates.
- **Live (1.9b; signed off 2026-12-10):**
  - **Moves:** a card changed elsewhere (or by the Ctrl+J assistant's booking) glides to its new place (FLIP, `--spring-soft`) on the top layer, and its tint fades over 1.6 s. While a live change lands, every card whose place changes glides too, so neighbours slide instead of jumping (no layout shift). A new client waits 220 ms for its neighbours to make room, then rises into the first column. Places are measured at sub-pixel precision. Under reduced motion nothing moves; the tint holds still.
  - **The tint** (live and "just moved"): `--soft` on its own layer over the card's surface, under its content, with the ring border; it fades by opacity. It reads in both modes (dark `--soft` is the brand colour at 16 %); text on it keeps AA (≥ 5.3:1 light, ≥ 5.9:1 dark; checked in all 6 presets). Table rows use `--soft`.
  - **Header:** the "Live" capsule with the pulsing dot sits after the Demo chip, on the Pipeline page only; "Reconnecting…" (a muted dot) while the socket is down. Its place is kept until the first connect; changes after that are announced once.
  - **Toasts** only for new clients ("New client: …", with the intent) and bookings made elsewhere ("Showing booked for …", with the time), each with the Demo chip and View, for 10 s. Stage changes made elsewhere and this tab's own changes don't toast.
  - **Rail:** Pipeline counts the first stage's clients ("50+" at the page limit); the collapsed tooltip repeats it; the dock has no count.
  - **States:** 7 more at `/__preview/pipeline/<state>` (26 in all): live, reconnecting, arrival, booked-elsewhere, moved-elsewhere, client-search, client-search-pending.

### Catalog (1.10a; plan approved 2026-12-22; ADR-0020)
- **Page:** the header keeps the breadcrumb, `<h1>` (the vertical's term, "Properties"), the description and the Demo chip; its actions hold the **Grid | Table** switcher (`Segmented`) and "New property". Under it the filter row: "Search properties", Type, the interval switch labelled "Show" (**Any | For sale | For rent**, the vertical's `catalog.priceIntervals` labels), price Min / Max, the range filters, Sort and "Clear filters". Under them a status row that is always there: removable chips, the count ("12 properties", a `role="status"` line) and, on wide screens, a range's error (min above max), so an error never moves the page; in the phone sheet the error sits under its fields. Text and number fields apply 300 ms after typing stops. Every choice lives in the URL. No glowing action on the page.
- **Price needs an interval:** price Min / Max, the price sorts and the table's price sort appear only once For sale or For rent is chosen, with a quiet hint until then; going back to Any drops them.
- **Range filters from the field spec:** a whole-number span of 10 or less is a minimum select ("Any", then up to five thresholds from just above the field's minimum, "1+ … 5+" for bedrooms, "2+ … 6+" for bathrooms, a home matching when its value is at least the threshold); wider ranges are Min and Max text fields (`inputmode` numeric or decimal, never `type="number"`), with the unit as a suffix and the price in whole units.
- **Phones (< 768 px):** "Filters (n)" opens a bottom sheet with the same controls and a "Show N properties" button.
- **Card:** the cover (`<picture>`, 3:2; the brand-tinted "No photo yet" fallback for a missing or withdrawn photo), title, price with its interval ("$2,800/mo"), the vertical's card fields (the same facts and words as the chat's cards: "1 bedroom", "2.5 bathrooms", "1,850 sq ft"; a count's noun comes from config; a number with neither a unit nor a noun reads label first, grouped only from five digits: "Year built 1962"), the location label; badges: a dashed **From demo** for inherited rows, "Hidden from visitors" for inactive ones, the photo count and a clip icon. The whole card opens the editor; hover strengthens the border as on pipeline cards.
- **Table:** a captioned `<table>` in a card: the property (a 3:2 thumbnail or its fallback, the title, the location), type, price, the card fields, status, origin (no "Listed" column: cards carry no dates, so "Newest" lives in Sort; owner, 1.10a gate). The price header is a sort button (low ↔ high) once an interval is chosen. Rendered whole once its data is in; a stacked list of cards below 768 px.
- **Page note:** one line under the filters: "From demo marks shared sample properties. Editing one saves your own copy; deleting one hides it for you only."
- **Editor:** a modal sheet from the inline end (about 560 px; a 90 dvh bottom sheet on phones), glass edge and solid body. Top to bottom: the header (title, badges), the photo area (read-only gallery with credits; for a new property the fallback and "Photos and an address can't be added in this demo."), the form (title, subtitle, type, price with the interval radio, summary and description with counters, highlights, the vertical's attributes by field type, "Shown to visitors"), a sticky footer with **Save** (never disabled) and Cancel, and a separate "Delete property" section at the end with hold-to-confirm. An inherited row shows "This property comes from the shared demo. Saving creates your own copy; other visitors keep seeing the original." and its button reads "Save as my copy". Errors: a summary linking to each field, and each field's own message. On phones the focused field stays above the keyboard. On touch every radio and checkbox row is at least 44 px tall (the whole label is the target).
- **Unsaved changes:** any way out of an editor with changes (close, Esc, backdrop, Back, the rail or dock, the command menu, Ctrl+J / Alt+J, a toast's View, a reload) shows an in-sheet bar, "You have unsaved changes.", with **Keep editing** (focused; Esc) and **Discard changes**; no alert dialog. **One place for messages (1.14a):** a line above the footer's buttons (`shell/editor-footer.tsx`, shared by all four editors) says when a save failed, or that "This property changed since you opened it. Reloading drops your edits.", with Reload beside it. When both are true one line says both, as an alert, still with Reload: "Your changes weren't saved, and this property changed since you opened it. Reloading drops your edits." The last write wins, so a failure must never hide the change; Reload clears both. The hours editor has room for one line only and says "Not saved, and these hours changed since you opened them." The line is one or two lines tall (44 px on a phone, with the button; 55 px and three lines when it says both), the buttons stay where they are, and the field someone types in stays in view above it, at 390 × 540 too (the room over an open keyboard).
- **Delete:** see hold-to-confirm; the editor closes, the row leaves at once, and a toast "Deleted <title>" offers Undo for 10 s; focus moves to the next card (Undo returns it to the restored one). A failed delete brings the row back with "Couldn't delete <title>" and Retry; a delete the server answers "not found" counts as done. Cards glide to their new places when listings leave or come back (FLIP on `--spring-soft`; none under reduced motion). The table's rows glide only for a delete, its Undo and a failed delete that comes back (1.11c, ADR-0021 C8): a filter, a search or a sort shows its results at once. Each row carries its own line. Toasts quote a listing's title, cut at about 40 characters on a word.

### Knowledge (1.10b; plan approved 2026-12-22, additions 2026-12-25; ADR-0020 D10–D12, A1–A14)
- **Page:** the header with "New document"; the upload capsule with the counter "1 of 3 documents added" and, under it, a line that always keeps its height: the hint "Markdown or text, 20 KB or less." (GOV.UK's hint), replaced by an error or the limit sentence (1.10b gate); the page note "From demo marks shared sample documents. Editing one saves your own copy; deleting one hides it for you only." (when demo documents are listed); the list in a card, one row per document: the title (the whole row opens the editor), the source ("Demo document", "Edited demo document" for a demo document saved as the guest's copy, "Your document"), the status ("Ready", "Indexing…" with "—" for chunks, "Couldn't index"), chunk count, size (the counter's KB), last update and the From demo badge. No search or filters. A new document's row rises in at the top while the rows below glide (FLIP on `--spring-soft`; none under reduced motion).
- **At the limit (3 of 3):** "You've added 3 documents, the most for this demo. Delete one of yours to add another." under the counter; "New document" and "Choose a file" stay focusable but `aria-disabled`, described by that sentence, and pressing either announces it. `?doc=new` at the limit shows the sentence and Close instead of the form.
- **Document editor:** a wide modal sheet (about 720 px; full height on phones) with Spotlight tabs **Chunks | Edit**; an existing document opens on Chunks, a new one on Edit. Chunks: "5 chunks · ≈ 310 tokens (estimate)", then each chunk as a quiet card: "Chunk 2 of 5", the heading path as a breadcrumb ("How showings work › Booking a showing"), the exact text the assistant reads (pre-wrapped in the system monospace, not rendered) and its estimated tokens; the note "The assistant searches these chunks. Each keeps the headings above it, so answers can point to the section. Token counts are estimates." While the Edit tab has unsaved changes: "These are the saved chunks. Save to see your changes here." While indexing: "Indexing… The chunks appear here when they're ready." (no count, no old chunks). A failed document says "Couldn't index this document. Edit and save it to try again, or delete it."
- **Edit tab:** the title, the Markdown body (system monospace; no length attribute on either field), the hint "Start a section with ## Heading", and the counter "8.2 KB of 20 KB": the UTF-8 size of exactly what Save sends (the title line included), KB of 1,024 bytes with one decimal, rounded down at or under the limit and up over it, so "20 KB" never stands for more than 20,480 bytes; over the limit it reads "20.1 KB of 20 KB · over the limit" in danger text. It is announced when typing pauses; typing past the limit is allowed, and Save says "The document must be 20 KB or less". A hidden-character error ("The document contains 3 hidden characters (the first is on line 12)") has a **Remove hidden characters** button beside it: it removes only the banned characters, says "Removed 3 hidden characters" and puts focus in the field. The delete section ends the tab. A demo document over 20 KB says "This document is larger than 20 KB, so it can't be saved in this demo."
- **Saving:** "Saved · 5 chunks", "Saved your copy · 5 chunks" (a demo document), "Added <title> · 5 chunks" (a new one); while indexing the toast says "Saved" with "Indexing… the chunks appear when they're ready.", and when indexing finishes the editor says "Indexing finished: 5 chunks" (polite, no toast). With no changes nothing is sent ("No changes to save").

### Calendar (1.11; plan approved 2026-12-26; ADR-0021)
- **Page:** the header keeps the breadcrumb, `<h1>` "Calendar", the description and the Demo chip; its actions hold only the **Week | Agenda** switcher (`Segmented`, from 768 px), so the title sits as on the other admin pages. Under it, 20 px down as on Properties and Knowledge (the screen owns that gap), the week bar: **Previous week**, **Today**, **Next week** (icons mirrored in RTL), the range as a heading ("Dec 20 – 26, 2026", announced politely when it changes) and, at the bar's end, the agent Select labelled inline ("All agents", then each agent with their monogram; on its own line below 768 px, so a longer range never moves it); then the zone line "Times in Eastern Time (ET), the office's time zone.", with three quiet buttons at its end (1.11b): **Edit hours** (the chosen agent's; under "All agents" it lists the agents first), **Add time off** and **Add extra hours**. They wrap under the sentence on narrow screens. With one agent chosen, their monogram, their name and a summary of their hours from the locale's first day follow (Priya Raman: "Sun–Mon closed · Tue–Fri 10:00 AM – 1:00 PM, 2:00 – 6:00 PM · Sat 10:00 AM – 2:00 PM"), with a dashed **From demo** chip while they're inherited. Every choice lives in the URL. No glowing action on the page.
- **Time:** office time everywhere (positions, "Today", the current-time line, every label). The locale's first day of the week (en-US: Sunday) and its 12- or 24-hour clock come from the brand, computed at build time.
- **Week grid:**
  - 7 day columns after a time gutter at the inline start (56 px, narrowing to 42 px as the grid goes from 700 to 600 px). Each header shows the weekday and date, a "Today" capsule, and "Clocks go forward 1 hour" / "Clocks go back 1 hour" on a clock-change day, then one button for the day's time off and extra hours (1.11b).
  - **The headers' height** (1.11b, ADR-0021 B3) is reserved for the worst case at the measured day width, the pointer and the vertical: the heading with Today, the longest holiday line or clock-change note, and the button. The week's content never changes it. A note gives up its side padding before a long word breaks at a hyphen; nothing is clipped.
  - **Hours:** from an hour before the earliest opening to an hour after the latest closing (real estate: 8 AM–7 PM), widened for any booking or exception outside them. There's no inner scroller, so the page scrolls as a whole.
  - **Scale:** 72 px per hour, or 132 px on coarse pointers, so a 20-minute showing has a 44 px target. A block is never shorter than 24 px (44 px on touch), and with a mouse it grows to 36 px, two lines of text, where the time below is free (1.11c). Blocks sit at the office wall clock.
  - **Drawn distinctly, each with a text label:** closed hours and the lunch break are a flat muted fill; **time off** is diagonal hatching with "Time off" and its note; **extra hours** are a dashed, brand-tinted band with "Extra hours"; a **holiday** mutes the whole column and its header reads "<name> · Closed". There are forced-colours fallbacks.
  - **A showing** is a compact block, a button that opens the booking sheet; hover strengthens its border. Its text (1.11c, ADR-0021 C1–C6):
    - **The start time, then the client, a line each; the property third where there's height for it** (from 30 minutes on touch, 45 with a mouse). Under "All agents" the agent's monogram sits at the end of the time's line (visible initials, never colour alone).
    - **What doesn't fit is left out whole, never cut,** and the same for the whole week (AM and PM keep the wider one's room): AM/PM first, then the video icon, then the initials (in lanes under 67 px, and at 768 px with the rail open). The time and the start of the client's name stay in every layout; a longer name ends in "…". The accessible name starts with the visible text and always has everything.
    - **With no room to grow it has one line.** Where the time and the client don't both fit on it, the time goes first, then the initials; the client stays, because the block's place already shows the time.
    - **At the same time:** showings sit side by side in lanes at least 48 px wide (a 44 px block with 2 px of gap each side). The rest go behind a dashed button, "+2", or "3 showings" when none fits beside another, with the clients' first names under it. Where "3 showings" doesn't fit, it's "3" with a small chevron, never a number alone. It opens a list of buttons, and it grows as a showing does.
    - **When a panel opens or a showing arrives,** the text is drawn anew at its place; nothing slides inside a block.
    - Times keep their order in right-to-left, in the hour labels, the blocks and the list (`<bdi>`).
    - Its lines are 16 and 15 px high and grow with larger text, together with the hours, the lanes and the narrowest block (1.14a). At S they stay as they are, so a touch target keeps its 44 px.
  - **Under "All agents",** closed shading covers only the times when no agent is open.
  - **The exception button** (1.11b; 24 px, 44 px on touch): the agent's monogram with "Time off" or "Extra hours" under "All agents", the kind alone with one agent, "2 changes" for several. One opens its sheet; several open a popover of 44 px buttons. Its name goes on with the agent, the time and the note. With one agent chosen the bands stay as they are, decorative, under the showings.
  - **The layout is held between inputs** (1.11b, ADR-0021 B9): the hour range and the agent's hours line change when the week, view or agent changes, when a sheet closes, and on Undo, Retry or Reload. A showing outside the range widens it at once.
  - **The current-time line** is a 2 px line with a dot in today's column, moved once a minute (transform only), decorative.
  - **While another week loads,** the previous week stays in place, dimmed, at the same height.
  - **Screen readers:** each day is a section with its heading and a short summary of its hours and exceptions, then its showings as buttons in time order. There's no drag; "Change time" in the sheet is the single-pointer path.
- **Agenda** (every width; the only view on phones, and the default on touch tablets): the 7 days with "Today" marked. A closed day or holiday is one compact line; an empty open day says "No showings". Then the day's exceptions, earliest first, each a 44 px row button from 1.11b ("Priya Raman · Time off 2:00 – 6:00 PM · Closing appointment", with the hatching or the dashed edge of its band; a wrapped line never starts or ends with a dot), then its showings as 44 px rows: time, client, property, agent monogram and name, and the service. The same week bar; no swipe.
- **Booking sheet** (`?booking=<id>`): a modal sheet from the inline end (about 480 px; a 90 dvh bottom sheet on phones), glass edge and solid body, the title focused when it opens.
  - **Contents:** the service and a status capsule, the reference, the server's time label with the office zone, and the viewer's own time on a second line when their zone differs ("Mon, Dec 28 · 8:00 PM your time (Pakistan Standard Time)"). Then the agent (monogram, name, role), the client with "View client", the property with "View property", how it was booked, and the dates.
  - **Actions:** **Change time**, and at the end a separate "Cancel showing" section with hold-to-confirm. Its in-place confirm reads "Cancel the showing for <client>?" with **Keep showing** and **Cancel showing**.
  - Past, started and cancelled showings are read only ("This showing has passed.", "Cancelled"). The sheet carries the toast attributes, so toasts never cover its footer (**Change time** and **Close**, or **Back to details** while the time is being changed).
- **Cancel:** the sheet closes, the showing leaves the grid and the agenda, and a toast "Cancelled the showing for <client>" offers Undo for 10 s; the request goes once the toast has gone. A failure brings the showing back with "Couldn't cancel the showing for <client>" and Retry. When the showing changed meanwhile: "This showing changed since you opened it" with "Open showing", and no Retry.
- **Change time:**
  - A 7-day strip (previous and next week). Days too soon, past the horizon or closed for the agent are unavailable, and say why.
  - Picking a day lists that day's times as the chat's slot chips. Picking a time shows "Move to <label>?" with Back and **Move showing** (the action last, as in every in-place confirm). Then a toast "Moved the showing for <client>", with the new time's label as its description (no Undo), and the block glides to its new place.
  - An answer takes the confirm step's place, so nothing moves when it lands: if that time was taken, "That time was just taken. These are the nearest free times." over the three nearest (or, with none, "That time was just taken. Pick another time." over the day's other times); if the times were out of date (too soon now, or an offer left open too long), the day's times reload under "The times shown were out of date. These are the times free now."; if the showing changed or is gone, "This showing changed since you opened it." or "This showing no longer exists." with Reload. Focus moves to that notice. Any other failure keeps the step, with "Couldn't move the showing. Try again in a moment." under its buttons (**Move showing** retries).
- **Live:** a showing booked elsewhere rises into place with the tint fading over 1.6 s, and its neighbours glide; one moved elsewhere glides; a cancelled one fades out. Only bookings made elsewhere toast ("Showing booked for …"); on this page its View opens the booking sheet. Under reduced motion only the tint shows.
- **Hours editor and exception sheet (1.11b):**
  - **Hours** (`?hours=<agentKey>`): each day has an "Open" switch, up to 4 time ranges and "Copy to other days…" (a popover with a checkbox per day, **Copy** and **Cancel**). For inherited hours, the notice "These hours come from the shared demo. Saving creates your own copy; other visitors keep seeing the original." and **Save as my copy**. The sheet stays open after a save. When the hours really changed elsewhere: "These hours changed since you opened them." with Reload.
  - **A new exception** (`?exception=new`): Time off / Extra hours, the agent, start and end (GOV.UK's three date fields in the locale's order; the time picker; All day), and an 80-character note. Time off over booked showings warns at the end of the form and beside Save: "2 showings are booked in this time. They stay booked; cancel or move them separately." The showings are text until the time off is saved, then links.
  - **A saved exception** (`?exception=<id>`) is read only: what, who, when and the note, the booked showings, and **Delete** by hold-to-confirm with Undo (not once it has ended). "To change it, delete it and add a new one."
  - Both sheets use the unsaved-changes bar and the toast attributes. Their footers reserve a line for messages, so a failed save or a notice moves nothing. (The listing and document editors have the same footer without the reserved line, because theirs is empty most of the time; 1.14a.)
  - **Time picker** (`TimePicker`): a text field with a list of times every `slotStepMin` minutes in the locale's clock. Typing narrows it by hour, minutes and AM or PM ("2", "2:30", "230p", "14"). A stored time off the step grid is listed as its own option.

### The notice about personal data (1.13; ADR-0023)
- **Only on a demo** (`site`, `docs/white-label.md`), wherever free text is stored or sent to an AI provider: both chats, the booking form, the property and document editors, uploads, and the note on time off. Not at searches, dates, hours or filters.
- **Look:** small text in the normal text colour, not the grey of the hints around it, because it's the only one people must read. Caption size and centred above a message box, `text-small` in forms. No icon, no box, no close button.
- **Place:** before the field. In a chat it stands directly above the message box, one line at 390 px; in a form, before the first text field.
- **Screen readers** hear it once per form, as the description of the first text field (in uploads, of "Choose a file").
- **Toasts** clear it, as they clear the message box.
- **The booking form on a demo** opens with the vertical's sample details. They can be changed, and autofill keeps working.

### Navigation
- **Sliding glass switcher** (segmented):
  - The lens measures the chosen item and springs to its position and width (`--spring`).
  - Roles are `radiogroup` / `radio` with roving tabindex and arrow keys.
  - Programmatic sync never fires the change callback; only user input does.
- **Spotlight tabs** (kept, owner): the active tab gets a **2 px top-edge light bar** in `--link` with a 12 px glow, and a **soft downward cone** below it.
  - Cone: `clip-path: polygon(22% 0, 78% 0, 100% 100%, 0 100%)`, `--link` at 30% fading to transparent, opacity 0.35 + 0.65 × `--glow`.
  - The beam springs between tabs. Roles: `tablist` / `tab`.
- **Floating action dock** (mobile): the chosen item's icon rises 20 px into a glossy primary circle and its label rises 8 px, both on `--spring`.

### Stateful controls (they confirm in place; no alert dialogs)
- **Approval card and progress ring** (the canonical write):
  - pending → busy: a 1 rem ring turns every 0.7 s and the label reads "Booking…".
  - busy → done: a 44 px green check medallion pops in on `--spring`, the check draws over 450 ms, and the card moves to its new column (FLIP, `--spring-soft`). A live toast follows, and Undo is offered.
  - Other outcomes:
    - declined: "No booking made."
    - slot taken: three alternative times
  - Only a click writes.
- **Copy:** the link capsule produces a primary "Copied" capsule. It emerges from 58 px above at 50% scale and settles on `--spring`, with 5 particles and a polite status message. It reverts after 1.8 s.
- **Hold to confirm** (destructive; revised 2026-12-22, ADR-0020 U5, owner):
  - **Every plain activation** (a quick click or tap, Enter, Space, a screen reader's or switch's click) swaps the button in place for "Delete <title>?" with **Cancel** (focused) and **Delete <item>**; Esc or Cancel brings the button back with focus on it. No key is ever held (WCAG 2.1.1).
  - **The hold is a pointer shortcut:** pressing fills the track over 1.2 s (linear crimson, pointer capture); full, the label reads "Release to delete", and releasing inside commits (on the up-event, WCAG 2.5.2) and swallows the click. Releasing early reverses the fill in 220 ms and opens the in-place confirm, so a short press is never a dead end; releasing outside or a cancelled pointer does nothing. No context menu, callout or text selection while holding on touch.
  - Success: the host confirms it (the catalog editor closes at once and its toast offers Undo for 10 s; no particles, owner, 1.10a gate). The hint ("Hold to delete now, or press once to confirm") is linked with `aria-describedby`; the fill keeps its timing under reduced motion.
  - An abandoned hold never commits: every press starts from an empty fill, and a press that loses its release (the window loses focus, the tab hides, capture is lost) resets the button and swallows its click.
  - **Spec note (owner):** use a **dual-layer label**:
    - The base label is `--danger-text` on the track.
    - A second, white label sits above it, clipped to the fill with `clip-path: inset(0 calc(100% - var(--progress)) 0 0)` and driven by the same progress.
    - So every glyph is either red on the track or white on crimson, never a mid-fill blend. This matters especially in light mode.
- **Live search:**
  - A glass bud showing "N matches" (`role="status"`) rises 48 px on `--spring` once there's a query.
  - Result chips stagger in 40 ms apart.
- **Theme switch (Solar / Lunar):**
  - A capsule with a knob that slides on `--spring-soft`. The knob is a warm sun gradient in light mode and a cool moon with a soft halo in dark.
  - Stars fade in for dark mode. Role: `switch`.
- **Elastic slider:**
  - `role="slider"`; arrow keys step ±5% (Shift ±10%), Home / End jump to the ends.
  - Dragging past an end stretches the track up to 6% (scaleX, with scaleY compensation), then it springs back.
- **Upload capsule:** idle ("Choose a file", plus "or drop it here" for mouse and trackpad only) → busy (the file chip snaps in and the label names the real step, "Adding <file>…"; **no percentage**, revised 2026-12-22, ADR-0020 U6: a small JSON body has no real progress to show) → done (the capsule narrows to 10.5 rem inside its own slot, so nothing beside it moves, and becomes a green "Uploaded" badge for 1.8 s, then returns to idle or to the limit state). It is one button throughout, `aria-disabled` (never `disabled`) while busy, done or at the limit, so focus stays on it; the outcome is one polite status message ("Added Pet policy. 2 of 3 documents added."), with no toast, and the new document doesn't open (ADR-0020 A8, A10). No `accept` attribute (mobile pickers grey out `.md`); the extension decides (`.md`, `.txt`, any case), one file at a time, and while the page is open a file dropped outside the capsule is cancelled instead of opening (A7). Errors use GOV.UK's patterns: "The selected file must be 20 KB or less", "The selected file must be a Markdown or text file", "The selected file is empty", "The selected file must be UTF-8 text", "The selected file contains 3 hidden characters" with **Remove them and add the file**, "You can only select 1 file at a time", "The selected file could not be uploaded – try again", the limit sentence, and a rate limit that says when to try again.
  - **Spec note (owner):** fade the idle "Choose a file" label out (`--d1`) and remove it *before* the done label fades in. The two labels must never share the capsule, even for one frame (a browser test watches every mutation through an upload).
- **Auth card:**
  - Guest ↔ Owner: the card folds into a 5.5 rem tile showing the Orvix mark (`--spring-soft`), swaps sides, then opens.
  - No password or create-account forms (ADR-0005).
- **Stepper:** a text field (`inputmode="numeric"`, typing works) between "Decrease <label>" and "Increase <label>" buttons (24 px, 44 px on touch); the value rolls in the direction pressed (old value out to −100%, new value in from +100%). At a limit it nudges 5 px instead. No roll under reduced motion (1.10a, ADR-0020 U8). Used for whole-number fields with a small range (`integer`, `max − min ≤ 20`); other numbers get a text field with `inputmode` and the unit as a suffix.
- **Skeleton:** shimmer over 1.6 s; static with reduced motion.
- **Toast:** a glass capsule at the bottom centre that rises on `--spring` and stays 3.6 s (10 s with an action). Role: `status`. In the workspace the bottom centre is that of the free area (1.9b, owner): just above an open assistant sheet's composer, over the main column while a desktop side panel is open, above the floating dock on phones; never over a composer or the dock. An open sheet marked `data-toast-avoid` is covered too (the listing and document editors since the 1.10b gate; the booking sheet since 1.11a, which replaced the named editors with the attributes, ADR-0021 U4): the toast sits over the main column beside it, or just above its `data-toast-footer` where it leaves too little room, so it never covers the footer's buttons (Save in the editors; Change time and Close, or Back to details, in the booking sheet). **A toast someone can already see keeps its place** when a sheet or panel closes (1.14a; it used to jump by up to 192 px). It moves only if it would stand on a sheet, a message box or the dock, when a side panel opening beside it moves its column, or with a new window size.
- **Command menu:** a glass dialog with a combobox and listbox; arrows, Enter and Esc. Built in 1.6 from Base UI `Dialog` + `Autocomplete` (ADR-0017); grouped navigation and actions; record search: clients from 1.9b (a "Clients" group after the commands, from 2 characters, top 5, a "Searching…" row; choosing one opens the client's drawer, focus on its title), and properties from 1.10a (a "Properties" group after the clients, the price as the hint; choosing one opens its editor); focus returns where it was.
- **Status capsules:** glossy success, danger and Replay; a pulsing live dot; a dashed "Demo" chip for sample rows.

### Primitives shipped in 1.5b (`packages/ui`, Base UI 1.9.0)
- **Base:** Button (primary capsule with opt-in `glow`, smoked, ghost, link, danger, icon via `IconButton`, `loading` that stays focusable and `aria-busy`), `StatusBadge` (success, danger, warning, Replay, dashed Demo, live, neutral), Card, Field (label, help, error), Input, Textarea, Checkbox, Switch, Radio, Select.
- **Craft:** Spotlight Tabs (scroll sideways when they overflow), the sliding glass switcher (`Segmented`; an item is never narrower than its words, so a group without the room scrolls where its host allows it, 1.14a), Tooltip, Popover, Dialog, Sheet (`end`, `start`, `bottom`; logical), Menu, Toast (`ToastProvider`, `Toaster`, `useToast`), Skeleton, Separator, monogram Avatar, Kbd, the Solar / Lunar `ThemeSwitch`, Logo (mark, lockup, tile; SVGs from brand config), `AmbientLight`.
- **Targets:** marks stay 18 px and get a 24 px hit area (44 px on touch); buttons, fields, tabs and segments grow to 44 px on touch. Heights scale with density and never drop under 24 px.
- **RTL:** logical properties only; RTL-specific rules select `[dir="rtl"]` ancestors, never `:dir()` (the build rewrites it into `:lang()` lists; the guard test bans it).
- Deferred to their steps: command menu (1.6), approval ring (1.8), board and table (1.9), hold-to-confirm and stepper (1.10a), upload capsule (1.10b, `packages/ui`).

## 12. Voice, tone and copy limits

- **Voice:** calm, plain and specific. Write as "we", the firm. No hype words, no emoji, no idioms that don't translate.
- **Spelling:** US English in Orvix copy, globally neutral (owner, 2026-12-08). Each vertical sets its own locale and spelling (real estate: `en-US`).
- **Numbers:** show only what is measured. Never invent statistics. Sample data is labelled "Demo".
- **The notice about personal data** starts with "Demo:" and says "please don't", in one sentence where it can (words in ADR-0023).
- **Don't promise what nothing does (1.13):** messages, contact details and bookings are deleted after 24 hours, and no step sends an email. So no "we'll email you", no "an agent will follow up". What the assistant can't answer, it says, and offers a call with an agent, which can be booked.
- **Limits** (Zod in `VerticalConfig.copy`, U6):

  | Copy | Limit |
  |---|---|
  | Hero eyebrow | ≤ 32 characters (1.2) |
  | Hero headline | ≤ 8 words and ≤ 60 characters |
  | Subhead | ≤ 160 characters |
  | Value props | 3–4: title ≤ 32 characters, body ≤ 90 characters |
  | FAQ | 3–8 (1.2): question ≤ 80 characters (1.2), answer ≤ 280 characters |
  | CTA headline | ≤ 8 words and ≤ 60 characters (1.2) |
  | Button | ≤ 3 words and ≤ 24 characters (1.2) |

  - Characters are user-perceived characters (graphemes); words are counted with `Intl.Segmenter` in the brand's locale, so scripts without spaces count correctly. A hyphenated word counts as two.
  - Copy must also be NFC-normalised and trimmed, with no double spaces, line breaks, bidi controls or emoji. Hype words and "!" give warnings (ADR-0013).

## 13. Appearance tokens

- Every appearance choice is already a token or attribute:
  - mode: Light / Dark / System
  - palette preset
  - headings: Modern / Classic
  - roundness, ambient light, density, text size
  - surfaces: Glass / Solid
  - motion: Full / Reduced
- **Defaults:** Dark, Lagoon, Classic, roundness 0.55, ambient light 0.35, comfortable, M, glass, full.
- **Runtime (1.5a, ADR-0012 revision 1.5):** `<html>` carries `data-mode` (resolved `light` | `dark`), `data-surfaces`, `data-motion`, `data-density` and `data-text`; the preference (including `system`) is stored in `localStorage` and applied by an inline head script before first paint. Brand and preset are `data-preset` scopes from config.
- **Deferred (owner, 2026-12-08):** whether to ship a live Appearance customizer inside the app. White-label brands are chosen in config until then.

## 14. Data visualization (Insights page)

Rewritten for 1.12 (owner, 2026-12-29; ADR-0022).
- **Two chart colours, `--data-1` and `--data-2`,** one hue, set per mode and shared by all brands like the status colours. The brand's own colours don't draw data: on four of the six presets they come too close to warning, error or Replay for colour-blind people. A test holds the limits. The pair (owner, 1.12's gate): `#3d64bb` and `#7694d3`, swapped in dark. Its margins are thin, so any change goes through that test.
  - A category (a model, a tool) gets no colour of its own: its name stands beside its bar.
  - Status and Replay colours never draw data. "Failed" is an icon and a word.
- **A number stands above its own chart:** the value, then a short comparison with the period before. No sparkline.
- **Marks:** columns at most 24 px wide with 4 px rounded tops, lines 2 px, dots 8 px with a 2 px ring of the card. Today so far is striped (a column) or hollow (a dot).
- **A day with nothing to say is a gap,** never a zero, and no line crosses it. A percentile needs enough replies: 5 for the typical one, 20 for the slowest 1 in 20.
- **Text is HTML in rem,** in the text colours, so it follows Text size and never stretches with the drawing.
- **Values** appear in one fixed line above the plot, by pointer, tap or arrow keys. Every chart also has "Show the numbers", a table.
- **Charts state their units and days.** Numbers, dates and units follow the brand's locale, and days are the business's.
- **Time follows the reading direction,** as in the calendar.
- **Plain words first.** p50, p95, tokens and model names stand in the last section.
- **Nothing jumps:** each request loads, fails and retries at a fixed height. Opening the assistant moves nothing: a line that may wrap beside it keeps its room.

## 15. Visual preview gate (Phase 1)

**Previews are local only** (owner rule, `CLAUDE.md`): self-contained HTML/CSS/JS in `/tmp/orvix-previews/<step>/`, outside the repo, served on `127.0.0.1` only. Nothing is published or uploaded.

**One exception (owner, 2026-12-30, decision 54):** the throwaway branch `probe/1-14-pictures` puts pictures of sample data on GitHub once, and they're deleted as soon as they're downloaded. The rule stays.

**Pictures are compared, not stored (1.14, ADR-0024).** CI and the laptop build the approved version and the new one, draw both on the same machine and compare them. `e2e/approved.json` names the approved commit and lists the approved changes, each with its reason.

| Check | Scope |
|---|---|
| Pictures | every state in **dark** (what a new visitor sees) at **390×844** and **1440×900**; every state in light too, as long as a gate run stays under 25 minutes (22 measured, 1.14b) and the CI job under 12; the main pages at **768×1024** |
| How much may differ | tolerance 0.1 with no differing pixel, and tolerance 0.01 with at most 40; a difference counts only if it comes back when both versions are drawn again |
| Larger text | nothing cut or overlapping at Text size S, M and L and at Chrome's "Large", at 390, 768 and 1440 px |
| Accessibility | axe on every entry, with 0 serious or critical findings; a 44 px tap area around every control on touch, except links in a sentence and our own design pages |
| Movement (1.14c) | nothing jumps when data arrives, a message is sent, a sheet closes or a week changes |
| Other browsers (1.14c) | WebKit on macOS and Firefox on Linux: the main pages and the booking flow, without errors, sideways scrolling or missing parts |
| Performance | landing page Lighthouse mobile ≥95 in all categories; landing JS under 250 KB gzipped |

**Rules for a step that changes the interface:**
- The gate report lists every changed picture with its reason. After the owner's OK the list goes into `e2e/approved.json`.
- A new state is listed as new, and one that disappears is listed too.
- Before the commit, the final code's pictures are compared with the approved ones: no difference.
- The approved commit may only move to a commit on `main` whose own picture job was green. Without a network that is "not checked", never "passed".
- Each version is installed from its own lockfile, so an updated package shows up as a change.
- A Playwright update gets one full comparison on the laptop, old browser against new.
- CI prints names and pixel counts only, and uses stand-ins for photos in every browser; a job that asks for a real photo fails. The contact sheet on the laptop shows the real photos.

**The tools** (`e2e/`; `/visual-preview` says how to run them):
- **`pnpm e2e:visual`** builds and draws both versions, compares them, and runs axe, the tap areas, the notice, the links, the showings and larger text. `--only="catalog/*"` draws a part; `--sweep` adds the showings at every eighth width from 768 to 1920 px, for a step that touches the calendar, the side bar or the assistant's panel.
- **A picture's name** is its entry, how it's shown, its width and its theme: `chat/approval+drawer@390-dark`. `*` in `e2e/approved.json` stands for anything.
- **Outside the repo,** in `~/.cache/orvix-pictures`: the builds, the approved pictures, and a folder for each run. The results and logs of every run stay; pictures only of the last three.
- **`photos` in that folder** leads to the local photos. Without it, and always in CI, the listings show stand-ins.
- **A page that changes while its picture is made** is reported: parts that were replaced, and anything that no longer stands where it was scrolled to (1.14b2).
- **`pnpm preview:sheet`** makes the contact sheet of the last run: what needs the owner's eyes first, the rest in folded groups, changes before and after. It's served on `127.0.0.1`, and the owner signs off in `docs/design-signoff.md` at the Phase 1 gate.
- **Not part of `pnpm verify`,** `verify:fast` or the Stop hook: these run only the rules' own tests, without a browser or a network.

**One registry (1.13, ADR-0023):** plain lists in `apps/platform/src/client/preview/gallery/` drive the `/__preview` gallery and the Playwright matrix.
- An entry has an ID, a plain title, a description, an address, its sizes (390 and 1440 unless it says otherwise), and `picture: false` if it gets none.
- **A new state** goes into the list and into its area's `states.ts`; typecheck and a test fail when one is missing. Titles are plain words, without step numbers.
- **For a picture:** fix the browser's clock at `PREVIEW_TIME`, open each of `pictureAddresses(entry)` (state pages with `?bar=off`, so without the preview header), then wait for `data-preview-ready` on `<html>` to be the entry's `key`. It waits for a failed request's second try, for code that loads late and for the sheet a state opens (1.14b). State pages report what they drew. A live page has only its address, so it's ready only when it shows the heading its entry names.
- **Layout:** a workspace state stands in the live page's column, with empty room where the side bar and the phone's top bar are.
- An unknown address is a red error page, never the index, and never ready; so is a misspelt switch (`?bar=of`). A state whose own clicks fail isn't ready either.

**Forced states (owner, 1.5b):** `data-force-state="hover"` or `"focus"` on a control renders its hover or keyboard-focus style statically (the `hover` and `focus-visible` variants and the base ring honour it), so galleries and baselines need no pointer or focus tricks.
