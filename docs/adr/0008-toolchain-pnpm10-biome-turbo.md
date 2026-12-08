# ADR-0008: Toolchain — Node 22, pnpm 10 (pinned, supply-chain hardened), Biome v2, Turborepo, TypeScript 7, JIT packages

- **Status:** Accepted (revised in step 0.2 and step 1.2; notes from 0.4 and 0.11 below)
- **Date:** 2026-12-06
- **Plan step:** 0.1, 0.2, 0.4, 0.11, 1.2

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
- **TypeScript 7.0.2** (the native compiler), chosen in step 0.2 after a compatibility test (see "Revision: step 0.2").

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

## Revision: step 0.2 (2026-12-06), TypeScript line, catalogs, JIT packages

**Context.** npm `latest` for TypeScript is 7.0.2, the native Go compiler, released 2026-07-08. It supports `tsc -b`, project references, and incremental builds, but it no longer exports the classic JS compiler API, which tools like typescript-eslint and ts-morph depend on. A compatibility package, `@typescript/typescript6` (npm 6.0.2), exists for that case. The owner's rule: use 7.0.2 if Vite, Vitest, `wrangler types`, and drizzle-kit all work cleanly without the old API; otherwise use 6.0.x (latest 6.0.3).

**Compatibility test** (throwaway project in the session scratch folder, outside the repo, with the repo's pnpm settings including `minimumReleaseAge`):
| Check | Result |
|---|---|
| `pnpm install`: typescript 7.0.2, vite 8.4.1, vitest 5.1.2, wrangler 4.171.0, `@cloudflare/vite-plugin` 1.72.0, drizzle-kit 0.31.11, drizzle-orm 0.45.4, tsx 4.23.15, `@types/node` 22.20.7 | OK. No peer warnings, and none of these packages declares a `typescript` peer dependency. Only `esbuild` and `workerd` ran build scripts (both allowlisted). |
| `tsc -b` with `noEmit` on a JIT package and on a Worker app importing it | OK. Negative tests caught type errors in the package itself (`TS2322`) and across the JIT import (`TS2345`). |
| `vitest run`, per package and via the root `test.projects` | OK |
| `wrangler types`, then `tsc -b` using the generated `worker-configuration.d.ts` | OK |
| `vite build` with `@cloudflare/vite-plugin` 1.72.0 | OK |
| `drizzle-kit generate` (pg schema in `.ts`, no DB) | OK (migration SQL written) |
| `tsx scripts/jit.ts` importing a JIT `.ts` package on Node 22.14 | OK |
| Scan of these tools' shipped JS for `require/import("typescript")` | No imports found |

**Decision.**
- **TypeScript 7.0.2.** The `tsc --noEmit` fallback isn't needed, because `tsc -b` works with `noEmit`.
- **pnpm catalogs** hold the shared versions: `typescript` 7.0.2, `vitest` 5.1.2, and `@types/node` 22.20.7 (the 22.x line, matching Node 22).
- **Just-in-time internal packages:** `exports` points at `./src/index.ts`, with no build step and no emitted `.d.ts`. `noEmit: true` lives in `tsconfig.base.json`.
- **Ambient types:** `core`, `contracts`, `ai`, and `ui` set `"types": []`, so Node globals fail type-checking there. A negative test confirmed `process` gives `TS2591` in `core`. `db`, `config`, and `evals` get `@types/node`.
- **Vitest:** a root `vitest.config.ts` with `test.projects` (`vitest.workspace.ts` has been deprecated since 3.2). Turborepo still runs each package's own `test`, so caching is per package.
- **Standalone Node scripts** (`scripts/`, the eval runners) run through **tsx**, so Node 22.14 imports the `.ts` internal packages cleanly. tsx is added when the first script lands (it landed earlier than planned, in 0.11; see "Notes from later steps").
- **Step 0.4** pins `@cloudflare/vite-plugin` **v1**, because Wrangler can't deploy builds from the v2 beta ([v2 beta docs](https://developers.cloudflare.com/workers/vite-plugin/v2-beta/), checked 2026-12-06).

**Alternatives considered.**
| Option | Why not |
|---|---|
| TypeScript 6.0.3 | Every compatibility check passed on 7.0.2, so the owner's rule selects 7 |
| Emitting `.d.ts` with composite project references | Extra build ordering and artifacts for packages that are never published; the JIT pattern is documented by Turborepo |
| A `typescript` version in every package.json | Versions drift between packages; catalogs keep one source |

**Consequences.**
- Any future tool that needs the TypeScript JS API must be checked before adoption. If one does, alias `@typescript/typescript6` for that tool only.
- The internal packages can't be published to npm as they are; that isn't needed.

**Verification (step 0.2).**
- `pnpm verify`: Biome clean; Turborepo **14 successful, 14 total** (7 packages × `typecheck` + `test`).
- A second run was fully cached (14 of 14).
- `pnpm verify:fast` exits 0.
- Root `vitest run`: 7 test files and 7 tests passed.

## Notes from later steps (recorded at the Phase 0 gate, 0.12)

- **Step 0.4:** `vite` joined the pnpm catalog (8.4.1), next to `typescript` 7.0.2, `vitest` 5.1.2 and `@types/node` 22.20.7.
- **Step 0.11:** **tsx 4.23.15** (published 2026-09-20, inside the 2-day rule) was added to `apps/platform` as the runner for `scripts/check-bundle-size.ts` (`pnpm check:bundle`). Node's native `.ts` execution was rejected: Node 22.14 needs `--experimental-strip-types` and prints a warning, while CI's Node 22.23 runs it unflagged, so local and CI would differ.
- **Step 0.8 (spike branch only):** `agents` pulls in `core-js-pure`, whose postinstall is only a funding banner. It is denied with `allowBuilds: { core-js-pure: false }`, so `strictDepBuilds` stays on. `main` needs the same entry when 3.1 adds `agents` (PLAN 3.1).

## Revision: step 1.2 (2026-12-08), package boundaries, new workspace packages, catalog additions (owner-approved U3)

**Context.** Step 1.2 adds the first cross-package imports (`config → contracts`, `verticals/* → config`, `agency → config`). PLAN 1.3 asked for a boundary check when that happened. Two kinds of violation matter:
- the wrong direction (for example `core` importing anything)
- a relative import that reaches into another package's `src`, which TypeScript and pnpm don't catch

Turborepo 2.11.13 ships an experimental `turbo boundaries` command ([reference](https://turborepo.dev/docs/reference/boundaries)) with tag rules (`boundaries.tags.<tag>.dependencies.allow`; the installed `schema.json` says an omitted `allow` permits every tag).

**Decision.**
- **Boundary check:**
  - `pnpm verify` runs `biome check . && turbo boundaries && turbo run typecheck test`.
  - Every workspace package has a package-level `turbo.json` (`"extends": ["//"]`, one tag).
  - The root `turbo.json` encodes `docs/architecture.md`.
  - **Allow lists are transitive:** turbo checks a package's whole dependency closure, so a vertical's list includes `contracts`, which it reaches through `config`.
  - `ui` has no rule yet (its dependencies are decided in 1.5).
- **Workspace:** the globs gain `agency` and `verticals/*`. The root Vitest `test.projects` includes them.
- **pnpm catalog additions** (2-day rule checked 2026-12-08):

  | Package | Version | Published | Used by | Notes |
  |---|---|---|---|---|
  | `zod` | 4.6.7 | 2026-10-12 | contracts, config | |
  | `fast-check` | 4.11.0 | 2026-11-21 | config (dev) | its `pure-rand` 8.4.2 is from 2026-07-10 |
  | `tsx` | 4.23.15 | — | platform and config | moved into the catalog |

  No new build scripts.
- **Root script:** `white-label:validate` is `pnpm --filter @orvix-ai-crm/config run white-label:validate`. It's a `pnpm --filter` call, like `deploy:platform`, because it takes an argument. Exit codes pass through `pnpm` unchanged.

**Alternatives considered.**
| Option | Why not |
|---|---|
| A Vitest test over each package's declared dependencies | Doesn't catch a relative import into another package's `src`; kept as the fallback if `turbo boundaries` changes |
| dependency-cruiser or an ESLint import plugin | A new dependency for what turbo already does |
| Biome `noRestrictedImports` per package | A nested config per package, and no transitive view |

**Consequences.** `turbo boundaries` is experimental. The pinned turbo version protects us, and if a turbo upgrade changes its config, `pnpm verify` fails loudly rather than passing silently.

**Verification (step 1.2).**
- `turbo boundaries`: "Checked 48 files in 10 packages, no issues found".
- Probe, reverted afterwards: `core` importing `@orvix-ai-crm/contracts` without declaring it, plus a vertical file importing `../../packages/contracts/src/enums`. Both were reported (`cannot import package … because it is not a …` and `import … leaves the package`), and turbo exited 1.
- The first rule set also failed correctly on the transitive `vertical → config → contracts` path before `contracts` was added to the allow list.
- `pnpm verify`: Biome 98 files clean, boundaries clean, turbo **21/21**.
