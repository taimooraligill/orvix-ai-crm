import { createFileRoute } from "@tanstack/react-router";
import { LandingPlaceholder } from "../shell/agency";

/** `/`: the agency page (1.7 builds and prerenders the landing page). */
export const Route = createFileRoute("/")({
  component: LandingPlaceholder,
});
