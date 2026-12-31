import { defineConfig } from "@playwright/test";
import { CHROMIUM } from "./src/browser";

/**
 * Started by `src/run.ts`, which builds and serves both versions first (ADR-0024). Nothing is tried
 * again here: a stuck picture is drawn again by `draw.ts`, which says so.
 */
export default defineConfig({
  testDir: "tests",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  workers: Number(process.env.ORVIX_WORKERS ?? 3),
  timeout: 240_000,
  outputDir: process.env.ORVIX_OUT ?? "test-results",
  // The name of a picture is the name of its file; the approved ones lie in the run's folder.
  snapshotPathTemplate: `${process.env.ORVIX_BEFORE ?? "none"}/{arg}{ext}`,
  updateSnapshots: "none",
  reporter: [
    ["dot"],
    ["json", { outputFile: process.env.ORVIX_REPORT ?? "test-results/all.json" }],
  ],
  use: { browserName: "chromium", launchOptions: CHROMIUM },
  projects: [
    { name: "pictures", testMatch: "pictures.spec.ts" },
    { name: "checks", testMatch: ["links.spec.ts", "notice.spec.ts", "showings.spec.ts"] },
    { name: "text", testMatch: "text.spec.ts" },
    {
      // Chrome's own "Large" (Settings, Appearance): it moves breakpoints in rem too.
      name: "text-large",
      testMatch: "text.spec.ts",
      use: {
        launchOptions: {
          ...CHROMIUM,
          args: [...CHROMIUM.args, "--blink-settings=defaultFontSize=20"],
        },
      },
    },
    { name: "sweep", testMatch: "sweep.spec.ts" },
    { name: "alike", testMatch: "alike.spec.ts" },
  ],
});
