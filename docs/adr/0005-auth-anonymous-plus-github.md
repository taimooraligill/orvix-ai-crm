# ADR-0005: Better Auth with anonymous guests and owner GitHub OAuth, no passwords

- **Status:** Accepted (pending verification in step 0.6)
- **Date:** 2026-12-06
- **Plan step:** 0.6, 2.9

## Context
- The public demo must have no signup wall.
- The owner needs admin access.
- Workers Free allows 10 ms of CPU per request, and JS password hashing such as scrypt can exceed it.

## Decision
Use Better Auth with the Drizzle adapter:
- The **anonymous plugin** creates guest sessions; each maps lazily to a sandbox tenant.
- **GitHub OAuth** for the owner, with membership `role=owner` on the seed tenants.
- No email/password.

## Alternatives considered
| Option | Why not |
|---|---|
| Email/password | CPU-limit risk on Free; adds credential storage |
| Magic link | Needs an email provider (another free tier); deferred |
| Auth.js | Comparable; Better Auth has first-class anonymous sessions and Drizzle support |

## Consequences
Paid client deployments can add password or SSO plugins on Workers Paid (higher CPU limit).

## Verification
Step 0.6: p95 CPU time for creating and reading an anonymous session is under 10 ms over 20 requests (`wrangler tail`).
