import { defineConfig } from "vitest/config";

// Root Vitest config (replaces the deprecated vitest.workspace.ts since Vitest 3.2).
// Lets `pnpm vitest` run every package at once locally; CI runs each package's
// own `test` script through Turborepo so results are cached per package.
export default defineConfig({
  test: {
    projects: ["packages/*", "apps/*", "agency", "verticals/*"],
  },
});
