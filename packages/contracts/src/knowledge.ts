import * as z from "zod";
import { DocumentSource, DocumentStatus, RowOrigin } from "./enums";
import { Cursor, maxUtf8Bytes, multiLine, page, singleLine, Uuid } from "./primitives";
import { Instant } from "./time";
import { LIMITS } from "./values";

/**
 * Knowledge-base contracts (PLAN C2.1 `documents`, `chunks`; C2.3 upload caps). Documents are
 * plain text or Markdown, rendered with a sanitizing renderer; no HTML is accepted as such.
 */

/** Document text: at most 20 KiB of UTF-8 (C2.3 guest upload cap). */
export const DocumentContent = maxUtf8Bytes(multiLine(LIMITS.documentBytes), LIMITS.documentBytes);

export const DocumentSummary = z.strictObject({
  id: Uuid,
  origin: RowOrigin,
  title: singleLine(120),
  sourceType: DocumentSource,
  /** Set for documents rendered from a catalog item (RAG sync). */
  catalogItemId: Uuid.nullable(),
  status: DocumentStatus,
  chunkCount: z.int().min(0).max(500),
  bytes: z.int().min(0).max(1_000_000),
  createdAt: Instant,
  updatedAt: Instant,
});
export type DocumentSummary = z.infer<typeof DocumentSummary>;

/** One chunk as the admin chunk preview shows it. */
export const ChunkPreview = z.strictObject({
  id: Uuid,
  ordinal: z.int().min(0),
  headingPath: z.array(singleLine(80)).max(6),
  content: z.string().min(1).max(4000),
  tokenCount: z.int().min(0).max(2000),
});
export type ChunkPreview = z.infer<typeof ChunkPreview>;

/** `GET /api/documents/:id`. Seed and catalog documents may exceed the guest upload cap. */
export const DocumentDetail = z.strictObject({
  ...DocumentSummary.shape,
  content: z.string().max(200_000),
  chunks: z.array(ChunkPreview).max(500),
});
export type DocumentDetail = z.infer<typeof DocumentDetail>;

export const DocumentListQuery = z.strictObject({ cursor: Cursor.optional() });
export type DocumentListQuery = z.infer<typeof DocumentListQuery>;

export const DocumentListResponse = page(DocumentSummary);
export type DocumentListResponse = z.infer<typeof DocumentListResponse>;

/** `POST /api/documents` (`UPLOAD_LIMIT_REACHED` after 3 per sandbox). */
export const DocumentCreateRequest = z.strictObject({
  title: singleLine(120),
  content: DocumentContent,
});
export type DocumentCreateRequest = z.infer<typeof DocumentCreateRequest>;

/** `PATCH /api/documents/:id`: any subset. Editing re-embeds only this document's chunks. */
export const DocumentPatchRequest = DocumentCreateRequest.partial().refine(
  (patch) => Object.keys(patch).length > 0,
  "must change at least one field",
);
export type DocumentPatchRequest = z.infer<typeof DocumentPatchRequest>;
