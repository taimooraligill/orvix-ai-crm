# White-label template

> Goal: a new vertical or client demo in **about 2 hours or less**. Measured and published in Phase 4 (steps 4.5 and 4.6).

## What a vertical is

Each vertical is one folder, `verticals/<key>/`, validated against `VerticalConfig` (`packages/config`):

| File | Purpose |
|---|---|
| `brand.ts` | name, logo (mark + wordmark), three seed colours (`primary`, `secondary`, `tint`, optional `primaryDark`), roundness, heading style. Tokens are generated and contrast-checked at build time (ADR-0012, `docs/design-system.md`) |
| `copy.ts` | hero, 3 value props, FAQ, CTA (length-limited) |
| `terminology.ts` | lead / booking / resource / catalogItem labels (e.g. Buyer / Viewing / Agent / Property) |
| `services.ts` | bookable services: duration, buffer, price |
| `booking-rules.ts` | timezone, slot step, lead time, horizon, resources, weekly hours, holidays |
| `catalog.ts` | catalog categories, attribute Zod schema, card and filter fields |
| `qualification.ts` | Zod schema for lead extraction; also drives the CRM card fields |
| `prompts/system.md` | persona, scope, escalation, out-of-scope topics |
| `seed/` | `docs/*.md`, `catalog.json`, `leads.json`, `bookings.json` (all synthetic) |
| `evals/cases.yaml` | vertical-specific eval cases |

## New vertical process (`/white-label`)

1. `pnpm white-label new <key> --from real-estate` copies the folder and renames the keys.
2. Edit brand, copy, terminology, services, rules, catalog, qualification, prompt, and seed data.
3. `pnpm white-label:validate <key>`: Zod validation of the config, and fixtures checked against the contracts.
4. `pnpm seed --vertical <key> --reset --embed`.
5. `pnpm evals --mode=live --cases=<key>`. Record replays.
6. `/visual-preview`, then owner review.

## Client deployments (paid, outside the $0 demo)

- **Data retention:** swap the LLM env vars to paid zero-data-retention keys. No code change.
- **Single-tenant deploy:** set `DEFAULT_TENANT` and disable guest sandboxes.
- **Object storage:** enable the R2 adapter behind the `BlobStore` port.

**Deploy targets:**

| Target | Status |
|---|---|
| Cloudflare Workers (default) | primary, supported |
| Vercel **Pro** | possible via the Hono adapter (Hobby is non-commercial; ADR-0007) |
| Node/Docker | possible via the Hono Node adapter, with `pg` in place of Hyperdrive |

Each extra target needs its own ADR and its own verification before being offered to a client.
