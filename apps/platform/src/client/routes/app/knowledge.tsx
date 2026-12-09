import { createFileRoute } from "@tanstack/react-router";
import { WorkspaceRouteError } from "../../shell/errors";
import { KnowledgePreview, WorkspacePage } from "../../shell/page";

export const Route = createFileRoute("/app/knowledge")({
  component: KnowledgePage,
  errorComponent: WorkspaceRouteError,
});

function KnowledgePage() {
  return (
    <WorkspacePage id="knowledge">
      <KnowledgePreview />
    </WorkspacePage>
  );
}
