#!/usr/bin/env node
import { spawnSync } from "node:child_process";
// PostToolUse (Write | Edit | MultiEdit): format the touched file with the project's Biome, if installed.
// Fast and silent; never blocks. Does nothing until Biome exists (Phase 0, step 0.1).
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

let input = {};
try {
  input = JSON.parse(readFileSync(0, "utf8") || "{}");
} catch {
  process.exit(0);
}

const root = process.env.CLAUDE_PROJECT_DIR || process.cwd();
const file = String(input.tool_input?.file_path ?? "");
const biome = join(root, "node_modules", ".bin", "biome");

if (!file || !existsSync(file) || !existsSync(biome)) process.exit(0);
if (!/\.(m?[jt]sx?|c[jt]s|jsonc?|css)$/.test(file)) process.exit(0);

spawnSync(biome, ["format", "--write", "--no-errors-on-unmatched", file], {
  cwd: root,
  stdio: "ignore",
  timeout: 20000,
});
process.exit(0);
