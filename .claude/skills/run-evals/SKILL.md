---
name: run-evals
description: Run the AI eval harness. Replay mode by default (deterministic, free); live mode only when the owner explicitly asks (it spends free-tier LLM quota). Summarize pass@1, pass^k, latency and tokens, and diff against the previous run.
---

# /run-evals

**Status:** stub. The harness is created in PLAN step 3.10. If `pnpm evals` doesn't exist yet, **stop and tell the owner**.

## Arguments
`--mode=replay` (the default) or `--mode=live` (only on explicit owner request), plus the optional `--k=3` and `--cases=<tag|vertical>`.

## Steps
1. Read `docs/evals.md` for the case format and metrics.
2. Run `pnpm evals --mode=<mode> [--k] [--cases]`.
3. Compare `evals/results/latest.json` with the previous run (git history) and list regressions by case ID.
4. Report pass@1, pass^k, p50/p95 latency and TTFT, tokens per conversation, the invalid-citation rate, and the provider and model used.
5. After a live run, offer to re-record replays (`scripts/record-replays.ts`) and to update the README metrics table. Do neither without approval.
6. Never edit a case's expectations just to make it pass. Report it to the owner instead.
