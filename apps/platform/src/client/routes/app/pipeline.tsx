import { createFileRoute } from "@tanstack/react-router";
import { WorkspaceRouteError } from "../../shell/errors";
import { PipelinePreview, WorkspacePage } from "../../shell/page";

export const Route = createFileRoute("/app/pipeline")({
  component: PipelinePage,
  errorComponent: WorkspaceRouteError,
});

function PipelinePage() {
  return (
    <WorkspacePage id="pipeline">
      <PipelinePreview />
    </WorkspacePage>
  );
}
