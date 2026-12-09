import { defineConfig } from "vitest/config";
import { VERTICAL_PACKAGES, verticalSeed } from "./plugins/vertical-seed.ts";

// Separate from vite.config.ts so unit tests don't boot the Cloudflare plugin / workerd.
export default defineConfig({
  plugins: [verticalSeed(VERTICAL_PACKAGES)],
  test: {
    include: ["src/**/*.test.ts", "plugins/**/*.test.ts"],
  },
});
