---
name: visual-preview
description: Compare every picture of the app with the approved version, run axe and the other page checks, build the contact sheet, and serve it locally (127.0.0.1) for owner review. Use for a gate or after any UI change.
---

# /visual-preview

How it works: `docs/design-system.md` §15 and ADR-0024.

## Steps
1. **Run `pnpm e2e:visual`** in the background: about 23 minutes, or 37 when the approved pictures have to be drawn first. While you work, `--only="catalog/*"` draws a part. Don't run anything heavy beside it.
   - It prints every difference with its pixel counts, every redraw and every stuck try, and says where its folder is. Pictures from before and after are in `before/` and `after/` there.
   - **A difference that isn't wanted is a bug.** Fix it.
   - **A wanted one** goes into `e2e/approved.json` with its reason, and only after the owner's OK. Never change `commit` there without the owner's explicit approval.
   - "Not checked" about the approved commit's job means that GitHub couldn't be asked. Say so; it isn't a pass.
2. **Run `pnpm preview:sheet`.** It writes `e2e/.sheet/index.html` (ignored by git): what needs the owner's eyes first, changes before and after, a tick and a note for each picture.
3. **Serve it on `127.0.0.1` only** and give the owner the address. Never publish or upload it (CLAUDE.md → Local only). Stop the server when the review ends.
4. **Report:** the numbers of the run, each changed picture with its reason, axe and tap areas, redraws and stuck tries, and what wasn't checked.
5. **At the Phase 1 gate (1.16),** wait for the owner's sign-off, then record it in `docs/design-signoff.md` (date, commit, notes).
