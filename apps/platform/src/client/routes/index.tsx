import { createFileRoute } from "@tanstack/react-router";
import { LandingPage } from "../landing/landing-page";

/** `/`: the agency landing page, prerendered at build time (ADR-0017 "Revision 1.7"). */
export const Route = createFileRoute("/")({
  component: LandingPage,
});
