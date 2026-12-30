import type { CatalogCard } from "@orvix-ai-crm/contracts";
import {
  Button,
  cn,
  ListingCover,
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
import { useRef } from "react";
import type { OrvixBrand } from "../shell/brand-types";
import { term } from "../shell/brands";
import { useFlip } from "../shell/flip";
import { cardPrice, categoryLabel } from "./format";
import { ListingCardView } from "./listing-card";
import type { CatalogSort } from "./search";
import { type CatalogFieldSpec, type CatalogSpec, fieldOf } from "./spec";

/**
 * The grid and the table (design-system §11 "Catalog"; ADR-0020 D4). Both render the page's one
 * paged query. Loading shows placeholders of the final size, and the table appears whole once its
 * data is in (an auto-layout table re-sizes its columns when data replaces skeleton rows). Cards
 * carry no dates (the `CatalogCard` contract), so "Newest" lives in the Sort control only.
 */

export interface ViewProps {
  brand: OrvixBrand;
  spec: CatalogSpec;
  items: CatalogCard[] | undefined;
  hasMore: boolean;
  loadingMore: boolean;
  onMore: () => void;
  onOpen: (id: string) => void;
  onIntent: (id: string) => void;
}

function More({
  hasMore,
  loadingMore,
  onMore,
}: Pick<ViewProps, "hasMore" | "loadingMore" | "onMore">) {
  return hasMore ? (
    <Button
      variant="ghost"
      size="sm"
      loading={loadingMore}
      onClick={onMore}
      className="justify-self-center"
    >
      Load more
    </Button>
  ) : null;
}

const GRID = "m-0 grid list-none gap-4 p-0 sm:grid-cols-2 xl:grid-cols-3";

export function GridView(props: ViewProps) {
  const { brand, spec, items } = props;
  const list = useRef<HTMLUListElement>(null);
  useFlip(list, items?.map((card) => card.id) ?? []);
  if (items === undefined) return <GridSkeleton />;
  return (
    <section aria-label={term(brand, "catalogItem")} className="grid gap-4">
      <ul ref={list} className={GRID}>
        {items.map((card) => (
          <li key={card.id} data-flip-key={card.id} className="min-w-0">
            <ListingCardView
              brand={brand}
              spec={spec}
              card={card}
              onOpen={props.onOpen}
              onIntent={props.onIntent}
            />
          </li>
        ))}
      </ul>
      <More {...props} />
    </section>
  );
}

export function GridSkeleton() {
  return (
    <ul aria-hidden="true" data-slot="catalog-skeleton" className={GRID}>
      {["a", "b", "c", "d", "e", "f"].map((k) => (
        <li key={k} className="card grid gap-3 overflow-hidden p-0">
          <Skeleton className="aspect-[3/2] w-full rounded-none" />
          <div className="grid gap-2 px-4 pb-4">
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-3 w-1/3" />
            <Skeleton className="h-3 w-5/6" />
            <Skeleton className="h-3 w-1/2" />
            <Skeleton className="mt-1 h-6 w-24 rounded-capsule" />
          </div>
        </li>
      ))}
    </ul>
  );
}

export interface TableProps extends ViewProps {
  sort: CatalogSort;
  /** Price sorts only once an interval is chosen (owner note 1). */
  priceSortable: boolean;
  onSort: (sort: CatalogSort | undefined) => void;
  phone: boolean;
  caption: string;
  /** What the rows answer: the filters, the search and the sort they came with (`useFlip`). */
  question: string;
}

function fieldValue(field: CatalogFieldSpec, card: CatalogCard, locale: string): string {
  const value = card.attributes[field.key];
  if (value === undefined || value === null) return "—";
  if (field.type === "enum") return field.options.find((o) => o.value === value)?.label ?? "—";
  if (typeof value === "number") {
    const text = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(value);
    return "unit" in field && field.unit ? `${text} ${field.unit}` : text;
  }
  return String(value);
}

/**
 * Each row's line belongs to its cells, so it moves with the row: collapsed borders are the table's
 * own, and stay where they are while a row glides (1.11c, C8).
 */
const ownLines =
  "border-separate border-spacing-0 [&_tr]:border-b-0 [&_tr>*]:border-hairline [&_tr>*]:border-b [&_thead]:border-b-0 [&_thead_tr>*]:border-border [&_tbody>tr:last-child>*]:border-b-0";

/** 10 px beside each cell instead of 12: with it, all eight columns fit at 1440 px (1.14a). */
const slim = "px-2.5";

export function TableView(props: TableProps) {
  const { brand, spec, items, sort, priceSortable, onSort, phone } = props;
  const body = useRef<HTMLTableSectionElement>(null);
  useFlip(body, phone ? [] : (items?.map((card) => card.id) ?? []), props.question);
  if (phone) {
    if (items === undefined) return <GridSkeleton />;
    return <GridView {...props} />;
  }
  if (items === undefined) return <TableSkeleton />;
  const priceSort: SortDirection | undefined =
    sort === "price_asc" ? "ascending" : sort === "price_desc" ? "descending" : undefined;
  const columns = spec.cardFields.flatMap((key) => {
    const field = fieldOf(spec, key);
    return field ? [field] : [];
  });
  return (
    <div className="grid gap-3">
      <Table caption={props.caption} className={ownLines}>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className={cn(slim, "min-w-56")}>{term(brand, "catalogItem", 1)}</TableHead>
            <TableHead className={slim}>Type</TableHead>
            {priceSortable ? (
              <TableHead
                className={slim}
                sorted={priceSort}
                onSort={() => onSort(sort === "price_asc" ? "price_desc" : "price_asc")}
              >
                Price
              </TableHead>
            ) : (
              <TableHead className={slim}>Price</TableHead>
            )}
            {columns.map((field) => (
              <TableHead key={field.key} className={slim}>
                {field.label}
              </TableHead>
            ))}
            <TableHead className={slim}>Status</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody ref={body}>
          {items.map((card) => (
            <TableRow
              key={card.id}
              data-row={card.id}
              data-flip-key={card.id}
              onPointerEnter={() => props.onIntent(card.id)}
            >
              <TableCell className={cn(slim, "min-w-56")}>
                <div className="flex items-center gap-3">
                  <ListingCover
                    image={card.coverImage}
                    hasVideo={card.hasVideo}
                    variant="thumb"
                    sizes="3.5rem"
                    className="w-14 shrink-0"
                  />
                  <button
                    type="button"
                    data-open-for={card.id}
                    onClick={() => props.onOpen(card.id)}
                    onFocus={() => props.onIntent(card.id)}
                    className="hit-area grid min-h-6 min-w-0 rounded-[4px] text-start font-[600] text-foreground hover:text-link pointer-coarse:min-h-11"
                  >
                    {/* Narrower since 1.14a, so the whole name is there on hover (as Pipeline's intent). */}
                    <span className="truncate text-ui" title={card.title}>
                      {card.title}
                    </span>
                    {/* Always a second line, so every row has one height. */}
                    <span className="truncate font-[400] text-caption text-muted-foreground">
                      {card.locationLabel ?? "No address"}
                    </span>
                  </button>
                </div>
              </TableCell>
              <TableCell className={cn(slim, "whitespace-nowrap text-small")}>
                {categoryLabel(spec, card.category)}
              </TableCell>
              <TableCell className={cn(slim, "whitespace-nowrap tabular-nums")}>
                {cardPrice(card, brand.locale)}
              </TableCell>
              {columns.map((field) => (
                <TableCell
                  key={field.key}
                  className={cn(slim, "whitespace-nowrap text-small tabular-nums")}
                >
                  {fieldValue(field, card, brand.locale)}
                </TableCell>
              ))}
              <TableCell className={slim}>
                <span className="inline-flex flex-nowrap items-center gap-1.5 whitespace-nowrap">
                  {card.active ? (
                    <span className="text-small">Shown</span>
                  ) : (
                    <StatusBadge tone="neutral">Hidden</StatusBadge>
                  )}
                  {card.origin === "inherited" ? (
                    <StatusBadge tone="demo">From demo</StatusBadge>
                  ) : null}
                </span>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <More {...props} />
    </div>
  );
}

function TableSkeleton() {
  return (
    <div aria-hidden="true" data-slot="table-skeleton" className="card grid gap-0 p-0">
      {["h", "a", "b", "c", "d", "e", "f"].map((k) => (
        <div
          key={k}
          className="flex h-16 items-center gap-6 border-hairline border-b px-4 last:border-b-0"
        >
          <Skeleton className="h-9 w-14 rounded-[6px]" />
          <Skeleton className="h-3.5 w-44" />
          <Skeleton className="h-3 w-20" />
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-3 flex-1" />
        </div>
      ))}
    </div>
  );
}
