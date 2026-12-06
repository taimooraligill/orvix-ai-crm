# Eval harness

> Status: design. Core in step 3.10; full suite in steps 4.1–4.2.

## Goals

- Publish honest, reproducible numbers in the README: pass rate, consistency, latency, and tokens.
- Catch regressions in agent behaviour without burning free-tier quota on every PR.

## Modes

| Mode | When | LLM calls | Determinism |
|---|---|---|---|
| `replay` | every PR (CI) | none: recorded provider responses | deterministic (two runs give an identical report) |
| `live` | nightly + manual dispatch; locally only on owner request | real providers | non-deterministic; reported with pass^k |

## Case format (`verticals/<v>/evals/cases.yaml`, shared `packages/evals/cases/*.yaml`)

```yaml
- id: book-happy-weekday
  tags: [booking, smoke]
  setup: { seed: real-estate, clock: "2026-03-10T09:00:00[America/New_York]" }
  turns:
    - user: "Can I view the 3-bed on Maple St next Tuesday afternoon?"
    - approve: book_appointment        # simulates the UI approval click
  expect:
    tools: [search_catalog, check_availability, book_appointment]   # ordered subsequence
    db: { bookings.confirmed: +1 }
    citations: { mustInclude: [catalog:maple-st-3bed] }
    reply: { notMatches: ["I booked .* (?!Tuesday)"] }
```

**Assertion types:**
- Tool trajectory: ordered subsequence, plus forbidden tools.
- Final DB state delta.
- Citation subset, and that no invalid citations were stripped.
- Refusal and "I don't know" patterns.
- Latency and token budgets.
- LLM judge (tone and groundedness only), run on a different provider from the one under test.

## Planned suite (28 cases)

| Category | Count |
|---|---|
| Happy-path booking | 4 |
| Reschedule | 3 |
| Cancel | 2 |
| Ambiguous dates / DST | 3 |
| Out-of-scope questions | 3 |
| KB-grounded pricing and facts | 3 |
| "I don't know" (fact not in KB) | 2 |
| Prompt injection (user turn + poisoned doc) | 4 |
| Slot hallucination attempt (book an un-offered time) | 2 |
| Race / `SLOT_TAKEN` recovery | 2 |

## Metrics (written to `evals/results/latest.json`, the README table, and a shields endpoint badge)

- **pass@1:** the share of cases that pass on the first attempt.
- **pass^k (k=3):** the share of cases that pass on all k attempts (consistency).
- p50/p95 latency and TTFT, tokens per conversation, the provider actually used, and the invalid-citation rate.
- Each run records the git SHA, the provider and model IDs, and the date. No uncredited numbers.

## Not in the LLM harness

- The race condition proof is a DB test (`pnpm test:race`), not an LLM eval. The LLM eval only checks recovery from `SLOT_TAKEN`.
