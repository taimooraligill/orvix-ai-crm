import { cloudflare } from "@cloudflare/vite-plugin";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { MOCK_VERTICAL_PACKAGES, verticalSeed } from "./plugins/vertical-seed.ts";

// The Worker's Vite environment gets a fixed name, so its build settings don't depend on the
// Worker's name in wrangler.jsonc (white-label copies rename it). PLAN 0.11, ADR-0001.
const WORKER_ENV = "worker";

export default defineConfig({
  plugins: [
    react(),
    cloudflare({ viteEnvironment: { name: WORKER_ENV } }),
    verticalSeed(MOCK_VERTICAL_PACKAGES),
  ],
  environments: {
    [WORKER_ENV]: {
      build: {
        // The plugin builds the Worker as an unminified ssr environment by default. Spike F
        // (0.11): minifying cut gzip 42% and Cloudflare startup 45% on the full stack, and
        // keepNames keeps tail / Workers Logs stack traces readable (function names stay
        // correct; source maps still upload because observability is on) for +5% gzip.
        // The client keeps Vite's default minifier.
        minify: true,
        rolldownOptions: {
          output: { minify: { compress: true, mangle: { keepNames: true }, codegen: true } },
        },
      },
    },
  },
});
