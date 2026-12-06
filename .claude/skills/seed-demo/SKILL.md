---
name: seed-demo
description: Seed or reset a vertical's demo tenant (services, resources, availability, catalog, docs, leads, bookings, and optionally embeddings) on a Neon branch. Use when demo data needs creating, refreshing, or resetting.
---

# /seed-demo

**Status:** stub. `scripts/seed.ts` is created in PLAN step 2.8, and `--embed` in step 3.2. If a command is missing, **stop and tell the owner**.

## Arguments
`<vertical-key>` (default `real-estate`), plus the optional flags `--reset` and `--embed`.

## Steps
1. Confirm the target DB branch with the owner (never seed `main` without explicit approval).
2. Validate first: `pnpm white-label:validate <key>`.
3. Run `pnpm seed --vertical <key> [--reset] [--embed]`. This needs approval under the settings `ask` rules.
4. Report the row counts per table and compare them with the fixture counts.
5. With `--embed`: confirm that every chunk has a 1024-d vector and that `embedding_model` is set.
6. Never print connection strings or secrets.
