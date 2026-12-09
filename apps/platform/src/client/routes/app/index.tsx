import { createFileRoute, redirect } from "@tanstack/react-router";

/** `/app` opens the pipeline. */
export const Route = createFileRoute("/app/")({
  beforeLoad: () => {
    throw redirect({ to: "/app/pipeline", replace: true });
  },
});
