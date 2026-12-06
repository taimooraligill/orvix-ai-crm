# ADR-0008: Toolchain — Node 22, pnpm 10 (pinned, supply-chain hardened), Biome v2, Turborepo

- **Status:** Accepted
- **Date:** 2026-12-06
- **Plan step:** 0.1

## Context
The monorepo needs a reproducible, $0 toolchain on the owner's existing machine: Node v22.14, with no pnpm installed and no changes to global CLIs if avoidable. Facts checked on 2026-12-06:
- Node.js stopped bundling Corepack from v25 onward. Node 22 and 24 still ship it ([Node TSC vote](https://socket.dev/blog/node-js-tsc-votes-to-stop-distributing-corepack), [Node v25.0.0](https://nodejs.org/blog/release/v25.0.0)).
- npm `latest` for pnpm is **12.26.0**, a native (Rust) binary. Node 22.14's bundled Corepack **0.31.0** fails to launch it, with `Cannot find module …/pnpm/12.26.0/bin/pnpm.cjs` (observed locally). `latest-10` is **10.34.9**.
- pnpm 10.x settings, from [pnpm.io/10.x/settings](https://pnpm.io/10.x/settings):
  - Dependency lifecycle scripts are blocked by default.
  - `allowBuilds` (10.26+) replaces `onlyBuiltDependencies`.
  - `strictDepBuilds` (10.3+) defaults to false.
  - `minimumReleaseAge` (10.16+) is in minutes and defaults to 0.
- Biome v2 supports monorepos natively: a root config with `"root": true`, and nested configs with `"extends": "//"` ([Biome big projects](https://biomejs.dev/guides/big-projects)). Biome 2.6 deprecates `rules.recommended` in favour of `rules.preset` (its `biome migrate` output), and it formats Markdown.
- Turborepo guidance: task logic lives in the packages, and the root delegates to `turbo run` ([turborepo.dev](https://turborepo.dev/llms-full.txt)).

## Decision
- **Node 22** (`.nvmrc` = `22`, `engines.node` = `>=22.14`). The owner declined Node 24 to keep the local setup friction-free.
- **pnpm 10.34.9**, pinned exactly with its sha512 in `packageManager` (written by `corepack use`). Corepack is only the bootstrap; pnpm 10 then manages its own version from that field.
- **Supply chain** (`pnpm-workspace.yaml`):
  - `allowBuilds: { esbuild: true, workerd: true }`; add other entries deliberately.
  - `strictDepBuilds: true`.
  - `minimumReleaseAge: 2880` (2 days; the owner asked for a modest 2–3 days so patches aren't blocked for long).
- **Biome 2.6.10**: one root `biome.json` (`"root": true`, VCS ignore file, `preset: "recommended"`). Markdown is excluded, so docs and skill front matter are never reformatted. `noUndeclaredEnvVars` is turned off only for `.claude/hooks/**`, because `CLAUDE_PROJECT_DIR` is a Claude Code variable, not a turbo task input.
- **Turborepo 2.11.13**: `build`, `typecheck` and `test` tasks with `^` dependencies. The root scripts only call Biome or `turbo run`.
- **TypeScript** is deferred to step 0.2 (npm `latest` is 7.0.2; its compatibility must be checked first).

## Alternatives considered
| Option | Why not |
|---|---|
| pnpm 12.26.0 | Needs a global Corepack upgrade (`corepack@0.37.0`) on Node 22; the owner chose no global-CLI changes. It can be revisited with approval. |
| Node 24 LTS | The owner preferred to keep their current Node 22.14 environment |
| Biome formatting Markdown | Would reformat every doc and insert a blank line inside the skill YAML front matter; risk for little value |
| `onlyBuiltDependencies` | Deprecated in 10.26 in favour of `allowBuilds` |
| `minimumReleaseAge` of 1+ week | Blocks fresh security patches for too long |

## Consequences
- Installs are reproducible and hash-verified.
- New dependencies with build scripts fail the install until someone reviews them and lists them in `allowBuilds`.
- Versions published less than 2 days ago can't be installed. Example: turbo 2.11.14, published 2026-12-06, was skipped and 2.11.13 pinned instead.
- pnpm 10 may reach end of life around 2027-04-30. That date comes from a third-party tracker and is unverified. Plan a reviewed move to pnpm 12 before then (Corepack upgrade or pnpm's standalone installer).

## Verification
- Step 0.1, 2026-12-06: `corepack enable && pnpm -v && pnpm install && pnpm biome check .` gave pnpm `10.34.9`; "Lockfile is up to date"; Biome "Checked 9 files … No fixes applied", exit 0.
- `pnpm lint|typecheck|test|verify|verify:fast` all exit 0. No packages exist yet, so the turbo tasks run 0 tasks.
