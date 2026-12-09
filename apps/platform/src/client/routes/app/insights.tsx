import { createFileRoute } from "@tanstack/react-router";
import { WorkspaceRouteError } from "../../shell/errors";
import { InsightsPreview, WorkspacePage } from "../../shell/page";

export const Route = createFileRoute("/app/insights")({
  component: InsightsPage,
  errorComponent: WorkspaceRouteError,
});

function InsightsPage() {
  return (
    <WorkspacePage id="insights">
      <InsightsPreview />
    </WorkspacePage>
  );
}
