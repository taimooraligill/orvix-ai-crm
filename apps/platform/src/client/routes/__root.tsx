import type { QueryClient } from "@tanstack/react-query";
import { createRootRouteWithContext, lazyRouteComponent, Outlet } from "@tanstack/react-router";
import { RouteAnnouncer } from "../shell/announcer";

/** Router context (ADR-0017 §1): loaders read and prime TanStack Query through it. */
export interface RouterContext {
  queryClient: QueryClient;
}

export const Route = createRootRouteWithContext<RouterContext>()({
  component: Root,
  // Unknown paths outside /app and errors outside the workspace: agency chrome, loaded on demand.
  notFoundComponent: lazyRouteComponent(() => import("../shell/errors"), "AgencyNotFound"),
  errorComponent: lazyRouteComponent(() => import("../shell/errors"), "AgencyRouteError"),
});

function Root() {
  return (
    <>
      <Outlet />
      <RouteAnnouncer />
    </>
  );
}
