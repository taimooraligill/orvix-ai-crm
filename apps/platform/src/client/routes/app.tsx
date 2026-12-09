import { createFileRoute, retainSearchParams } from "@tanstack/react-router";
import { meQuery } from "../api/client";
import { WorkspaceLoadError, WorkspaceNotFound } from "../shell/errors";
import { parseWorkspaceSearch } from "../shell/search";
import { WorkspaceLayout } from "../shell/workspace";

/**
 * `/app`: the workspace (ADR-0017 §2–3). The brand comes from the session (`/api/me`), never from
 * the URL. `?panel=` (and, in preview builds, `?preset=` / `?dir=`) survive navigation between pages.
 */
export const Route = createFileRoute("/app")({
  validateSearch: (raw: Record<string, unknown>) =>
    parseWorkspaceSearch(raw, { preview: __ORVIX_PREVIEW__ }),
  search: { middlewares: [retainSearchParams(["panel", "preset", "dir"])] },
  loader: ({ context }) => context.queryClient.ensureQueryData(meQuery),
  component: WorkspaceLayout,
  notFoundComponent: WorkspaceNotFound,
  errorComponent: WorkspaceLoadError,
});
