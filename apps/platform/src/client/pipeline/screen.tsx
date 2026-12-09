import type { LeadCard } from "@orvix-ai-crm/contracts";
import { useQueryClient } from "@tanstack/react-query";
import {
  lazy,
  type ReactNode,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useRealtime } from "../realtime/context";
import type { OrvixBrand } from "../shell/brand-types";
import { useMediaQuery } from "../shell/hooks";
import { usePipelineEnv } from "./api";
import { BoardView } from "./board-view";
import { FilterBar, ViewSwitch } from "./filters";
import { leadDetailQuery, type MoveRequest, useMoveLead } from "./queries";
import {
  CLEARED,
  filtersOf,
  isFiltered,
  type LeadStage,
  type PipelinePatch,
  type PipelineSearch,
} from "./search";
import { TableView } from "./table-view";

/**
 * The pipeline page body (ADR-0019; design-system §11 "Pipeline"), router-agnostic so the state
 * pages render it too: the view switcher (into the page header's actions), the filters, the board
 * or table, and the client drawer (loaded on intent, kept mounted while it animates out). Moves go
 * through one optimistic mutation; a moved card is tinted for 1.6 s, and a menu move puts focus
 * back on the card's Move button in its new column. Cards changed elsewhere (1.9b, from the
 * workspace's realtime client) glide to their new place and their tint fades.
 */

const LeadDrawer = lazy(() => import("./lead-drawer"));
export const prefetchLeadDrawer = (): void => void import("./lead-drawer");

const HIGHLIGHT_MS = 1600;

export interface PipelineScreenProps {
  brand: OrvixBrand;
  search: PipelineSearch;
  /** Writes filters to the URL (replace, no scroll reset). Must be stable. */
  onSearch: (patch: PipelinePatch) => void;
  onOpenLead: (id: string) => void;
  onCloseLead: () => void;
  onAskAssistant?: () => void;
  /** Renders the page header with the view switcher as its actions. */
  header: (actions: ReactNode) => ReactNode;
  /** State pages: a static mid-drag look. */
  staticDrag?: { itemId: string; overColumnId: string };
  /** State pages: cards shown tinted from the start (a live change, frozen for screenshots). */
  staticHighlight?: ReadonlySet<string>;
}

/** Focus the moved item's Move button once its new place has rendered. */
function focusMoveButton(id: string) {
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      document
        .querySelector<HTMLElement>(
          `main [data-move-for="${CSS.escape(id)}"], [data-pipeline] [data-move-for="${CSS.escape(id)}"]`,
        )
        ?.focus();
    }),
  );
}

export function PipelineScreen({
  brand,
  search,
  onSearch,
  onOpenLead,
  onCloseLead,
  onAskAssistant,
  header,
  staticDrag,
  staticHighlight,
}: PipelineScreenProps) {
  const phone = !useMediaQuery("(min-width: 768px)");
  const env = usePipelineEnv();
  const client = useQueryClient();
  const { live, animating } = useRealtime();

  const [highlighted, setHighlighted] = useState<ReadonlySet<string>>(
    () => new Set(staticHighlight),
  );
  const timers = useRef(new Map<string, number>());
  useEffect(() => {
    const all = timers.current;
    return () => {
      for (const timer of all.values()) window.clearTimeout(timer);
    };
  }, []);
  const flash = useCallback((id: string) => {
    setHighlighted((prev) => new Set(prev).add(id));
    window.clearTimeout(timers.current.get(id));
    timers.current.set(
      id,
      window.setTimeout(() => {
        timers.current.delete(id);
        setHighlighted((prev) => {
          const next = new Set(prev);
          next.delete(id);
          return next;
        });
      }, HIGHLIGHT_MS),
    );
  }, []);

  const onApplied = useCallback(
    (request: MoveRequest) => {
      flash(request.card.id);
      if (request.via === "menu") focusMoveButton(request.card.id);
    },
    [flash],
  );
  const move = useMoveLead(brand, { onApplied });
  const mutate = move.mutate;
  const onMove = useCallback(
    (card: LeadCard, to: LeadStage, via: MoveRequest["via"]) => {
      if (card.stage !== to) mutate({ card, to, via });
    },
    [mutate],
  );
  const onIntent = useCallback(
    (id: string) => {
      prefetchLeadDrawer();
      void client.prefetchQuery(leadDetailQuery(env, id));
    },
    [client, env],
  );

  // The drawer stays mounted with its last client while it animates out.
  const [drawerId, setDrawerId] = useState(search.lead);
  useEffect(() => {
    if (search.lead) setDrawerId(search.lead);
  }, [search.lead]);

  const { q, urgency, source } = search;
  const filters = useMemo(() => filtersOf({ q, urgency, source }), [q, urgency, source]);
  const filtered = isFiltered(search);
  const clear = useCallback(() => onSearch(CLEARED), [onSearch]);
  const view = search.view === "table" ? "table" : "board";

  return (
    <div data-pipeline="" className="grid gap-5">
      {header(
        <ViewSwitch
          view={view}
          onChange={(next) => onSearch({ view: next === "table" ? "table" : undefined })}
        />,
      )}
      <FilterBar brand={brand} search={search} onSearch={onSearch} />
      {view === "table" ? (
        <TableView
          brand={brand}
          filters={filters}
          stage={search.stage}
          sort={search.sort ?? "recent"}
          filtered={filtered}
          phone={phone}
          highlighted={highlighted}
          live={live}
          onSort={(sort) => onSearch({ sort: sort === "recent" ? undefined : sort })}
          onOpen={onOpenLead}
          onIntent={onIntent}
          onMove={onMove}
          onClearFilters={clear}
          onAskAssistant={onAskAssistant}
        />
      ) : (
        <BoardView
          brand={brand}
          filters={filters}
          filtered={filtered}
          phone={phone}
          highlighted={highlighted}
          live={live}
          animateMoves={animating}
          onOpen={onOpenLead}
          onIntent={onIntent}
          onMove={onMove}
          onClearFilters={clear}
          onAskAssistant={onAskAssistant}
          staticDrag={staticDrag}
        />
      )}
      {drawerId ? (
        <Suspense fallback={null}>
          <LeadDrawer
            brand={brand}
            id={drawerId}
            open={search.lead !== undefined}
            phone={phone}
            onClose={onCloseLead}
            onMove={(card, to) => onMove(card, to, "drawer")}
          />
        </Suspense>
      ) : null}
    </div>
  );
}
