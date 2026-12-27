# ADR-0016: UI primitives, UI testing and fonts: shadcn on Base UI, Tailwind v4 locked to tokens, Vitest browser mode with axe, self-hosted Latin fonts, client budgets

- **Status:** Accepted (owner, 2026-12-08: D2, D4, U2, U4–U7 of the step 1.5 plan). **Verified in 1.5a (2026-12-09)**: tooling, fonts, guards, budgets; the owner chose the Source Serif 4 optical-size file at the gate. **Verified in 1.5b (2026-12-09)**: primitives and craft layer; the owner signed off the gate and accepted the Select focus-guard finding (see "1.5b additions").
- **Date:** 2026-12-08
- **Plan step:** 1.5a, 1.5b (theming and token decisions: ADR-0012, revision 1.5)

## Context
- **Primitives.** PLAN 1.5 asks for "shadcn primitives". shadcn copies component source into the repo; it doesn't ship a runtime. Since **July 2026, `shadcn init` defaults to Base UI**; Radix stays supported with `-b radix`, and mechanical differences are handled by the CLI (`asChild` became `render`) ([shadcn changelog, 2026-07](https://ui.shadcn.com/docs/changelog/2026-07-base-ui-default), checked 2026-12-08). Components are updated for Tailwind v4 and React 19: no `forwardRef`, a `data-slot` on every part ([shadcn Tailwind v4](https://ui.shadcn.com/docs/tailwind-v4), checked 2026-12-08). The monorepo layout installs components into `packages/ui` ([shadcn monorepo](https://ui.shadcn.com/docs/monorepo), checked 2026-12-08).
- **Base UI 1.9.0** (2026-10-09; checked with `pnpm view` 2026-12-08) exports, among others, `direction-provider` (right-to-left, our U5 worldwide rule), `csp-provider`, `toast`, `drawer`, `toggle-group`, `tabs`, `number-field`, `slider`, `progress` and `meter`. `date-fns` and `@date-fns/tz` are optional peers. React peer `^17 || ^18 || ^19`. A press-and-hold hook exists only under `./internals/` (not a public API).
- **Tailwind CSS 4.3.5** (2026-11-06) with `@tailwindcss/vite` 4.3.5 (peer `vite ^5.2 || ^6 || ^7 || ^8`) ([Tailwind v4.3](https://tailwindcss.com/blog/tailwindcss-v4-3), checked 2026-12-08). Biome 2.3+ parses Tailwind directives behind `css.parser.tailwindDirectives` ([Biome v2.3](https://biomejs.dev/blog/biome-v2-3/), checked 2026-12-08); we're on 2.6.10.
- **The 1.5 proofs need a real browser.** "A nested scope re-themes only its subtree", focus-ring visibility, reduced motion and rendered contrast are cascade and layout facts; jsdom/happy-dom don't compute them. Vitest Browser Mode is stable since Vitest 4 and recommended for component tests ([Vitest browser mode](https://vitest.dev/guide/browser/), checked 2026-12-08); we're on Vitest 5.1.2, and `@vitest/browser-playwright` 5.1.2 peers `vitest 5.1.2` and any `playwright`. `playwright` 1.65.2 has no install scripts (fits `strictDepBuilds`). Step 1.14 needs Playwright anyway.
- **Fonts** (design-system §7). Fontsource variable packages ship separate files per axis set and subset. Measured in the 5.3.0 / 5.3.1 tarballs (2026-12-08):

  | File (normal style) | Optical size + weight | Weight only |
  |---|---|---|
  | Inter, Latin | 72,920 B | 48,256 B |
  | Inter, Latin Extended | 133,336 B | 85,068 B |
  | Source Serif 4, Latin | 122,360 B | 50,936 B |
  | Source Serif 4, Latin Extended | 100,872 B | 42,212 B |

  Importing a Fontsource CSS file wholesale pulls Cyrillic, Greek and Vietnamese faces into the build. `size-adjust` and the ascent/descent/line-gap overrides let a local fallback match a web font's metrics, avoiding layout shift on swap ([Chrome: font fallbacks](https://developer.chrome.com/blog/font-fallbacks); [framework tools](https://developer.chrome.com/blog/framework-tools-font-fallback), checked 2026-12-08). Both fonts are OFL-1.1, which requires the licence to travel with redistributed font files.
- **Budgets.** 1.15 sets the landing page's Lighthouse and 250 KB JS targets; today `check:bundle` only reports client JS (66 KiB gzip). Nothing guards CSS or fonts, and nothing stops preview pages from shipping.

## Decision
1. **Primitives: shadcn on Base UI (D2).**
   - Scaffold with the pinned CLI (`pnpm dlx shadcn@4.24.1 …`, Base UI, the monorepo layout); the copied source in `packages/ui/src/components/` is ours from then on.
   - Every component is restyled to the semantic tokens and the craft layer (design-system §8–11) and rewritten to logical properties.
   - **No `tw-animate-css`:** enter/exit animations use Base UI's `data-starting-style` / `data-ending-style` attributes with our CSS `linear()` springs. **No `sonner`:** toasts use Base UI `toast`. Icons: `lucide-react` (per-icon imports).
   - `class-variance-authority`, `clsx` and `tailwind-merge` for variants and `cn()`, as shadcn expects.
   - Hold-to-confirm keeps our own pointer-capture logic (Base UI's hook is internal).
2. **Tailwind v4 locked to tokens (U4).**
   - `@theme { --color-*: initial; }` removes the default palette, so only semantic and brand colours exist as utilities.
   - `@theme inline` maps utilities to the variables (`--color-primary: var(--primary)` …), so nested `data-preset` scopes re-theme (ADR-0012).
   - Dark variant: `@custom-variant dark (&:where([data-mode=dark], [data-mode=dark] *))`.
   - `@source` lists `packages/ui/src` explicitly (workspace packages sit under `node_modules`, which Tailwind skips).
   - Biome: `css.parser.tailwindDirectives: true`.
3. **Guard tests (U4, U5).**
   - **Brand literals** (ADR-0012 §5): component code in `packages/ui/src` and `apps/platform/src` may not contain a brand name or seed colour from `agency/`, `verticals/*` or the presets.
   - **Logical properties** (U5 of 1.1): no physical utilities (`ml-`, `pr-`, `left-`, `text-right`, `border-l`, `rounded-r` …) or physical CSS properties (`margin-left` …).
   - **Glow budget:** the underglow is opt-in (`glow`); a browser test asserts at most one glowing action per preview view, and development builds warn in the console when a view has more than one.
4. **UI tests in a real browser (D4).**
   - `packages/ui` runs two Vitest projects: **node** (pure functions, guards, font metrics) and **browser** (Vitest Browser Mode, Playwright provider, headless Chromium).
   - Browser tests: nested-scope cascade, mode switching, rendered contrast with `axe-core` (0 serious or critical violations across every preset × mode), focus rings, reduced motion via the `data-motion` attribute, target sizes, the glow budget.
   - Both run in `pnpm verify` (through `turbo run test`) and CI. **CI caches `~/.cache/ms-playwright` keyed by the installed Playwright version** (owner) and installs Chromium only on a cache miss.
5. **Fonts (U2).**
   - Our own `@font-face` rules for **Latin and Latin Extended only** (`unicode-range`), pointing at the Fontsource files so Vite emits just those; the Latin files are preloaded.
   - **Inter: the weight-only file.** **Source Serif 4: the optical-size file** (owner, 1.5a gate, 2026-12-09, from a side-by-side specimen): the display cut refines headlines; first load with Inter 166.62 KiB, budgeted at 170 KiB in `check:bundle`.
   - Metric-matched fallback faces: Inter over Arial / Liberation Sans (metric-compatible), Source Serif 4 over Times New Roman / Liberation Serif. The override values are committed; a node test re-derives them from the installed font files with `@capsizecss/unpack` and fails on drift.
   - `font-display: swap`. The OFL licence files are emitted next to the fonts.
6. **Preview code stays out of production (U6).** `/__preview/*` is compiled only in development and in builds with `ORVIX_PREVIEW=1` (a Vite `define`, an env var rather than `--mode`, per the 0.11 finding). `check:bundle` fails if a production build contains preview code.
7. **Client budgets in `check:bundle` (U7)**, failing from 1.5a: client CSS ≤ 32 KiB gzip; initial JS (the entry module and its modulepreloads, read from the built `index.html`) ≤ 250 KiB gzip; preloaded first-load fonts ≤ 170 KiB (owner, 1.5a). It also requires exactly one inline script matching the CSP hash, and refuses a deploy redirect outside the app's `dist/` (a preview build with `--outDir` repoints it). 1.15 still adds the landing-specific JS check and Lighthouse.

## 1.5b additions (2026-12-09; owner sign-off at the gate)
1. **Scaffold.** The pinned CLI (`shadcn@4.24.1 view`, style `base-nova`) printed the Base UI sources into `/tmp` only; nothing was installed into the repo (no `components.json`, no `shadcn/tailwind.css`, no `tw-animate-css`). The components in `packages/ui/src/components/` were rewritten from that scaffold to our tokens and logical properties.
2. **Forced states (owner).** `theme.css` redefines Tailwind's `hover` and `focus-visible` variants so `data-force-state="hover"` / `"focus"` also triggers them (the base focus ring too). The preview gallery and the 1.14 baselines render hover and focus statically; production CSS pays a few hundred bytes and no JS.
3. **Brand scopes reach overlays.** Overlays portal to `<body>`, which would drop a nested `data-preset`. `BrandScope` (`packages/ui/src/lib/scope.tsx`) renders the scope and a body-level portal host with the same `data-preset` and `dir`; every overlay portals into the nearest host (no transform, filter or backdrop-filter becomes their containing block). Base UI's `DirectionProvider` wraps scopes with a `dir`.
4. **Craft recipes.** `packages/ui/src/styles/components.css`: gloss, smoked and hit-area recipes are `@utility` (so variants such as `data-checked:btn-gloss` work); the Spotlight beam, Solar / Lunar switch, live dot and skeleton are `@layer components`. Motion uses Base UI's `data-starting-style` / `data-ending-style` with the `linear()` springs.
5. **Target sizes.** Small controls keep their visual size and get a 24 px hit area (`hit-area`, 44 px under `pointer: coarse`); buttons, fields, tabs and segments grow to 44 px on touch. The browser test requires each control's clickable region to contain a centred 24 px circle (44 px on touch), stricter than WCAG 2.5.8's bounding box; axe's `target-size` rule (shipped disabled) is enabled in the tests.
6. **Glow budget.** `glow` sets `data-glow` on an enabled primary capsule only. A view is the nearest `[data-view]` (dialogs and sheets are their own), else the document; development builds warn once per view and count (`reportGlowBudget`), and `glowViolations()` serves tests and the gate.
7. **Accepted axe finding: Select focus guards (owner).** With a Select list open, a full-page axe scan flags Base UI's focus-guard sentinels (`span[data-base-ui-focus-guard]`, visually hidden, `aria-hidden`, `tabIndex 0`) as `aria-hidden-focus`. They are Base UI's focus-management mechanism: Tab from the open list lands on a guard, which closes the list and moves focus on (verified). Accepted as intended; the rule stays **active everywhere**. A browser test allows `aria-hidden-focus` only on `[data-base-ui-focus-guard]` while a Select is open, and another proves a planted focusable element inside `aria-hidden` is still flagged.
   - **Also accepted: the page behind an open time list (owner, 2026-12-28; 1.11b's gate, ADR-0021).** While `TimePicker`'s list is open, Base UI 1.9.0 puts `aria-hidden` on the rest of the page, so axe flags every focusable element there as `aria-hidden-focus`. For a field outside its popup it always does this, with no setting for it: `ComboboxPopup.js` runs its focus manager as modal (`!inputInsidePopup || modal`). The field and its list stay readable, and closing the list shows the page again (Tab in a browser test, Esc in the gate's axe scan). The exception is limited to an open time list, in the browser test and in the gate's checks. **When Base UI is updated, check it again** and drop the exception if it's no longer needed.
8. **Toast dismiss button.** Base UI keeps `Toast.Close` focusable while it is `aria-hidden` (until the stack expands), which axe flags. Our `Toaster` removes it from the tab order while hidden; Tab reaches the toast (which expands the stack), then the button.
9. **Findings that changed code.**
   - Lightning CSS (Tailwind's build step) rewrites `:dir(rtl)` into a `:lang(ar, he, …)` list that ignores the `dir` attribute, so RTL broke only in builds. RTL rules select `[dir="rtl"]` ancestors (or Tailwind's `rtl:`); the logical-property guard bans `:dir(`.
   - Chromium 159 (headless shell) crashes the renderer when a same-document View Transition starts inside an iframe while a CSS transition starts (5 of 5 runs; 0 of 5 top-level). The appearance runtime cross-fades only in a top-level document; embedded documents switch instantly (a 1.5a runtime change).
   - A closed Select stays mounted (hidden) for typeahead; tests treat "not visible" as closed.
10. **Test plumbing.** The browser project pre-bundles every third-party import found in `src` (`optimizeDeps.include`), so a cold CI run never re-optimises and reloads mid-run. Real-event tests run React outside `act()`. Production CSS skips `packages/ui` test sources (`@source not`).
11. **Dependencies.** `@base-ui/react` 1.9.0, `class-variance-authority` 0.7.1, `clsx` 2.1.1, `tailwind-merge` 3.7.3 (taught our theme names in `cn()`), `lucide-react` 1.88.0 (1.89.0 was inside the 2-day window; per-icon imports `lucide-react/icons/<name>`), also in the platform for its screens; React 19.3.1 as a peer of `packages/ui`.

## Alternatives considered
| Option | Why not |
|---|---|
| Radix (`shadcn init -b radix`) | Still supported, but no longer shadcn's default; Base UI already covers RTL, toast, drawer, toggle group, number field and slider, which we'd otherwise build or add packages for |
| Hand-written primitives | Re-implements focus management, dismissal, typeahead and ARIA patterns that Base UI has tested |
| `tw-animate-css` | Keyframe utilities duplicate the motion tokens; Base UI's state attributes plus CSS transitions on `linear()` springs do the same with no package |
| `sonner` for toasts | A second toast system when Base UI has one |
| jsdom / happy-dom component tests | No cascade, layout or computed custom properties, so the 1.5 proofs can't be made |
| A local-only headless-Chrome script (as in 1.1) | Not in CI; regressions would surface only in 1.14 |
| Fontsource's packaged CSS imported whole | Emits every subset's files into the build; we serve Latin and Latin Extended (worldwide copy beyond that uses the system fallback stack) |
| `fontaine` Vite plugin for fallbacks | Another build plugin; committed values plus a drift test are simpler and reviewable |
| Leaving budgets to 1.15 | Steps 1.5–1.14 add most of the CSS and JS; a regression would be found late |

## Consequences
- **Positive:**
  - Primitives with tested accessibility behaviour, owned as source, restyled once to our tokens.
  - Utilities can't bypass the token system or the brand layers; RTL-safe styling is enforced by a test.
  - The cascade, focus and contrast claims are proven in a browser on every push.
  - About half the first-load font bytes of the 1.1 preview (exact figure after the U2 choice), with no layout shift on swap.
  - Preview pages and oversized CSS can't reach production unnoticed.
- **Negative:**
  - Three browser-test dev dependencies and a Chromium download on CI cache misses (about +30–60 s).
  - Base UI has fewer community examples than Radix; shadcn examples that use `asChild` need the `render` form.
  - shadcn component updates aren't automatic: we re-scaffold and re-apply our styling deliberately.
  - Text outside Latin and Latin Extended renders in the system fallback stack.
- **To verify:** see Verification.

## Verification
- **1.5a (2026-12-09): PASS** (CI's Chromium cache is exercised on the first push).
  - **Browser project:** 35 tests in headless Chromium (Playwright 1.65.2, build 1255) inside `pnpm verify`; node project 23 tests.
  - **Guards:** the brand-literal guard caught a planted `#E0A82E` and brand name; the logical-property guard caught a planted `ml-2`; both name file and literal. The glow budget is a 1.5b test (no glowing component exists yet).
  - **Fonts:** fallback overrides re-derived from the installed files (Inter over Liberation Sans 107.12% / 90.44% / 22.52% / 0%, within 0.3 points of Chrome's published Inter-over-Arial example; Source Serif 4 optical size over Liberation Serif 110.77% / 93.53% / 30.24% / 0%). Gate page CLS 0; only Latin + Latin Extended files are emitted; both OFL licences ship in `fonts/`.
  - **Budgets:** client CSS 6.46 KiB, initial JS 66.98 KiB (the appearance runtime adds 0.7 KB gzip), first-load fonts 166.62 KiB; planted preview code (`preview code in the build` FAIL), a changed head script (`inline scripts = CSP hash` FAIL) and a 160 KiB font limit each failed `check:bundle`.
  - **Preview exclusion:** production CSS holds no preview utilities (6.46 KiB; it was 8.62 KiB before the split).
- **1.5b (2026-12-09): PASS** (owner signed off the `127.0.0.1` gate).
  - **Tests:** `packages/ui` 129 (node 40: `cn()`, monograms with fast-check, guards; browser 89 in Chromium: 35 from 1.5a plus primitives, overlays and craft). Axe 0 serious or critical for every primitive and every open overlay in 6 presets × 2 modes; keyboard operation, focus trap and return, Esc; 2 px rings ≥ 3:1 on every Tab stop; 24 / 44 px targets; forced colours; RTL geometry of the beam, lens, switch and sheet; glow budget; overlays keep a nested brand in both modes.
  - **Negative probes (5, reverted byte for byte):** no checkbox hit area, `outline-none` on Button, a planted `:dir(rtl)`, no glow report, a Select portal without the scope host: each failed its test.
  - **Budgets:** client CSS 12.36 KiB gzip (was 6.46: the component styles), initial JS 67.13 KiB (+0.15: primitives tree-shake out of production), Worker unchanged.
  - **Gate page** (`/__preview/primitives`): 27 loads, 0 external requests, 0 console errors or warnings, CLS 0; axe 0 serious or critical in 22 page runs and 14 of 16 open-overlay runs (the other 2: the accepted Select focus guards); at most 1 glowing action per view; 90 Tab stops with a 2 px ring in both modes; 6 top-level theme toggles with the cross-fade, no crash.
