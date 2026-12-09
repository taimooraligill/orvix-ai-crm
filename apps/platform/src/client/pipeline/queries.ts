import type { LeadCard, LeadDetail, LeadListQuery } from "@orvix-ai-crm/contracts";
import { useToast } from "@orvix-ai-crm/ui";
import {
  infiniteQueryOptions,
  type QueryClient,
  queryOptions,
  useInfiniteQuery,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import { useRef } from "react";
import { shouldRetry } from "../api/client";
import { type LocalWrites, localWrites } from "../realtime/local-writes";
import type { OrvixBrand } from "../shell/brand-types";
import type { PipelineEnv } from "./api";
import { usePipelineEnv } from "./api";
import { applyCard, type ListFilter, type Pages } from "./cache";
import { leadName, stageLabel } from "./format";
import type { LeadStage } from "./search";

/**
 * TanStack Query keys, queries and the move mutation for the pipeline (ADR-0019 D6, D7). Every
 * list lives under `["leads", "list", filter]`, so a move can rewrite each cached list it affects.
 */

export const leadKeys = {
  all: ["leads"] as const,
  lists: ["leads", "list"] as const,
  list: (filter: ListFilter) => ["leads", "list", filter] as const,
  detail: (id: string) => ["leads", "detail", id] as const,
};
export const transcriptKey = (id: string) => ["conversations", id] as const;

/** One paged list (a board column, or the table). */
export function leadListQuery(env: PipelineEnv, filter: ListFilter) {
  return infiniteQueryOptions({
    queryKey: leadKeys.list(filter),
    queryFn: ({ pageParam, signal }) => {
      const query: LeadListQuery = { ...filter };
      if (pageParam !== null) query.cursor = pageParam;
      return env.api.listLeads(query, signal);
    },
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    staleTime: 30_000,
    retry: shouldRetry,
  });
}

/** One paged list, read in a component. */
export function useLeadList(env: PipelineEnv, filter: ListFilter) {
  return useInfiniteQuery(leadListQuery(env, filter));
}
export type LeadList = ReturnType<typeof useLeadList>;

export function leadDetailQuery(env: PipelineEnv, id: string) {
  return queryOptions({
    queryKey: leadKeys.detail(id),
    queryFn: ({ signal }) => env.api.getLead(id, signal),
    staleTime: 30_000,
    retry: shouldRetry,
  });
}

export function transcriptQuery(env: PipelineEnv, id: string) {
  return queryOptions({
    queryKey: transcriptKey(id),
    queryFn: ({ signal }) => env.api.getTranscript(id, signal),
    staleTime: 5 * 60_000,
    retry: shouldRetry,
  });
}

/** Rewrites every cached list and the detail for a changed card (pure `applyCard` per list). */
export function writeCard(client: QueryClient, card: LeadCard, locale: string): void {
  for (const [key, data] of client.getQueriesData<Pages>({ queryKey: leadKeys.lists })) {
    if (data === undefined) continue;
    const filter = (key[2] ?? {}) as ListFilter;
    client.setQueryData<Pages>(key, applyCard(data, filter, card, locale));
  }
  client.setQueryData<LeadDetail>(leadKeys.detail(card.id), (detail) =>
    detail === undefined ? detail : { ...detail, stage: card.stage, updatedAt: card.updatedAt },
  );
}

export interface MoveRequest {
  card: LeadCard;
  to: LeadStage;
  /**
   * How the move was asked for: a card's or row's menu keeps focus on the moved item's Move button
   * (`menu`); the drawer's menu keeps focus in the drawer.
   */
  via: "menu" | "drawer" | "drag" | "undo" | "retry";
}

export const MOVE_KEY = ["leads", "move"] as const;
export const UNDO_MS = 10_000;

/** The toast manager's `add`, as the move needs it (Base UI's `useToastManager().add`). */
export type AddToast = ReturnType<typeof useToast>["add"];

export interface MoveDeps {
  client: QueryClient;
  env: PipelineEnv;
  brand: OrvixBrand;
  toast: { add: AddToast };
  /** Called once the optimistic change is written (highlight, focus). */
  onApplied?: (request: MoveRequest) => void;
  /** Runs another move through the same mutation (Retry, Undo). */
  again: (request: MoveRequest) => void;
  /**
   * The tab's writes registry (1.9b): each move is recorded before its request, so its realtime
   * event neither toasts nor animates a second time.
   */
  local?: Pick<LocalWrites, "add">;
}

/**
 * The move's mutation options (D7), plain so a node test can run them against the mock API: the
 * change is written to every cached list at once, then `PATCH /api/leads/:id`. Success: a toast
 * with Undo for 10 s (paused while hovered or focused). Failure: every list is restored and the
 * toast offers Retry. Lists refetch once the last pending move settles (an earlier move's refetch
 * would otherwise overwrite a later optimistic change).
 */
export function moveLeadOptions({ client, env, brand, toast, onApplied, again, local }: MoveDeps) {
  return {
    mutationKey: MOVE_KEY,
    mutationFn: (request: MoveRequest) => env.api.moveLead(request.card.id, request.to),
    onMutate: async (request: MoveRequest) => {
      local?.add("board", [request.card.id]);
      await client.cancelQueries({ queryKey: leadKeys.all });
      const snapshot = client.getQueriesData({ queryKey: leadKeys.all });
      const moved: LeadCard = {
        ...request.card,
        stage: request.to,
        updatedAt: new Date(env.now()).toISOString(),
      };
      writeCard(client, moved, brand.locale);
      onApplied?.(request);
      return { snapshot };
    },
    onError: (
      _error: Error,
      request: MoveRequest,
      context: { snapshot: [readonly unknown[], unknown][] } | undefined,
    ) => {
      for (const [key, data] of context?.snapshot ?? []) client.setQueryData(key, data);
      const name = leadName(brand, request.card);
      toast.add({
        title: `Couldn't move ${name}`,
        description: "The move didn't go through. Try again in a moment.",
        // Polite: the card is back where it was, nothing is blocked (Base UI renders a high-priority
        // toast as an aria-hidden alert dialog that stays focusable: axe aria-hidden-focus).
        type: "error",
        timeout: UNDO_MS,
        actionProps: {
          children: "Retry",
          onClick: () => again({ ...request, via: "retry" }),
        },
      });
    },
    onSuccess: (card: LeadCard, request: MoveRequest) => {
      writeCard(client, card, brand.locale);
      const name = leadName(brand, card);
      const to = stageLabel(brand, card.stage);
      if (request.via === "undo") {
        toast.add({ title: `Moved ${name} back to ${to}`, type: "success" });
        return;
      }
      toast.add({
        title: `Moved ${name} to ${to}`,
        type: "success",
        timeout: UNDO_MS,
        actionProps: {
          children: "Undo",
          onClick: () => again({ card, to: request.card.stage, via: "undo" }),
        },
      });
    },
    onSettled: () => {
      if (client.isMutating({ mutationKey: MOVE_KEY }) <= 1) {
        void client.invalidateQueries({ queryKey: leadKeys.all });
      }
    },
  };
}

/** Moves a lead from a component (D7): `moveLeadOptions` with the page's toasts. */
export function useMoveLead(
  brand: OrvixBrand,
  { onApplied }: { onApplied?: (request: MoveRequest) => void } = {},
) {
  const client = useQueryClient();
  const env = usePipelineEnv();
  const toast = useToast();
  const applied = useRef(onApplied);
  applied.current = onApplied;
  const again = useRef<(request: MoveRequest) => void>(() => undefined);
  const mutation = useMutation(
    moveLeadOptions({
      client,
      env,
      brand,
      toast,
      onApplied: (request) => applied.current?.(request),
      again: (request) => again.current(request),
      local: localWrites,
    }),
  );
  again.current = mutation.mutate;
  return mutation;
}
