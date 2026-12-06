---
name: new-adr
description: Record an architecture decision record in docs/adr using the project template. Use whenever the owner approves a deviation from PLAN.md or a significant technical choice is made or revised.
---

# /new-adr

## Steps
1. Find the next number: `ls docs/adr` and take the highest `NNNN` plus 1.
2. Copy `docs/adr/0000-template.md` to `docs/adr/NNNN-<kebab-title>.md`.
3. Fill in Context, Decision, Alternatives, Consequences, and Verification. Cite sources (with URLs and the date checked) for any external facts.
4. If it supersedes an ADR, set the old ADR's status to `Superseded by ADR-NNNN`.
5. Update `PLAN.md` (the affected parts and steps) and `PROGRESS.md` → Decisions in the **same commit**.
6. Only record decisions the owner has approved. Proposals stay as a "Recommended Upgrade" in chat until they're approved.
