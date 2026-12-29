import type { AppGalleryState, IdOf } from "./types";
import { PHONE } from "./types";

export const LANDING_HEADING = "Turn every inquiry into a confirmed booking.";

/** What the landing page shows after a click (ADR-0017 "Revision 1.7"). */
export const LANDING = [
  {
    id: "phone-menu",
    title: "Menu on a phone",
    description: "The menu over the page: the sections, the theme switch and Open the demo.",
    heading: LANDING_HEADING,
    sizes: [PHONE],
  },
  {
    id: "second-sample",
    title: "Second sample conversation",
    description: "The hero after choosing the second recorded conversation.",
    heading: LANDING_HEADING,
  },
  {
    id: "third-sample",
    title: "Third sample conversation",
    description: "The hero after choosing the third recorded conversation.",
    heading: LANDING_HEADING,
  },
] as const satisfies readonly AppGalleryState[];

export type LandingId = IdOf<typeof LANDING>;
