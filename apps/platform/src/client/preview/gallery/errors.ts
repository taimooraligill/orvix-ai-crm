import type { AppGalleryState, IdOf } from "./types";

/** Error pages that no address opens (ADR-0017 §1); the others are live addresses in `live.ts`. */
export const ERRORS = [
  {
    id: "no-session",
    title: "No session",
    description: "The workspace without a session: the way back to the home page.",
    heading: "This workspace isn't available",
  },
  {
    id: "unknown-business",
    title: "Unknown business",
    description: "A session for a business this site doesn't have.",
    heading: "This workspace isn't available",
  },
  {
    id: "page-failed",
    title: "A page failed",
    description: "A page outside the workspace couldn't load: a reference and Try again.",
    heading: "Something went wrong",
  },
  {
    id: "workspace-page-failed",
    title: "A workspace page failed",
    description: "The same inside the workspace: the side bar still works.",
    heading: "This page didn't load",
  },
  {
    id: "crash",
    title: "The app crashed",
    description: "The last resort, outside everything else: a Reload button.",
    heading: "Something went wrong",
  },
] as const satisfies readonly AppGalleryState[];

export type ErrorsId = IdOf<typeof ERRORS>;
