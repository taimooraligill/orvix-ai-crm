# Design system & visual gate

> Status: direction TBD in step 1.1. Tokens are filled in once the owner chooses a direction.

## Principles

- **Executive-grade and scannable.** Short headlines, three-item value props, generous whitespace, and no walls of text. Zod max lengths in `VerticalConfig.copy` enforce this.
- **Trust signals over hype.** Real eval numbers, the race-test proof, and visible "Replay" labels.
- **Mobile-first.** Every surface must work at 390 px. Admin uses a bottom nav on mobile and a sidebar on desktop.
- **Accessible.** WCAG 2.2 AA contrast, keyboard-operable Kanban (dnd-kit keyboard sensor), visible focus, and reduced-motion support.

## Tokens (the white-label surface)

- OKLCH CSS variables generated from `VerticalConfig.brand.tokens`: `--primary`, `--accent`, `--radius`, `--font-sans`, `--font-display`, plus derived neutral, success, warning, and danger scales.
- Fonts are self-hosted (no third-party font CDN), for privacy and performance.
- **To fill in at step 1.1:** type scale, spacing scale, palette, radius, shadows, motion durations, and voice and tone.

## Data visualization (Insights page)

- One categorical palette validated for colour-blind safety, consistent between light and dark themes.
- Stat tiles show the value, the delta, and a sparkline. Charts state their units and time windows.

## Visual preview gate (Phase 1)

| Check | Scope |
|---|---|
| Full `toHaveScreenshot` baselines | every route × state at **390×844** and **1440×900**, primary light theme |
| Smoke | tablet **768×1024** pass over the main routes; one **dark mode** pass over the main routes |
| Accessibility | `@axe-core/playwright` on every route, with 0 serious or critical violations |
| Performance | landing page Lighthouse mobile ≥95 in all categories; landing JS under 250 KB gzipped |

**Procedure** (`/visual-preview` skill):
1. Run `pnpm e2e:visual`.
2. Run `pnpm preview:sheet` to build a contact sheet of all screenshots.
3. Publish the sheet privately for owner review.
4. The owner signs off in `docs/design-signoff.md` (date, commit SHA, notes).

States are registered in a single state registry, which drives both the `/__preview` gallery and the Playwright matrix. A test asserts that the counts match.
