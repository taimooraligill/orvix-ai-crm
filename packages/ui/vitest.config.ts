import { readdirSync, readFileSync } from "node:fs";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { playwright } from "@vitest/browser-playwright";
import { defineConfig } from "vitest/config";

/**
 * Every third-party module the sources import, pre-bundled up front: otherwise a cold run (CI)
 * discovers them mid-run, re-optimises and reloads the page, failing the first test file.
 */
function thirdPartyImports(): string[] {
  const src = new URL("./src/", import.meta.url);
  const found = new Set(["react/jsx-runtime", "react/jsx-dev-runtime", "react-dom/client"]);
  for (const file of readdirSync(src, { recursive: true, encoding: "utf8" })) {
    if (!/\.tsx?$/.test(file)) continue;
    for (const m of readFileSync(new URL(file, src), "utf8").matchAll(/from "([^".][^"]*)"/g)) {
      const id = m[1] as string;
      if (!/^(node:|vitest|@orvix-ai-crm\/)/.test(id)) found.add(id);
    }
  }
  return [...found].sort();
}

// Two projects (ADR-0016): `node` for pure functions, guards and font metrics; `browser` for
// cascade, focus, motion and rendered-contrast facts that only a real browser computes.
export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: "node",
          include: ["src/**/*.test.ts"],
          exclude: ["src/**/*.browser.test.{ts,tsx}"],
          environment: "node",
        },
      },
      {
        plugins: [react(), tailwindcss()],
        optimizeDeps: { include: thirdPartyImports() },
        test: {
          name: "browser",
          include: ["src/**/*.browser.test.{ts,tsx}"],
          browser: {
            enabled: true,
            headless: true,
            provider: playwright(),
            instances: [{ browser: "chromium" }],
            screenshotFailures: false,
          },
        },
      },
    ],
  },
});
