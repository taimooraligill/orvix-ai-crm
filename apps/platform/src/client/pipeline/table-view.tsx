import type { LeadCard } from "@orvix-ai-crm/contracts";
import {
  Button,
  MenuItem,
  MoveMenu,
  Skeleton,
  type SortDirection,
  StatusBadge,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@orvix-ai-crm/ui";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import type { OrvixBrand } from "../shell/brand-types";
import { usePipelineEnv } from "./api";
import { itemsOf } from "./cache";
import {
  absoluteTime,
  budgetLabel,
  leadName,
  leadNoun,
  relativeTime,
  stageLabel,
  URGENCY_OPTION_LABELS,
} from "./format";
import { LeadCardView, stageOptions } from "./lead-card";
import { leadListQuery } from "./queries";
import type { LeadSort, LeadStage, PipelineFilters } from "./search";
import { ListEmpty, ListError } from "./states";

/**
 * The table view (design-system §11 "Pipeline"): one paged query with the filters, the optional
 * stage and the sort (server-side, ADR-0014 "Revision 1.9"). Sortable headers each sort one way;
 * the sorted one carries `aria-sort`. Below 768 px it becomes a stacked list of cards.
 */

/** Each sortable column's fixed direction. */
const SORTS: Record<LeadSort, SortDirection> = {
  recent: "descending",
  score: "descending",
  name: "ascending",
  next_showing: "ascending",
};

export const SORT_LABELS: Record<LeadSort, string> = {
  recent: "Last updated",
  score: "Score",
  name: "Name",
  next_showing: "Next showing",
};

export interface TableViewProps {
  brand: OrvixBrand;
  filters: PipelineFilters;
  stage: LeadStage | undefined;
  sort: LeadSort;
  filtered: boolean;
  phone: boolean;
  highlighted: ReadonlySet<string>;
  /** Changed elsewhere (1.9b): tinted like a move made here (rows and stacked cards don't glide). */
  live?: ReadonlySet<string>;
  onSort: (sort: LeadSort) => void;
  onOpen: (id: string) => void;
  onIntent: (id: string) => void;
  onMove: (card: LeadCard, to: LeadStage, via: "menu") => void;
  onClearFilters: () => void;
  onAskAssistant?: () => void;
}

export function TableView(props: TableViewProps) {
  const { brand, filters, stage, sort, phone, onOpen, onIntent, onMove } = props;
  const highlighted = useMemo(
    () =>
      props.live && props.live.size > 0
        ? new Set([...props.highlighted, ...props.live])
        : props.highlighted,
    [props.highlighted, props.live],
  );
  const env = usePipelineEnv();
  const now = env.now();
  const list = useInfiniteQuery(
    leadListQuery(env, {
      ...filters,
      ...(stage ? { stage } : {}),
      ...(sort === "recent" ? {} : { sort }),
    }),
  );
  if (list.isError && list.data === undefined) {
    return <ListError brand={brand} error={list.error} onRetry={() => void list.refetch()} />;
  }
  const items = itemsOf(list.data);
  if (list.data !== undefined && items.length === 0) {
    return (
      <ListEmpty
        brand={brand}
        filtered={props.filtered}
        onClearFilters={props.onClearFilters}
        onAskAssistant={props.onAskAssistant}
      />
    );
  }
  const more = list.hasNextPage ? (
    <Button
      variant="ghost"
      size="sm"
      loading={list.isFetchingNextPage}
      onClick={() => void list.fetchNextPage()}
      className="justify-self-center"
    >
      Load more
    </Button>
  ) : null;

  if (phone) {
    return (
      <section
        aria-label={`${leadNoun(brand)}, sorted by ${SORT_LABELS[sort].toLowerCase()}`}
        className="grid gap-2.5"
      >
        {list.data === undefined ? (
          <PhoneSkeleton />
        ) : (
          <ul className="m-0 grid list-none gap-2 p-0">
            {items.map((card) => (
              <li
                key={card.id}
                data-slot="board-item"
                data-item={card.id}
                data-highlight={highlighted.has(card.id) ? "" : undefined}
                className="board-item relative"
              >
                <LeadCardView
                  brand={brand}
                  card={card}
                  now={now}
                  showStage
                  onOpen={onOpen}
                  onIntent={onIntent}
                  onMove={(c, to) => onMove(c, to, "menu")}
                />
              </li>
            ))}
          </ul>
        )}
        {more}
      </section>
    );
  }

  const head = (key: LeadSort, label: string, className?: string) => (
    <TableHead
      className={className}
      sorted={sort === key ? SORTS[key] : undefined}
      onSort={() => props.onSort(key)}
    >
      {label}
    </TableHead>
  );
  const caption = [
    `${leadNoun(brand).replace(/^./, (c) => c.toLocaleUpperCase(brand.locale))}`,
    stage ? `in ${stageLabel(brand, stage)}` : null,
    `sorted by ${SORT_LABELS[sort].toLowerCase()}`,
  ]
    .filter(Boolean)
    .join(", ");

  // Loading: a block of placeholder rows, not a table. An auto-layout table re-sizes its columns
  // when the data arrives, which would move its header (a layout shift); the real table instead
  // appears whole.
  if (list.data === undefined) return <TableSkeleton />;
  return (
    <div className="grid gap-3">
      <Table caption={caption}>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            {head("name", "Name")}
            <TableHead>Stage</TableHead>
            <TableHead className="min-w-56">Intent</TableHead>
            <TableHead>Budget</TableHead>
            <TableHead>Urgency</TableHead>
            {head("score", "Score")}
            {head("next_showing", "Next showing")}
            {head("recent", "Updated")}
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((card) => (
            <Row
              key={card.id}
              brand={brand}
              card={card}
              now={now}
              highlighted={highlighted.has(card.id)}
              onOpen={onOpen}
              onIntent={onIntent}
              onMove={onMove}
            />
          ))}
        </TableBody>
      </Table>
      {more}
    </div>
  );
}

function Row({
  brand,
  card,
  now,
  highlighted,
  onOpen,
  onIntent,
  onMove,
}: {
  brand: OrvixBrand;
  card: LeadCard;
  now: number;
  highlighted: boolean;
  onOpen: (id: string) => void;
  onIntent: (id: string) => void;
  onMove: (card: LeadCard, to: LeadStage, via: "menu") => void;
}) {
  const name = leadName(brand, card);
  const stage = stageLabel(brand, card.stage);
  return (
    <TableRow
      data-row={card.id}
      data-highlight={highlighted ? "" : undefined}
      onPointerEnter={() => onIntent(card.id)}
      className="data-highlight:bg-soft"
    >
      <TableCell className="min-w-48">
        <button
          type="button"
          data-open-for={card.id}
          onClick={() => onOpen(card.id)}
          onFocus={() => onIntent(card.id)}
          className="hit-area grid min-h-6 rounded-[4px] text-start font-[600] text-foreground hover:text-link pointer-coarse:min-h-11"
        >
          <span className="text-ui">{name}</span>
          {/* Always a second line, so every row (and its skeleton) has one height: CLS 0. */}
          <span className="font-[400] text-caption text-muted-foreground">
            {card.name ? (card.email ?? "No email given") : "No name given"}
          </span>
        </button>
      </TableCell>
      <TableCell>
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
          <StatusBadge tone="neutral">{stage}</StatusBadge>
          <MoveMenu
            label={`Move ${name}, now in ${stage}`}
            groupLabel="Move to"
            value={card.stage}
            options={stageOptions(brand)}
            onMove={(to) => onMove(card, to as LeadStage, "menu")}
            triggerProps={{ "data-move-for": card.id }}
          >
            <MenuItem onClick={() => onOpen(card.id)}>Open details</MenuItem>
          </MoveMenu>
        </span>
      </TableCell>
      <TableCell className="max-w-72 text-muted-foreground text-small">
        <span className="block truncate" title={card.intent ?? undefined}>
          {card.intent ?? "—"}
        </span>
      </TableCell>
      <TableCell className="whitespace-nowrap tabular-nums">
        {budgetLabel(brand, card) ?? "—"}
      </TableCell>
      <TableCell className="whitespace-nowrap text-small">
        {card.urgency ? URGENCY_OPTION_LABELS[card.urgency] : "—"}
      </TableCell>
      <TableCell className="tabular-nums">{card.score ?? "—"}</TableCell>
      <TableCell className="whitespace-nowrap text-small">
        {card.nextBooking?.label ?? "—"}
      </TableCell>
      <TableCell className="whitespace-nowrap text-muted-foreground text-small">
        <time dateTime={card.updatedAt} title={absoluteTime(brand.locale, card.updatedAt)}>
          {relativeTime(brand.locale, card.updatedAt, now)}
        </time>
      </TableCell>
    </TableRow>
  );
}

function PhoneSkeleton() {
  return (
    <ul aria-hidden="true" className="m-0 grid list-none gap-2 p-0">
      {["a", "b", "c", "d"].map((k) => (
        <li key={k} className="grid gap-2 rounded-control border border-border bg-surface p-3">
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="h-5 w-24 rounded-capsule" />
          <Skeleton className="h-3 w-full" />
          <Skeleton className="h-3 w-1/3" />
        </li>
      ))}
    </ul>
  );
}

function TableSkeleton() {
  return (
    <div aria-hidden="true" data-slot="table-skeleton" className="card grid gap-0 p-0">
      {["h", "a", "b", "c", "d", "e", "f"].map((k) => (
        <div
          key={k}
          className="flex h-13 items-center gap-6 border-hairline border-b px-4 last:border-b-0"
        >
          <Skeleton className="h-3.5 w-36" />
          <Skeleton className="h-5 w-24 rounded-capsule" />
          <Skeleton className="h-3 flex-1" />
          <Skeleton className="h-3 w-20" />
          <Skeleton className="h-3 w-16" />
        </div>
      ))}
    </div>
  );
}
