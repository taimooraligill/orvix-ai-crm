import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createRouter, RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { shouldRetry } from "./api/client";
import { routeTree } from "./routeTree.gen";
import { RootErrorBoundary } from "./shell/root-error";

/**
 * TanStack Router + Query (ADR-0017 §1, §7): file routes with automatic code splitting, scroll
 * restoration (the page scrolls as a whole), chunks preloaded on hover or focus, and loaders that
 * prime Query's cache (so `defaultPreloadStaleTime: 0` leaves freshness to Query).
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: shouldRetry, staleTime: 30_000, refetchOnWindowFocus: false },
  },
});

export const router = createRouter({
  routeTree,
  context: { queryClient },
  scrollRestoration: true,
  defaultPreload: "intent",
  defaultPreloadStaleTime: 0,
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

export function App() {
  return (
    <StrictMode>
      <RootErrorBoundary>
        <QueryClientProvider client={queryClient}>
          <RouterProvider router={router} />
        </QueryClientProvider>
      </RootErrorBoundary>
    </StrictMode>
  );
}
