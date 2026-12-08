# Environment variables

> **Names only.** Values never go in the repo, the docs, or the chat.
> - **Secrets:** stored locally in the git-ignored local secrets file (template: `.dev.vars.example`). In production, the **owner** runs `wrangler secret put NAME` in their own terminal.
> - **Vars** (non-secret config): the `vars` block of `apps/platform/wrangler.jsonc` (created in 0.4).
> - Model IDs live only here and in config, never hard-coded (`CLAUDE.md`). Verified values are in `docs/free-tier-ledger.md`.
> - Add each new variable here **before** it's used, in the step that introduces it.

| Name | Kind | Used by | Introduced in | Value / format |
|---|---|---|---|---|
| `GEMINI_API_KEY` | secret | `packages/ai` provider router (Google) | 0.3 (key), 0.8 (code) | AI Studio key from an unbilled project |
| `GROQ_API_KEY` | secret | `packages/ai` provider router (Groq) | 0.3 (key), 0.8 (code) | Groq console key |
| `LLM_CHAIN` | var | provider router (3.1) | 0.3 (decided), 3.1 (code) | ordered `provider:modelId` list, comma-separated. Default (revised 2026-12-07, U4 override, ADR-0009): `google:gemini-3.5-flash-lite,google:gemini-3.8-flash,groq:openai/gpt-oss-120b,groq:openai/gpt-oss-20b,workers-ai:@cf/zai-org/glm-4.7-flash` |
| `LLM_CHAIN_GEO_RESTRICTED` | var | provider router, for visitors whose `request.cf.country` is in the EEA, CH, or GB (R2) | 0.3 (decided), 3.1 (code) | same format, **no Gemini**. Default: `groq:openai/gpt-oss-120b,groq:openai/gpt-oss-20b,workers-ai:@cf/zai-org/glm-4.7-flash` |
| `LLM_TTFT_TIMEOUT_MS` | var | provider router | 3.1 | integer ms; default `4000`. Used for `timeout.firstChunkMs`; the router backstop is this value + 1,500 ms (0.8). 3.1 adds a longer value for Workers AI and post-tool steps |
| `TOOL_APPROVAL_SECRET` | secret | AI SDK `experimental_toolApprovalSecret` (U2): HMAC-signs tool-approval requests so a client can't forge or edit an approval. It doesn't stop replay, so mutating tools stay idempotent | 0.8 (spike Worker only), 3.5 (production) | at least 32 high-entropy characters, e.g. `openssl rand -base64 32`; the owner uploads it from their own terminal. Every instance needs the same value; rotating it invalidates pending approvals |
| `BETTER_AUTH_SECRET` | secret | Better Auth (cookie signing and encryption) | 0.6 (spike Worker only), 2.9 (production) | at least 32 high-entropy characters, e.g. `openssl rand -base64 32`; the owner uploads it from their own terminal (see the header). Rotation: `BETTER_AUTH_SECRETS` with the `secrets` option (Better Auth docs) |
| `BETTER_AUTH_URL` | var | Better Auth `baseURL` | 0.6 (spike), 2.9 (production) | the app's public origin, e.g. `https://orvix-ai-crm.taimoorali.workers.dev` |

When every entry in the chain fails, the router serves **Replay** (always labelled; ADR-0006).

**Local tooling (owner's shell only; never Worker secrets, never committed).** Used by the 1.4b media scripts, run on the owner's machine. Values are never printed or written to files in the repo.

| Name | Used by | Introduced in | Notes |
|---|---|---|---|
| `UNSPLASH_ACCESS_KEY` | 1.4b photo search and `download_location` pings (Unsplash API, `Authorization: Client-ID …`) | 1.4b (owner set it 2026-12-08) | Demo app; listing photos are hotlinked, so browsers never need the key |
| `COVERR_API_KEY` | 1.4b clip search, download and download-stat calls (Coverr REST API) | 1.4b (owner set it 2026-12-08) | Demo tier; header vs query auth is confirmed on the first call (ledger) |

**Planned (each is added in its own step, not before).** As of 0.12 the production Worker has no secrets and no bindings beyond static assets; the spike Workers that held spike-only values were deleted.
- Hyperdrive bindings `HYPERDRIVE` (cached) and `HYPERDRIVE_CACHE_DISABLED` (2.1; ADR-0002). The configs are created by the owner in the dashboard.
- `NEON_API_KEY` for branch scripts and CI (2.1/2.7). It's a GitHub Actions secret, set by the owner.
- Slot-token HMAC secret (2.5).
- GitHub OAuth client ID and secret (2.9).
- The `TenantHub` Durable Object binding (2.13; ADR-0011).
- The Workers AI binding (3.1 router via `createAI`, 3.2 embeddings) and the `ChatAgentDO` Durable Object binding (3.5; ADR-0010).
- `EMBEDDING_MODEL` (var, 3.2): the name is owner-approved (2026-12-07), value `@cf/baai/bge-m3` (ADR-0004).
- Rate Limiting bindings, the Turnstile secret and the daily IP-hash salt (3.8).
- Binding names not given here are chosen in their steps.
