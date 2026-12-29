import { DESKTOP, type GalleryState, type IdOf } from "./types";

/** Every state of the pipeline page (ADR-0019). */
export const PIPELINE = [
  {
    id: "board",
    title: "Board",
    description:
      "Every stage as a column, most recent first, with counts. At 1440 px the last column is hidden, so the end edge fades.",
  },
  {
    id: "scroll-middle",
    title: "Board, scrolled to the middle",
    description: "Columns hide on both sides, so both edges fade.",
    sizes: [DESKTOP],
  },
  {
    id: "scroll-end",
    title: "Board, scrolled to the end",
    description: "The first columns are hidden, so only the start edge fades.",
    sizes: [DESKTOP],
  },
  {
    id: "dragging",
    title: "Dragging a card",
    description:
      "A card lifted over another column: its place keeps a dashed outline, the target column tints and says where the card will go.",
  },
  {
    id: "move-menu",
    title: "Move menu",
    description:
      "The keyboard, screen-reader and single-tap way to move a card: the stages as a radio group, the current one checked.",
  },
  {
    id: "moved",
    title: "Moved, with Undo",
    description:
      "A card just moved: it sits at the top of its new column, tinted for a moment, and the toast offers Undo for 10 seconds.",
  },
  {
    id: "move-failed",
    title: "Move failed",
    description:
      "The server refused the move: the card returns to its column and the toast offers Retry.",
  },
  {
    id: "filtered",
    title: "Filtered",
    description: "High urgency only: counts follow the filter, and Clear filters appears.",
  },
  {
    id: "no-results",
    title: "No results",
    description: "A search that matches no one, with a way back.",
  },
  {
    id: "empty",
    title: "Empty",
    description: "A workspace with no clients yet, and what will fill it.",
  },
  {
    id: "loading",
    title: "Loading",
    description: "Skeleton cards of the final size, so nothing moves when the data arrives.",
  },
  {
    id: "error",
    title: "Couldn't load",
    description: "The list failed to load: a plain message and Try again.",
  },
  {
    id: "table",
    title: "Table",
    description:
      "The same clients as a table, most recently updated first; sortable headers and a Move menu on each row.",
  },
  {
    id: "table-score",
    title: "Table by score",
    description: "Sorted by score, highest first; the Score header carries the sort.",
  },
  {
    id: "drawer",
    title: "Client drawer",
    description:
      "A client with a booked showing: summary, contact, qualification, showings and the recorded conversation with its sources.",
  },
  {
    id: "drawer-source",
    title: "Client drawer, source open",
    description: "A citation chip in the conversation opens its source.",
  },
  {
    id: "drawer-no-conversation",
    title: "Client drawer, no conversation",
    description: "A client without a conversation on file: the drawer says so.",
  },
  {
    id: "drawer-loading",
    title: "Client drawer, loading",
    description: "The drawer opens at once with placeholders while the client loads.",
  },
  {
    id: "drawer-not-found",
    title: "Client drawer, not found",
    description: "A link to a client that no longer exists.",
  },
  // ── Live changes ──
  {
    id: "live",
    title: "Live",
    description:
      "The board follows changes made elsewhere: the Live capsule with its pulsing dot sits next to the Demo chip.",
  },
  {
    id: "reconnecting",
    title: "Reconnecting",
    description:
      "The connection dropped: the capsule says Reconnecting… until it's back, then everything refreshes.",
  },
  {
    id: "arrival",
    title: "A new client arrives",
    description:
      "Someone wrote in through the website: their card rises into the first column with a tint that fades, and a toast offers View.",
  },
  {
    id: "booked-elsewhere",
    title: "A showing booked elsewhere",
    description:
      "A client booked a showing through the website: their card moves to Showing booked with a fading tint, and the toast names the time.",
  },
  {
    id: "moved-elsewhere",
    title: "A stage changed elsewhere",
    description:
      "A teammate moved a client: the card glides to its new column and its tint fades. Stage changes made elsewhere don't toast.",
  },
  {
    id: "client-search",
    title: "Client search",
    description:
      "Ctrl+K finds clients by name, email or intent: the top five matches under Clients, each opening the client's drawer.",
  },
  {
    id: "client-search-pending",
    title: "Client search, searching",
    description: "While the search runs, a Searching… row holds the Clients group's place.",
  },
] as const satisfies readonly GalleryState[];

export type PipelineId = IdOf<typeof PIPELINE>;
