import { createMemoryHistory } from "@tanstack/react-router";
import { prerender } from "react-dom/static";
import { App, createAppRouter } from "./router";

/**
 * Build-time entry (ADR-0017 "Revision 1.7", D1), bundled for Node by `plugins/prerender.ts` and
 * never shipped to browsers. Renders `/` on a memory history once its route chunk and loaders have
 * resolved (`router.load()`), the same state the client reaches before `hydrateRoot`.
 */
export interface PrerenderResult {
  /** The markup for `#root`. */
  html: string;
  /** Every static path of the route tree (no `$` parameter, no splat) other than `/`. */
  shellPaths: string[];
}

export async function prerenderLanding(): Promise<PrerenderResult> {
  const router = createAppRouter(createMemoryHistory({ initialEntries: ["/"] }), true);
  await router.load();
  // Any error thrown while rendering (for example a component reading `document`) fails the build.
  const errors: unknown[] = [];
  const { prelude } = await prerender(<App router={router} />, {
    onError: (error) => {
      errors.push(error);
    },
  });
  if (errors.length > 0) {
    throw new AggregateError(errors, `prerender of / failed: ${String(errors[0])}`);
  }
  const html = await new Response(prelude).text();
  const shellPaths = [
    ...new Set(
      Object.keys(router.routesByPath)
        .filter((path) => path !== "/" && !path.includes("$"))
        .map((path) => (path.length > 1 && path.endsWith("/") ? path.slice(0, -1) : path)),
    ),
  ].sort();
  return { html, shellPaths };
}
