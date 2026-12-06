# ADR-0006: Replay mode built only from real recorded runs and always labelled

- **Status:** Accepted
- **Date:** 2026-12-06
- **Plan step:** 3.9

## Context
- Free LLM quotas will run out under public traffic.
- Prospects should be able to try scenarios instantly.
- The demo is a high-trust sales asset, so passing off canned output as live would damage credibility.

## Decision
- Scenario chips and the budget-breaker fallback stream **recorded transcripts from real live eval runs**, at their recorded timing.
- The UI always shows a "Replay" badge.
- When the breaker trips, a banner explains why.
- Recordings store the git SHA, provider, model, and date.

## Alternatives considered
| Option | Why not |
|---|---|
| Hand-written canned responses | Dishonest; drift from real behaviour |
| Hard failure when the quota runs out | Bad demo experience |

## Consequences
Replays must be re-recorded when prompts or tools change. The `/run-evals` skill does this.

## Verification
Step 3.9: an e2e test with a forced breaker sees the replay badge and banner.
