# Free-tier ledger

> Every external service and limit the project depends on must be listed here **before** it's used. Each row needs a source, the date it was checked, and a status.
> **Statuses:**
> - `DOC-REPORTED`: read from official docs or search results, but not yet confirmed in our own account.
> - `VERIFIED`: confirmed in our account or by a spike.
> - `UNVERIFIED`: an assumption; must be confirmed before use.
> - `BLOCKER`: requires a card or breaks a constraint.

Hard rules: **$0 a month, no credit card, commercial use allowed, no auto-pause outage.**

## Cloudflare (Workers Free)

| Item | Limit / fact | Status | Source | Checked |
|---|---|---|---|---|
| Worker requests | 100,000/day, resets 00:00 UTC | DOC-REPORTED | [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/) | 2026-12-06 |
| Worker CPU | 10 ms per invocation; network and DB waits don't count | DOC-REPORTED | [Workers limits](https://developers.cloudflare.com/workers/platform/limits) | 2026-12-06 |
| Worker bundle size | 3 MiB compressed (Free) | UNVERIFIED (confirm in 0.11) | Workers limits | — |
| Hyperdrive | available on Free; 100,000 queries/day; excess fails with an error | DOC-REPORTED | [Hyperdrive pricing](https://developers.cloudflare.com/hyperdrive/platform/pricing/index.md) | 2026-12-06 |
| Durable Objects | on Free (SQLite-backed); 100k req/day; 13,000 GB-s/day; Workers CPU limits apply; storage cap per docs | DOC-REPORTED (figures differ slightly between pages; confirm in 0.10) | [DO limits](https://developers.cloudflare.com/durable-objects/platform/limits) | 2026-12-06 |
| Rate Limiting binding | available on Free? | UNVERIFIED (0.10) | — | — |
| Workers AI | free daily neuron allowance; bge-m3 cost per token | UNVERIFIED (0.9) | — | — |
| Turnstile | free, no card | UNVERIFIED (3.8) | — | — |
| R2 | 10 GB-month, 1M Class A, 10M Class B free; **may request a payment method before the first bucket** (third-party report; Cloudflare marketing says no card) | UNVERIFIED → **not used in the demo** (check in 0.11) | [R2 pricing](https://developers.cloudflare.com/r2/pricing) | 2026-12-06 |
| Cron triggers | available on Free? count limit? | UNVERIFIED (2.10) | — | — |

## Neon (Free)

| Item | Limit / fact | Status | Source | Checked |
|---|---|---|---|---|
| Projects | 100 | DOC-REPORTED | [Neon free-plan FAQ](https://neon.com/faqs/free-plan-limits-and-quotas) | 2026-12-06 |
| Branches | 10 per project | DOC-REPORTED | same | 2026-12-06 |
| Compute | 100 CU-hours per project per month; autoscale up to 2 CU | DOC-REPORTED | same | 2026-12-06 |
| Storage | 1 GB per project (older pages say 0.5 GB; design for 0.5 GB) | DOC-REPORTED (conflicting) | same + [Neon pricing](https://neon.com/pricing) | 2026-12-06 |
| Scale to zero | after 5 minutes idle; **cannot be disabled on Free**. Not an outage, but adds cold-start latency | DOC-REPORTED | same | 2026-12-06 |
| pgvector version / iterative scans | ? | UNVERIFIED (2.1) | — | — |

## LLM providers

| Item | Limit / fact | Status | Source | Checked |
|---|---|---|---|---|
| Gemini API free tier | Limits are **per project**; RPD resets at midnight Pacific; the free tier covers certain models only; preview and experimental models are more restricted; the exact numbers appear **only in AI Studio** | DOC-REPORTED | [Gemini rate limits](https://ai.google.dev/gemini-api/docs/rate-limits), [Gemini pricing](https://ai.google.dev/gemini-api/docs/pricing) | 2026-12-06 |
| Gemini model IDs | `gemini-4-hydrogen`, `gemini-3.8-flash` (from the brief) | **UNVERIFIED** (0.3/0.8). Do not use until confirmed | — | — |
| Gemini free-tier region eligibility | check the Gemini API terms for the owner's region | UNVERIFIED (0.3) | — | — |
| Groq free tier | RPM/RPD/TPM per model; no card? | UNVERIFIED (0.3/0.8) | — | — |

## Other

| Item | Limit / fact | Status | Source | Checked |
|---|---|---|---|---|
| GitHub Actions | free minutes for public repos | UNVERIFIED (0.5) | — | — |
| Better Auth anonymous session CPU on Workers Free | p95 under 10 ms? | UNVERIFIED (0.6) | — | — |
| Vercel Hobby | personal, non-commercial use only → **rejected** (ADR-0007) | UNVERIFIED in this session (recheck the Vercel terms if this is ever revisited) | — | — |

## Activation log (no-card checks)

Fill this in during step 0.3, plus steps 0.7, 0.10 and 0.11.

| Service | Activated without payment method? | Date | Notes |
|---|---|---|---|
| Cloudflare account / Workers | | | |
| Hyperdrive | | | |
| Durable Objects (SQLite) | | | |
| Rate Limiting binding | | | |
| Workers AI | | | |
| R2 (check only; don't create billing) | | | |
| Neon | | | |
| Google AI Studio | | | |
| Groq | | | |
