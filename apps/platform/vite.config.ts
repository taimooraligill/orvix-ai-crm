import { fileURLToPath } from "node:url";
import { cloudflare } from "@cloudflare/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import react from "@vitejs/plugin-react";
import { msw } from "msw/vite";
import { defineConfig } from "vite";
import { orvixPrerender } from "./plugins/prerender.ts";
import { loadThemeData, orvixTheme } from "./plugins/theme.ts";
import { verticalMedia } from "./plugins/vertical-media.ts";
import { VERTICAL_PACKAGES, verticalSeed } from "./plugins/vertical-seed.ts";

// The Worker's Vite environment gets a fixed name, so its build settings don't depend on the
// Worker's name in wrangler.jsonc (white-label copies rename it). PLAN 0.11, ADR-0001.
const WORKER_ENV = "worker";

export default defineConfig(({ command, isPreview }) => {
  // `vite` (dev) serves source: no route shells or 404.html exist (the build writes them), so dev
  // keeps the SPA fallback. Builds and `vite preview` use wrangler.jsonc's `404-page`
  // (ADR-0017 "Revision 1.7").
  const dev = command === "serve" && !isPreview;
  // `/__preview/*` pages and the six preset scopes exist only in dev and in `ORVIX_PREVIEW=1`
  // builds (ADR-0016, U6). An env var, not `--mode`: a custom mode changes NODE_ENV through the
  // Cloudflare plugin (0.11).
  const preview = command === "serve" || process.env.ORVIX_PREVIEW === "1";
  // Brand data, generated once (tsx) and shared by the theme modules and the build-time prerender.
  const theme = loadThemeData(preview);
  // ADR-0018 D4: the chat composer only where MSW answers it, until 3.6 flips this for production.
  const chatComposer = preview;
  // ADR-0011 "Client (1.9b)": the workspace's realtime socket only where MSW answers it, until 2.13
  // adds `/api/realtime` and flips this for production (a missing route would be retried forever).
  const realtime = preview;
  const defines = {
    __ORVIX_PREVIEW__: JSON.stringify(preview),
    __ORVIX_CHAT_COMPOSER__: JSON.stringify(chatComposer),
    __ORVIX_REALTIME__: JSON.stringify(realtime),
  };
  return {
    define: defines,
    plugins: [
      // File-based routes with automatic code splitting (ADR-0017 U1). It must run before react().
      // The generated route tree is committed; CI fails if a build changes it.
      tanstackRouter({
        target: "react",
        autoCodeSplitting: true,
        routesDirectory: fileURLToPath(new URL("./src/client/routes", import.meta.url)),
        generatedRouteTree: fileURLToPath(
          new URL("./src/client/routeTree.gen.ts", import.meta.url),
        ),
        quoteStyle: "double",
        semicolons: true,
      }),
      react(),
      tailwindcss(),
      orvixTheme({ data: theme }),
      cloudflare({
        viteEnvironment: { name: WORKER_ENV },
        ...(dev
          ? {
              // A partial, deep-merged into wrangler.jsonc (arrays would be concatenated).
              config: { assets: { not_found_handling: "single-page-application" } },
            }
          : {}),
      }),
      verticalSeed(VERTICAL_PACKAGES),
      verticalMedia(VERTICAL_PACKAGES),
      // MSW's service worker (ADR-0017 U3): `worker-only` (no virtual module), and the plugin exists
      // only in dev and preview builds, so production can't emit mockServiceWorker.js.
      ...(preview ? [msw({ mode: "worker-only" })] : []),
      // `/` prerendered into index.html, plus the route shells and 404.html (ADR-0017 "Revision 1.7").
      orvixPrerender({ data: theme, preview, defines }),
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
  };
});
