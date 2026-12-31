import { defineConfig } from "vitest/config";

/** The rules only: no browser, no build and no network. The pictures run with `pnpm e2e:visual`. */
export default defineConfig({ test: { include: ["src/**/*.test.ts"], environment: "node" } });
