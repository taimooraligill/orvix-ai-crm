---
name: visual-preview
description: Run the Playwright visual matrix (390x844 + 1440x900 full baselines, tablet and dark-mode smoke, axe), build the screenshot contact sheet, and publish it for owner review. Use for the Phase 1 design gate or after any UI change.
---

# /visual-preview

**Status:** stub. The commands are created in PLAN steps 1.13–1.14. If a command below doesn't exist yet, **stop and tell the owner**; don't improvise.

## Steps
1. Read `docs/design-system.md` → "Visual preview gate" for the current matrix.
2. Run `pnpm e2e:visual`.
   - On failure, list the failing route × state × viewport and show the diffs.
   - **Never** update baselines (`--update-snapshots`) without explicit owner approval.
3. Run `pnpm preview:sheet` to build `e2e/.sheet/index.html`.
4. Publish the contact sheet as a private artifact for the owner, and share the link.
5. Report: number of states covered, axe violations (must be 0 serious or critical), and any visual diffs.
6. If this is the Phase 1 gate (step 1.16), wait for the owner's sign-off, then record it in `docs/design-signoff.md` (date, commit SHA, notes).
