import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createRouter, type RouterHistory, RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { shouldRetry } from "./api/client";
import { routeTree } from "./routeTree.gen";
import { RootErrorBoundary } from "./shell/root-error";

/**
 * TanStack Router + Query (ADR-0017 §1, §7): file routes with automatic code splitting, scroll
 * restoration (the page scrolls as a whole), chunks preloaded on hover or focus, and loaders that
 * prime Query's cache (so `defaultPreloadStaleTime: 0` leaves freshness to Query).
 *
 * One factory for both sides (ADR-0017 "Revision 1.7"): the browser passes no history (the router
 * uses the address bar); the build-time prerender passes a memory history at `/`, because on Node
 * the router takes its server path and has no history of its own.
 *
 * `markHydrating` tells the browser router that `#root` holds that server render: TanStack's own
 * hydration does the same (`router.ssr`), so the client tree takes the server's shape (no extra
 * Suspense boundary around the matches) and React can adopt the markup.
 */
export function createAppRouter(history?: RouterHistory, prerender = false) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: shouldRetry, staleTime: 30_000, refetchOnWindowFocus: false },
    },
  });
  return createRouter({
    routeTree,
    context: { queryClient },
    // On a server the router renders an inline restore script for this option; the prerender
    // leaves it out (one inline script, the CSP hash), and the browser router restores scroll.
    scrollRestoration: !prerender,
    defaultPreload: "intent",
    defaultPreloadStaleTime: 0,
    ...(history ? { history } : {}),
  });
}

export type AppRouter = ReturnType<typeof createAppRouter>;

export function markHydrating(router: AppRouter): void {
  router.ssr = { manifest: undefined };
}

declare module "@tanstack/react-router" {
  interface Register {
    router: AppRouter;
  }
}

export function App({ router }: { router: AppRouter }) {
  return (
    <StrictMode>
      <RootErrorBoundary>
        <QueryClientProvider client={router.options.context.queryClient}>
          <RouterProvider router={router} />
        </QueryClientProvider>
      </RootErrorBoundary>
    </StrictMode>
  );
}
