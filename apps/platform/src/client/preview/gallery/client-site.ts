import type { GalleryState, IdOf } from "./types";

/**
 * What a client's own site shows instead of the demo (`site: "business"`, ADR-0023): no notice about
 * personal data, and a booking form that opens empty. No such vertical exists yet, so these states
 * draw the demo's brand with that one field changed.
 */
export const CLIENT_SITE = [
  {
    id: "chat",
    title: "Assistant, no notice",
    description: "The message box stands alone.",
  },
  {
    id: "booking-form",
    title: "Booking form, empty and without a notice",
    description: "No sample details: the client's customers type their own.",
  },
  {
    id: "uploads",
    title: "Knowledge, no notice at the uploads",
    description: "Add a file without the line above it.",
  },
] as const satisfies readonly GalleryState[];

export type ClientSiteId = IdOf<typeof CLIENT_SITE>;
