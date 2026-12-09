import { createFileRoute } from "@tanstack/react-router";
import { WorkspaceRouteError } from "../../shell/errors";
import { CatalogPreview, WorkspacePage } from "../../shell/page";

export const Route = createFileRoute("/app/catalog")({
  component: CatalogPage,
  errorComponent: WorkspaceRouteError,
});

function CatalogPage() {
  return (
    <WorkspacePage id="catalog">
      <CatalogPreview />
    </WorkspacePage>
  );
}
