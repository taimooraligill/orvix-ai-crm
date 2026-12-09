import type { LeadCard } from "@orvix-ai-crm/contracts";
import { LEAD_STAGES } from "@orvix-ai-crm/contracts/values";
import { Board, type BoardColumnView, Button, Skeleton } from "@orvix-ai-crm/ui";
import type { OrvixBrand } from "../shell/brand-types";
import { usePipelineEnv } from "./api";
import { itemsOf } from "./cache";
import { countLabel, leadName, leadNoun, stageLabel } from "./format";
import { LeadCardView } from "./lead-card";
import { type LeadList, useLeadList } from "./queries";
import type { LeadStage, PipelineFilters } from "./search";
import { ListEmpty, ListError } from "./states";

/**
 * The board (ADR-0019 D6): one paged query per stage with the shared filters, most recent first;
 * counts with "+" while more pages exist; Load more per column. Phones get the tabs layout (D5).
 */

export interface BoardViewProps {
  brand: OrvixBrand;
  filters: PipelineFilters;
  filtered: boolean;
  phone: boolean;
  highlighted: ReadonlySet<string>;
  /** Changed elsewhere (1.9b): they glide and their tint fades. */
  live?: ReadonlySet<string>;
  /** A live change is landing: every moved card glides (1.9b). */
  animateMoves?: boolean;
  onOpen: (id: string) => void;
  onIntent: (id: string) => void;
  onMove: (card: LeadCard, to: LeadStage, via: "menu" | "drag") => void;
  onClearFilters: () => void;
  onAskAssistant?: () => void;
  /** Preview pages: a static mid-drag look. */
  staticDrag?: { itemId: string; overColumnId: string };
}

export function BoardView(props: BoardViewProps) {
  const { brand, filters, filtered, phone, highlighted, onOpen, onIntent, onMove } = props;
  const env = usePipelineEnv();
  const now = env.now();
  // One query per fixed stage; the record type makes a missing stage a type error.
  const lists: Record<LeadStage, LeadList> = {
    new: useLeadList(env, { ...filters, stage: "new" }),
    qualified: useLeadList(env, { ...filters, stage: "qualified" }),
    booked: useLeadList(env, { ...filters, stage: "booked" }),
    won: useLeadList(env, { ...filters, stage: "won" }),
    lost: useLeadList(env, { ...filters, stage: "lost" }),
  };
  const all = LEAD_STAGES.map((stage) => lists[stage]);
  const failed = all.find((list) => list.isError && list.data === undefined);
  if (failed) {
    return (
      <ListError
        brand={brand}
        error={failed.error}
        onRetry={() => {
          for (const list of all) if (list.isError) void list.refetch();
        }}
      />
    );
  }
  const loaded = all.every((list) => list.data !== undefined);
  const total = all.reduce((sum, list) => sum + itemsOf(list.data).length, 0);
  if (loaded && total === 0) {
    return (
      <ListEmpty
        brand={brand}
        filtered={filtered}
        onClearFilters={props.onClearFilters}
        onAskAssistant={props.onAskAssistant}
      />
    );
  }

  const byId = new Map<string, LeadCard>();
  const columns: BoardColumnView<LeadCard>[] = LEAD_STAGES.map((stage) => {
    const list = lists[stage];
    const items = itemsOf(list.data);
    for (const item of items) byId.set(item.id, item);
    const more = list.hasNextPage === true;
    return {
      id: stage,
      label: stageLabel(brand, stage),
      count: `${items.length}${more ? "+" : ""}`,
      countLabel: countLabel(brand, items.length, more),
      items,
      empty: (
        <p className="m-0 px-1 pb-1 text-muted-foreground text-small">No {leadNoun(brand)} here</p>
      ),
      footer: more ? (
        <Button
          variant="ghost"
          size="sm"
          loading={list.isFetchingNextPage}
          onClick={() => void list.fetchNextPage()}
          className="justify-self-center"
        >
          Load more
        </Button>
      ) : null,
      placeholder: list.data === undefined ? <ColumnSkeleton /> : undefined,
    };
  });

  return (
    <Board
      label="Pipeline board"
      columns={columns}
      getId={(card) => card.id}
      getLabel={(card) => leadName(brand, card)}
      layout={phone ? "tabs" : "columns"}
      draggable={!phone}
      highlighted={highlighted}
      live={props.live}
      animateMoves={props.animateMoves}
      staticDrag={props.staticDrag}
      text={{
        dropHint: (column) => `Move to ${column}`,
        pickedUp: (name, column) => `Picked up ${name} in ${column}.`,
        over: (_name, column) => `Over ${column}.`,
        cancelled: (name, column) => `${name} stays in ${column}.`,
      }}
      onMove={(id, to) => {
        const card = byId.get(id);
        if (card) onMove(card, to as LeadStage, "drag");
      }}
      renderCard={(card) => (
        <LeadCardView
          brand={brand}
          card={card}
          now={now}
          onOpen={onOpen}
          onIntent={onIntent}
          onMove={(c, to) => onMove(c, to, "menu")}
        />
      )}
    />
  );
}

/** Three cards of the final size per loading column (CLS 0 from loading to loaded). */
function ColumnSkeleton() {
  return (
    <ul aria-hidden="true" className="m-0 grid list-none gap-2 p-0">
      {["a", "b", "c"].map((k) => (
        <li key={k} className="grid gap-2 rounded-control border border-border bg-surface p-3">
          <Skeleton className="h-4 w-3/4" />
          <Skeleton className="h-3 w-full" />
          <Skeleton className="h-3 w-1/2" />
          <Skeleton className="h-3 w-1/3" />
        </li>
      ))}
    </ul>
  );
}
