# Security & abuse model

> Status: starter threat model. Completed in step 4.3.

## Assets

- **Free-tier quotas.** These are the real thing at risk: LLM RPD, Workers requests, Neon CU-hours.
- **Demo integrity.** Nobody should be able to deface the seed tenant.
- **Secrets:** LLM keys, the HMAC secret, OAuth secrets, and the Neon URL.
- **Visitor-entered data.** It should be synthetic, but visitors may type real PII.

## Threats → controls

| Threat | Control |
|---|---|
| Quota drain (bot traffic) | Rate Limiting binding (per session on `/api/chat`, IP-hash backstop; per location, approximate, 10/60 s periods only; 0.10 saw exactly one call over the limit), an hourly new-session cap (mechanism chosen in 3.8), Turnstile on session start, 12-turn and 600-character caps, daily budget breaker → replay mode |
| Cross-site WebSocket hijacking (session cookies ride on WebSocket upgrades; CORS doesn't apply) | The Worker requires `Upgrade: websocket` (else 426) and an `Origin` equal to the app origin (else 403; a missing `Origin` is rejected in production) before forwarding to TenantHub; tenant from the session only (ADR-0011) |
| Prompt injection (user turn) | System instruction hierarchy, no outbound-fetch tools, session-derived authorization, approval-gated writes |
| Prompt injection (poisoned doc / upload) | Context delimiters marking data as untrusted, guest uploads isolated to their sandbox, eval cases |
| Cross-tenant data access | Tenant from the session only, `scoped`/`inheritedScope` repositories, cross-tenant tests (step 2.3) |
| Booking a fabricated time | HMAC slot tokens with expiry and tenant binding |
| Double-booking | Exclusion constraint + race test |
| Booking hijack (reschedule/cancel others) | ref code + email ownership check |
| Seed tenant defacement | Guests write only to sandboxes; seed rows change only through owner auth |
| Secret leakage | Wrangler secrets; `.dev.vars` and `.env*` denied in `.claude/settings.json` and the guard hook; secret scanning in CI (step 4.3) |
| PII retention | IP stored only as a daily-salted HMAC; sandboxes purged after 24 hours; visible "don't enter real personal data" notice |
| XSS via model output | Render markdown with a sanitizing renderer; no raw HTML; CSP headers (step 4.3) |

## Optional hardening (not in v1)

- Postgres RLS with `SET LOCAL app.tenant_id` per transaction (as defence in depth).
- Per-tenant allowed origins for the embeddable widget (planned in step 4.4).
