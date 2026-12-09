import type { LANDING_SECTIONS } from "@orvix-ai-crm/config";

/**
 * Landing sections reachable from the agency header (ADR-0017 "Revision 1.7"): stable ids for
 * `/#<id>` links, and the scroll-and-focus a section link performs. Links navigate with the router
 * (the hash lands in the URL) without its own scrolling, then the section's heading is brought into
 * view (smoothly unless motion is reduced) and focused, so keyboard and screen-reader users land
 * where they asked. The heading may not exist yet when coming from another page; it's looked for
 * over a few frames.
 */
export type LandingSection = (typeof LANDING_SECTIONS)[number];

export const SECTION_IDS: Readonly<Record<LandingSection, string>> = {
  proof: "guarantees",
  how: "how-it-works",
  demo: "demo",
  faq: "questions",
};

/** Header order. */
export const NAV_SECTIONS: readonly LandingSection[] = ["proof", "how", "demo", "faq"];

function reducedMotion(): boolean {
  return (
    document.documentElement.getAttribute("data-motion") === "reduced" ||
    matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

export function revealSection(id: string): void {
  let frames = 0;
  const attempt = () => {
    const heading = document.getElementById(`${id}-title`);
    if (!heading) {
      if (frames++ < 30) requestAnimationFrame(attempt);
      return;
    }
    heading.scrollIntoView({ behavior: reducedMotion() ? "auto" : "smooth", block: "start" });
    heading.focus({ preventScroll: true });
  };
  requestAnimationFrame(attempt);
}
