#!/usr/bin/env node
import { spawnSync } from "node:child_process";
// Stop hook: if there are uncommitted changes and the project defines `verify:fast`,
// run it. On failure, exit 2 so Claude sees the errors and must address them.
// No-ops until package.json + node_modules exist. Never loops (respects stop_hook_active).
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

let input = {};
try {
  input = JSON.parse(readFileSync(0, "utf8") || "{}");
} catch {
  process.exit(0);
}
if (input.stop_hook_active) process.exit(0);

const root = process.env.CLAUDE_PROJECT_DIR || process.cwd();
const pkgPath = join(root, "package.json");
if (!existsSync(pkgPath) || !existsSync(join(root, "node_modules"))) process.exit(0);

let pkg = {};
try {
  pkg = JSON.parse(readFileSync(pkgPath, "utf8"));
} catch {
  process.exit(0);
}
if (!pkg.scripts?.["verify:fast"]) process.exit(0);

const status = spawnSync("git", ["status", "--porcelain"], { cwd: root, encoding: "utf8" });
if (status.status !== 0 || !status.stdout.trim()) process.exit(0);

const run = spawnSync("pnpm", ["-s", "verify:fast"], {
  cwd: root,
  encoding: "utf8",
  timeout: 170000,
});
if (run.status === 0) process.exit(0);

const out = `${run.stdout ?? ""}\n${run.stderr ?? ""}`.trim().split("\n").slice(-60).join("\n");
process.stderr.write(
  `[stop-verify] \`pnpm verify:fast\` failed (exit ${run.status ?? "timeout"}). Fix or report honestly before stopping:\n${out}\n`,
);
process.exit(2);
