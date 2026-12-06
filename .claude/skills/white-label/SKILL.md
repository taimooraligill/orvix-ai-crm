---
name: white-label
description: Scaffold a new vertical or client demo from an existing one (for example clinic from real-estate), validate the config, seed it, run its evals, and capture visual previews. Timed, to prove the template targets about 2 hours.
---

# /white-label

**Status:** stub. The scaffold script is created in PLAN step 4.5; the config schema in step 1.2. If a command is missing, **stop and tell the owner**.

## Arguments
`<new-key> --from <existing-key>`

## Steps
1. Record the start time in `PROGRESS.md`.
2. Read `docs/white-label.md`.
3. Run `pnpm white-label new <new-key> --from <existing-key>`.
4. Work with the owner on brand, copy, terminology, services, booking rules, catalog, qualification schema, system prompt, and synthetic seed data.
   - Ask about anything that isn't specified; don't invent business facts.
   - Avoid regulated claims (for example, medical claims for a clinic).
5. Run `pnpm white-label:validate <new-key>`.
6. Run `/seed-demo <new-key> --reset --embed`.
7. Run `/run-evals --cases=<new-key>`. Live mode only with approval.
8. Run `/visual-preview` and get owner review.
9. Record the end time and total duration in `PROGRESS.md` and the README.
