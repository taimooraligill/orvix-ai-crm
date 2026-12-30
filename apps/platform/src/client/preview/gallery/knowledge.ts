import type { GalleryState, IdOf } from "./types";

/** Every state of the Knowledge page and its editor (ADR-0020). */
export const KNOWLEDGE = [
  // ── The page ──
  {
    id: "list",
    title: "List",
    description:
      "The 8 demo documents, newest first: source, status, chunks, size, last update and the From demo badge.",
  },
  {
    id: "list-loading",
    title: "Loading",
    description: "Until the list arrives, a skeleton with the rows' own height (no shift).",
  },
  {
    id: "list-error",
    title: "Couldn't load",
    description: "The list didn't load: Try again.",
  },
  {
    id: "list-mixed",
    title: "Yours and the demo's",
    description:
      "Two of the guest's documents (one Indexing…, one Couldn't index) and an Edited demo document.",
  },
  {
    id: "list-at-limit",
    title: "At the limit",
    description:
      "3 of 3 documents added: the sentence under the capsule; New document and Choose a file say why on a press.",
  },
  {
    id: "list-more",
    title: "Load more",
    description: "A page with a next cursor ends with Load more (a guest's list fits one page).",
  },
  {
    id: "list-empty",
    title: "No documents",
    description: "Every document deleted or hidden: what the page says, and New document.",
  },
  {
    id: "delete-undo",
    title: "Deleted, with Undo",
    description: "The document leaves at once and the toast offers Undo for 10 seconds.",
  },
  {
    id: "delete-failed",
    title: "Delete failed",
    description: "The delete didn't go through: the document is back, and the toast offers Retry.",
  },
  // ── The upload capsule ──
  {
    id: "upload-idle",
    title: "Upload, idle",
    description:
      "Choose a file, with or drop it here for mouse and trackpad; the counter and the hint.",
  },
  {
    id: "upload-drag-over",
    title: "A file over the capsule",
    description: "While a file is held over the capsule, it shows where to drop it.",
  },
  {
    id: "upload-busy",
    title: "Adding a file",
    description: "The file chip and the real step, with no percentage (U6).",
  },
  {
    id: "upload-done",
    title: "Uploaded",
    description:
      "The capsule narrows inside its slot into a green Uploaded badge for 1.8 seconds; the new row is at the top.",
  },
  {
    id: "upload-error-size",
    title: "Upload error: too big",
    description: "GOV.UK's pattern: The selected file must be 20 KB or less.",
  },
  {
    id: "upload-error-type",
    title: "Upload error: wrong type",
    description: "Only .md and .txt files (any case); the MIME type is ignored.",
  },
  {
    id: "upload-error-empty",
    title: "Upload error: empty",
    description: "An empty file, or one with only spaces or a byte-order mark.",
  },
  {
    id: "upload-error-encoding",
    title: "Upload error: not UTF-8",
    description: "The file isn't valid UTF-8 (strict decoding).",
  },
  {
    id: "upload-error-control",
    title: "Upload error: hidden characters",
    description: "Hidden characters in the file, with Remove them and add the file (A4).",
  },
  {
    id: "upload-error-several",
    title: "Upload error: several files",
    description: "Several files dropped at once: one at a time.",
  },
  {
    id: "upload-rate-limited",
    title: "Upload: too quickly",
    description: "The server's rate limit says when to try again.",
  },
  // ── The document editor ──
  {
    id: "doc-loading",
    title: "Editor, loading",
    description: "The sheet before the document arrives.",
  },
  {
    id: "doc-missing",
    title: "Editor, not found",
    description: "A link to a document that isn't there any more.",
  },
  {
    id: "doc-chunks",
    title: "Chunks",
    description:
      "A demo document's chunks: the count and token estimate, each chunk's heading path and the exact text.",
  },
  {
    id: "doc-chunks-windowed",
    title: "Chunks, a long section",
    description:
      "A section over 4,000 characters, windowed into chunks with the same heading path.",
  },
  {
    id: "doc-edit-demo",
    title: "Edit a demo document",
    description:
      "The title, the Markdown body, the hint and the counter; Save as my copy, with the notice first.",
  },
  {
    id: "doc-edit-own",
    title: "Edit your document",
    description: "One of the guest's own documents: Save, and the delete section at the end.",
  },
  {
    id: "doc-edit-no-title-line",
    title: "Edit a text file",
    description: "A .txt upload has no # title line: the body shows the whole text (A1).",
  },
  {
    id: "doc-edit-dirty-chunks",
    title: "Chunks with unsaved changes",
    description: "These are the saved chunks: Save to see your changes here.",
  },
  {
    id: "doc-new",
    title: "New document",
    description: "An empty document opens on Edit.",
  },
  {
    id: "doc-new-at-limit",
    title: "New document at the limit",
    description: "At 3 of 3 the sheet shows the sentence and Close instead of the form (A8).",
  },
  {
    id: "doc-errors",
    title: "Errors",
    description:
      "Save with nothing filled in: the summary links to each field (GOV.UK's patterns).",
  },
  {
    id: "doc-hidden-characters",
    title: "Hidden characters",
    description:
      "Hidden characters in the text: where the first is, and Remove hidden characters (A4).",
  },
  {
    id: "doc-hidden-removed",
    title: "Hidden characters removed",
    description: "After Remove hidden characters: how many went, and focus back in the field.",
  },
  {
    id: "doc-over-limit",
    title: "Over 20 KB",
    description:
      "Typing past the limit is allowed; the counter says by how much and Save explains (A6).",
  },
  {
    id: "doc-large-demo",
    title: "A demo document over 20 KB",
    description:
      "Another vertical's seed may be larger than a guest may save: said when it opens (A13).",
  },
  {
    id: "doc-indexing",
    title: "Indexing",
    description: "Saved and indexing: no count and no old chunks until they're ready (A12).",
  },
  {
    id: "doc-failed",
    title: "Couldn't index",
    description: "No re-index action exists: edit and save it to try again, or delete it.",
  },
  {
    id: "doc-unsaved",
    title: "Unsaved changes",
    description:
      "Any way out with changes asks first, inside the sheet: Keep editing or Discard changes.",
  },
  {
    id: "doc-changed",
    title: "Changed elsewhere",
    description: "Someone else saved this document while it had changes here: Reload.",
  },
  {
    id: "doc-save-failed",
    title: "Save failed",
    description: "The save didn't go through: the text stays, with an error line.",
  },
  {
    id: "doc-failed-changed",
    title: "Save failed and changed elsewhere",
    description:
      "The save didn't go through, then someone else's did: one message says both, with Reload.",
  },
  {
    id: "doc-copy-new-id",
    title: "A saved copy with a new ID",
    description:
      "The server may give a demo document's saved copy a new ID (C2.3): Save, and the editor follows it.",
  },
  {
    id: "doc-delete-confirm",
    title: "Delete, confirm",
    description: "A plain press on Delete document swaps in Cancel and Delete document.",
  },
] as const satisfies readonly GalleryState[];

export type KnowledgeId = IdOf<typeof KNOWLEDGE>;
