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
| Approval-card spoofing (the model words the card one way while the token books another slot) | The card renders only the server-produced `SlotOffer` with the same token; with no match, Approve is disabled (ADR-0014, D3) |
| Tenant or identity smuggled through a request or tool argument | No request or tool-input contract has a tenant, user, session, idempotency or version key; tests walk every endpoint and tool schema (ADR-0014) |
| Unsafe media URLs in listings or avatars (`javascript:`, `data:`, traversal, credentials) | `MediaUrl` accepts only root-relative static paths or `https:` URLs with a dotted host name; credit links use `HttpsUrl` (ADR-0014). CSP in 4.3: `img-src 'self' https://images.unsplash.com` (hotlinked listing photos, 1.4b), `media-src 'self'` (self-hosted clips); no runtime Unsplash or Coverr API calls from browsers or the Worker. Since 1.4b, `checkMedia` fails any listing photo outside `MEDIA_IMAGE_HOSTS` (kept in step with `img-src`) and any local media outside `/media/<key>/` |
| Mock API or demo fixtures shipped to production | MSW and the seed plugin are dev/preview only: nothing in production code imports them, 1.4a grepped the build output (no `msw` or seed strings), and 1.6 gates the MSW boot (ADR-0015) |
| Stack traces or internals in error bodies | Strict RFC 9457 problem contract: only `type`, `title`, `status`, `detail`, `code` and per-code extensions (ADR-0014) |
| Display spoofing in names and notes (bidi overrides) | Text contracts reject control characters and bidi embeddings, overrides and isolates (ADR-0014) |
| Double-booking | Exclusion constraint + race test |
| Booking hijack (reschedule/cancel others) | ref code + email ownership check |
| Seed tenant defacement | Guests write only to sandboxes; seed rows change only through owner auth |
| Secret leakage | Wrangler secrets; `.dev.vars` and `.env*` denied in `.claude/settings.json` and the guard hook; secret scanning in CI (step 4.3) |
| PII retention | IP stored only as a daily-salted HMAC; messages, clients and bookings deleted with the sandbox after 24 hours; what is kept longer (62 days, `agent_events`) holds codes, counts and times only, never text, names, contact details, `err.message`, the IP hash or an ID that leads back to them, and its `conversation_key` and `trace_id` never appear in a token, an answer or a log line (ADR-0022); on a demo, a visible "please don't enter real personal details" notice wherever free text is stored or sent to an AI provider (1.13, ADR-0023; a test fails when a new text field has no decision) |
| One guest learns about another through the Insights totals | The endpoint takes only the window, derives the root tenant from the session, and returns totals by day: never a row, a booked time or a clock time of something a visitor did (ADR-0022) |
| Made-up or test traffic in the public numbers | Eval runs have their own tenant, set in the database and never by a request; a booking counts only with a signed slot token from a live conversation; Replay is counted apart (ADR-0022) |
| XSS via model output | Render markdown with a sanitizing renderer; no raw HTML; CSP headers (step 4.3) |
| Inline-script CSP bypass; attribute injection from stored preferences | The appearance script in `<head>` (1.5a, ADR-0012 revision 1.5) is the only inline script: under 1 KB, it reads `localStorage` and writes only allow-listed attribute values (anything else falls back to the defaults). The 4.3 CSP allows it by hash: `script-src 'self' 'sha256-ReAphmRCY7FGE1KoVRKQJN5rA5h//yLe9iEcdrYgct8='` (recorded in 1.5a; `head-script.test.ts` fails if the script changes without this line, and `check:bundle` checks the built `index.html`). Fonts and stylesheets are same-origin (`font-src 'self'`, `style-src 'self'`). **Correction (1.7):** client-rendered styles are set through the CSSOM, but the prerendered landing page (ADR-0017 "Revision 1.7") carries **inline `style` attributes** in its HTML: 11 at 1.7 (the `Logo` sizes and Base UI's visually hidden form inputs; `check:bundle` reports the count). `style-src 'self'` alone would block them (CSP3 `style-src-attr`), and hydration doesn't repair attributes. **Decision deferred to 4.3 (owner):** allow `style-src-attr 'unsafe-inline'` (recommended: attributes can't run script, and `script-src` stays hash-locked) or hash each attribute value with `'unsafe-hashes'` at build time. The prerender adds no inline script (no JSON-LD, no router scroll script) |

## Optional hardening (not in v1)

- Postgres RLS with `SET LOCAL app.tenant_id` per transaction (as defence in depth).
- Per-tenant allowed origins for the embeddable widget (planned in step 4.4).
