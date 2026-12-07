# ADR-0007: Host on Cloudflare Workers (`*.workers.dev`), not Vercel Hobby

- **Status:** Accepted (verified in steps 0.3 and 0.4)
- **Date:** 2026-12-06
- **Plan step:** 0.0

## Context
The owner prefers Vercel Hobby. Hard constraints:
- $0 and no card.
- **Commercial use allowed**, because this is an agency sales demo.
- No outage from pausing.

## Decision
Host on Cloudflare Workers Free at `*.workers.dev` with a **public** GitHub repo. A custom domain can be attached later at no cost if the domain's DNS moves to Cloudflare.

## Alternatives considered
| Option | Why not |
|---|---|
| Vercel Hobby | Personal, **non-commercial** use only, so an agency demo breaks the terms and risks the deployment being paused. It also lacks Durable Objects, Hyperdrive, Workers AI, and the native rate limiter, so we'd need more vendors and free tiers. Its strengths (Node functions without the 10 ms CPU cap, very good DX) are already handled by design choices here. *The Hobby terms were not re-checked in the session that wrote this; re-verify if this is ever revisited.* |
| Netlify / Render free | Similar commercial or sleep constraints. Not evaluated in depth |

## Consequences
- Hono and the AI SDK stay host-portable. Paying clients who want Vercel use **Vercel Pro** through the Hono adapter (`docs/white-label.md`).
- Per-PR preview URLs come from `wrangler versions upload`.

## Verification
Step 0.4: deploy to workers.dev. Step 0.3: confirm the Cloudflare account was created without a payment method.
- **0.3 (2026-12-06): PASS.** The existing Cloudflare account has no payment method, and Workers, Workers AI, Hyperdrive and Turnstile opened with no card prompt (ledger, activation log).
- **0.4 (2026-12-06): PASS.** The Worker is live at `https://orvix-ai-crm.taimoorali.workers.dev` with no billing prompt (ADR-0001). Phase 0 later ran Durable Objects, Hyperdrive, the Rate Limiting binding and AI Gateway on the same free account, also with no card.
