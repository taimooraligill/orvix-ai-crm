import { createFileRoute } from "@tanstack/react-router";
import { WorkspaceRouteError } from "../../shell/errors";
import { CalendarPreview, WorkspacePage } from "../../shell/page";

export const Route = createFileRoute("/app/calendar")({
  component: CalendarPage,
  errorComponent: WorkspaceRouteError,
});

function CalendarPage() {
  return (
    <WorkspacePage id="calendar">
      <CalendarPreview />
    </WorkspacePage>
  );
}
