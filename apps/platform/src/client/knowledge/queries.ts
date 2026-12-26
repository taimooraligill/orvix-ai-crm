import type {
  DocumentDetail,
  DocumentListResponse,
  DocumentSummary,
} from "@orvix-ai-crm/contracts";
import { LIMITS } from "@orvix-ai-crm/contracts/values";
import {
  type InfiniteData,
  infiniteQueryOptions,
  type QueryClient,
  queryOptions,
} from "@tanstack/react-query";
import { shouldRetry } from "../api/client";
import { REALTIME_KEYS } from "../realtime/events";
import type { DelayedDeletes } from "../shell/delayed-delete";
import type { KnowledgeEnv } from "./api";

/**
 * TanStack Query keys and queries for the knowledge base (ADR-0020 D9): everything lives under
 * `["documents"]` (`REALTIME_KEYS.documents`), so `document.changed` refetches it without a toast.
 * The list drops the documents being deleted (D7) in `select`, so they stay out after any refetch;
 * the raw cache still holds them, which the limit's arithmetic needs (A9).
 */

export const documentKeys = {
  all: REALTIME_KEYS.documents,
  list: () => [...REALTIME_KEYS.documents, "list"] as const,
  detail: (id: string) => [...REALTIME_KEYS.documents, "detail", id] as const,
};

export type DocumentPages = InfiniteData<DocumentListResponse, string | null>;

export function documentListQuery(env: KnowledgeEnv, deletes: DelayedDeletes) {
  return infiniteQueryOptions({
    queryKey: documentKeys.list(),
    queryFn: ({ pageParam, signal }) => env.api.list(pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    staleTime: 30_000,
    retry: shouldRetry,
    select: (data: DocumentPages) => ({
      ...data,
      pages: data.pages.map((page) => ({ ...page, items: deletes.without(page.items) })),
    }),
  });
}

export function documentQuery(env: KnowledgeEnv, id: string) {
  return queryOptions({
    queryKey: documentKeys.detail(id),
    queryFn: ({ signal }) => env.api.get(id, signal),
    staleTime: 30_000,
    retry: shouldRetry,
  });
}

/** Rows of a paged list, flattened. */
export const rowsOf = (data: DocumentPages | undefined): DocumentSummary[] =>
  data?.pages.flatMap((page) => page.items) ?? [];

/** The guest's own uploads: the ones the limit counts (C2.3; edited demo documents don't count). */
export const uploadsOf = (rows: readonly DocumentSummary[]): DocumentSummary[] =>
  rows.filter((row) => row.sourceType === "upload");

/** Every upload the server still holds, including the ones being deleted (the raw cache). */
export function heldUploads(client: QueryClient): DocumentSummary[] {
  return uploadsOf(rowsOf(client.getQueryData<DocumentPages>(documentKeys.list())));
}

export function writeDocument(client: QueryClient, doc: DocumentDetail): void {
  client.setQueryData(documentKeys.detail(doc.id), doc);
}

export async function refetchDocuments(client: QueryClient): Promise<void> {
  await client.invalidateQueries({ queryKey: documentKeys.all });
}

/**
 * Before a create (ADR-0020 A9): only a pending delete of one of the guest's uploads frees a slot.
 * When the create needs that slot (the uploads the server holds, counting the ones being deleted,
 * are at the limit), the pending upload deletes are sent now and awaited, every one in flight
 * included; if they leave the uploads at the limit (one failed), the create mustn't be sent. A
 * create that doesn't need the slot leaves every pending delete, and its Undo, alone.
 */
export async function settleForCreate(
  held: readonly Pick<DocumentSummary, "id">[],
  deletes: DelayedDeletes,
  limit: number = LIMITS.documentsPerSandbox,
): Promise<"go" | "at-limit"> {
  if (held.length < limit) return "go";
  const pending = new Set(held.filter((row) => deletes.isHidden(row.id)).map((row) => row.id));
  if (pending.size === 0) return "at-limit";
  const { failed } = await deletes.sendNow((id) => pending.has(id));
  return held.length - (pending.size - failed) < limit ? "go" : "at-limit";
}
