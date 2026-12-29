import type { InsightsWindow } from "@orvix-ai-crm/contracts";
import { StatusBadge } from "@orvix-ai-crm/ui";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useCallback } from "react";
import { InsightsScreen } from "../../insights/screen";
import { type InsightsSearch, parseInsightsSearch } from "../../insights/search";
import { WorkspaceRouteError } from "../../shell/errors";
import { WorkspaceHeader } from "../../shell/page";
import type { WorkspaceSearch } from "../../shell/search";
import { useWorkspace } from "../../shell/workspace";

/**
 * `/app/insights` (1.12; ADR-0022): the page's one choice, 7 or 30 days, is in the link
 * (`?window=30d`). Changing it replaces the URL without a scroll reset, and every other param
 * survives.
 */
export const Route = createFileRoute("/app/insights")({
  validateSearch: (raw: Record<string, unknown>) => parseInsightsSearch(raw),
  component: InsightsPage,
  errorComponent: WorkspaceRouteError,
});

function InsightsPage() {
  const { brand, setPanel } = useWorkspace();
  // The router hands a page its parent's raw params too, so read them through the parser again.
  const search = parseInsightsSearch({ ...Route.useSearch() });
  const navigate = useNavigate();
  const onWindow = useCallback(
    (window: InsightsWindow) =>
      void navigate({
        to: "/app/insights",
        search: (prev: Record<string, unknown>) =>
          ({ ...prev, window: window === "30d" ? window : undefined }) as InsightsSearch &
            WorkspaceSearch,
        replace: true,
        resetScroll: false,
      }),
    [navigate],
  );
  return (
    <InsightsScreen
      brand={brand}
      window={search.window ?? "7d"}
      onWindow={onWindow}
      onTalk={() => setPanel("ai", true)}
      header={(actions) => (
        <WorkspaceHeader
          id="insights"
          status={
            __ORVIX_PREVIEW__ ? <StatusBadge tone="neutral">Sample numbers</StatusBadge> : null
          }
          actions={actions}
        />
      )}
    />
  );
}
