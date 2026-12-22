import type {
  CatalogCard,
  CatalogItem,
  CatalogSearchRequest,
  CatalogSearchResponse,
} from "@orvix-ai-crm/contracts";
import {
  type InfiniteData,
  infiniteQueryOptions,
  type QueryClient,
  queryOptions,
} from "@tanstack/react-query";
import { shouldRetry } from "../api/client";
import { REALTIME_KEYS } from "../realtime/events";
import type { DelayedDeletes } from "../shell/delayed-delete";
import type { CatalogEnv } from "./api";

/**
 * TanStack Query keys and queries for the catalog (ADR-0020 D9): everything lives under
 * `["catalog"]` (`REALTIME_KEYS.catalog`), so `catalog.changed` refetches it. Each query drops the
 * rows being deleted (D7) in `select`, so they stay out after any refetch.
 */

export const catalogKeys = {
  all: REALTIME_KEYS.catalog,
  lists: [...REALTIME_KEYS.catalog, "list"] as const,
  list: (request: Omit<CatalogSearchRequest, "cursor">) =>
    [...REALTIME_KEYS.catalog, "list", request] as const,
  detail: (id: string) => [...REALTIME_KEYS.catalog, "detail", id] as const,
  search: (q: string) => [...REALTIME_KEYS.catalog, "search", q] as const,
};

export type CatalogPages = InfiniteData<CatalogSearchResponse, string | null>;

/** One paged list (the grid or the table share it). */
export function catalogListQuery(
  env: CatalogEnv,
  request: Omit<CatalogSearchRequest, "cursor">,
  deletes: DelayedDeletes,
) {
  return infiniteQueryOptions({
    queryKey: catalogKeys.list(request),
    queryFn: ({ pageParam, signal }) => env.api.search({ ...request, cursor: pageParam }, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    staleTime: 30_000,
    retry: shouldRetry,
    select: (data: CatalogPages) => ({
      ...data,
      pages: data.pages.map((page) => ({ ...page, items: deletes.without(page.items) })),
    }),
  });
}

export function catalogItemQuery(env: CatalogEnv, id: string) {
  return queryOptions({
    queryKey: catalogKeys.detail(id),
    queryFn: ({ signal }) => env.api.get(id, signal),
    staleTime: 30_000,
    retry: shouldRetry,
  });
}

/** Rows of a paged list, flattened. */
export const cardsOf = (data: CatalogPages | undefined): CatalogCard[] =>
  data?.pages.flatMap((page) => page.items) ?? [];

/** After a write: the item's own entry, then every list and search refetch (`catalog.changed`). */
export function writeItem(client: QueryClient, item: CatalogItem): void {
  client.setQueryData(catalogKeys.detail(item.id), item);
}

export async function refetchCatalog(client: QueryClient): Promise<void> {
  await client.invalidateQueries({ queryKey: catalogKeys.all });
}
