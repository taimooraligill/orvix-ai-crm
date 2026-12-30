import type { GalleryState, IdOf } from "./types";
import { PHONE } from "./types";

/** Every state of the Properties page and its editor (ADR-0020). */
export const CATALOG = [
  {
    id: "grid",
    title: "Grid",
    description:
      "Every listing, newest first, with demo badges, hidden listings and the page note.",
  },
  {
    id: "filtered",
    title: "Filtered",
    description:
      "For sale, 3+ bedrooms and a price range: the chips, the count and the price fields.",
  },
  {
    id: "no-results",
    title: "No results",
    description: "Nothing matches the filters: one plain line and Clear filters.",
  },
  {
    id: "empty",
    title: "Empty",
    description: "No listings at all: a first-listing prompt.",
  },
  {
    id: "loading",
    title: "Loading",
    description: "Placeholder cards of the final size, so nothing shifts when the data arrives.",
  },
  {
    id: "error",
    title: "Couldn't load",
    description: "The list failed to load: one plain line and Try again.",
  },
  {
    id: "table",
    title: "Table",
    description: "The same listings as a table, with the vertical's card fields as columns.",
  },
  {
    id: "table-price",
    title: "Table, for sale by price",
    description: "Once For sale is chosen, the price header sorts low to high.",
  },
  {
    id: "photo-fallback",
    title: "A withdrawn photo",
    description:
      "A cover the CDN no longer serves shows the brand-tinted fallback with its alt text.",
  },
  {
    id: "new-listing",
    title: "A guest's own listing",
    description:
      "Added by the guest: no photo and no address in this demo, and no From demo badge.",
  },
  {
    id: "new-listing-table",
    title: "A guest's own listing, table",
    description:
      "The same listing as a table row with the small fallback thumbnail and No address.",
  },
  {
    id: "editor",
    title: "Editor, a demo listing",
    description: "Saving creates the guest's own copy: the notice, and Save as my copy.",
  },
  {
    id: "editor-own",
    title: "Editor, the guest's copy",
    description:
      "A listing the guest saved before: no notice, a plain Save, and the delete section.",
  },
  {
    id: "editor-new",
    title: "New listing",
    description: "The empty form: no photo and no address in this demo, said in one sentence.",
  },
  {
    id: "editor-new-own",
    title: "Editor, a listing without a photo",
    description: "A guest's listing with no photo or address, opened again.",
  },
  {
    id: "editor-invalid",
    title: "Editor, invalid",
    description:
      "Checks on Save: an error summary linking to each field, and each field's message.",
  },
  {
    id: "editor-saving",
    title: "Editor, saving",
    description: "Save waits for the server: a busy button that stays focusable.",
  },
  {
    id: "editor-save-failed",
    title: "Editor, save failed",
    description: "The save didn't go through: the changes stay, with one line saying so.",
  },
  {
    id: "editor-unsaved",
    title: "Editor, unsaved changes",
    description:
      "Leaving with changes asks first, inside the sheet: Keep editing or Discard changes.",
  },
  {
    id: "editor-changed",
    title: "Editor, changed elsewhere",
    description: "Someone saved this listing while changes were open: Reload or keep typing.",
  },
  {
    id: "editor-failed-changed",
    title: "Editor, save failed and changed elsewhere",
    description:
      "The save didn't go through, then someone else's did: one message says both, with Reload.",
  },
  {
    id: "editor-copy-new-id",
    title: "Editor, the copy gets a new ID",
    description:
      "The server may store the guest's copy under a new ID: the editor follows it after Save.",
  },
  {
    id: "editor-not-found",
    title: "Editor, not found",
    description: "A link to a listing that isn't in the catalog.",
  },
  {
    id: "editor-loading",
    title: "Editor, loading",
    description: "The listing is on its way: placeholders of the final size.",
  },
  {
    id: "delete-confirm",
    title: "Delete, confirm",
    description:
      "A plain press (or Enter, or a screen reader) asks in place: Cancel or Delete property.",
  },
  {
    id: "delete-holding",
    title: "Delete, holding",
    description: "A pointer hold fills the button; releasing once full deletes. Frozen half way.",
  },
  {
    id: "deleted",
    title: "Deleted, with Undo",
    description: "The listing leaves at once and the toast offers Undo for 10 seconds.",
  },
  {
    id: "delete-failed",
    title: "Delete failed",
    description: "The delete didn't go through: the listing is back, and the toast offers Retry.",
  },
  {
    id: "property-search",
    title: "Property search",
    description:
      "Ctrl+K with a few letters: matching properties after the clients, the price as the hint.",
  },
  {
    id: "property-search-pending",
    title: "Property search, waiting",
    description: "Until the server answers, the group shows Searching….",
  },
  {
    id: "filters-sheet",
    title: "Filters on a phone",
    description: "Below 768 px the filters open in a bottom sheet with Show N properties.",
    sizes: [PHONE],
  },
] as const satisfies readonly GalleryState[];

export type CatalogId = IdOf<typeof CATALOG>;
