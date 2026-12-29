import type { AppGalleryState, IdOf } from "./types";
import { DESKTOP, PHONE } from "./types";

/** The workspace around every page: the side bar, the phone bars, the panels (ADR-0017). */
export const FRAME = [
  {
    id: "side-bar-collapsed",
    title: "Side bar collapsed",
    description: "Icons only; each has its name in a tooltip.",
    heading: "Pipeline",
    sizes: [DESKTOP],
  },
  {
    id: "phone-more",
    title: "More sheet on a phone",
    description: "Every page, search, the assistant and Appearance behind the dock's More button.",
    heading: "Pipeline",
    sizes: [PHONE],
  },
  {
    id: "own-copy",
    title: "Your copy, with its time left",
    description:
      "After the first change the visitor has a copy of their own; the side bar (the More sheet on a phone) says when it resets.",
    heading: "Pipeline",
  },
  {
    id: "both-panels",
    title: "Assistant and Appearance both open",
    description: "Only from 1680 px; below that, opening one closes the other.",
    heading: "Pipeline",
    sizes: [1920],
  },
  {
    id: "command-menu",
    title: "Command menu, nothing typed",
    description: "Ctrl+K: every page and action, before a search.",
    heading: "Pipeline",
  },
] as const satisfies readonly AppGalleryState[];

export type FrameId = IdOf<typeof FRAME>;
