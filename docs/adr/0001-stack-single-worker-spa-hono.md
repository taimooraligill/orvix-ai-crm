# ADR-0001: One Cloudflare Worker running a Vite React SPA and a Hono API

- **Status:** Accepted (pending verification in steps 0.4, 0.8 and 0.11)
- **Date:** 2026-12-06
- **Plan step:** 0.0

## Context
The stack must be $0 with no card, work as a white-label template, and give a low-latency streaming UI. Workers Free allows **10 ms of CPU per invocation** and bundle limits. As of 2026-12-06, the docs say 64 MiB uncompressed, 1 s startup, and **no compressed limit**. We keep **3 MiB compressed as our own performance budget** (owner decision R3), checked in 0.11.

## Decision
Use React 19 + Vite + TanStack Router as an SPA, with a prerendered landing page, and a Hono API in **one Worker** using Static Assets, built with `@cloudflare/vite-plugin`. Use the Vercel AI SDK for streaming and tools.

## Alternatives considered
| Option | Why not |
|---|---|
| Next.js via OpenNext | Bundle often exceeds the Free size limit; SSR CPU per request; heavier framework coupling |
| TanStack Start | SSR on every request eats the 10 ms budget; thinner Workers track record. Revisit for v2 |
| Cloudflare Pages + Functions | Legacy path; Workers + Static Assets is the current recommendation |

## Consequences
- **Positive:** smallest bundle, no SSR CPU, and Hono is portable across hosts (Node, Bun, Vercel). Typed RPC through `hono/client`.
- **Negative:** SEO relies on a prerendered landing page; app routes are client-rendered (acceptable, since admin pages aren't indexed).

## Verification
- 0.4: hello Worker deployed.
- 0.8: AI SDK streaming with tools works on Workers. Record the exact working SDK API names here.
- 0.11: bundle size measured.
