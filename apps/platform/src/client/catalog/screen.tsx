import type { CatalogItem } from "@orvix-ai-crm/contracts";
import { Button, useToast } from "@orvix-ai-crm/ui";
import { keepPreviousData, useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import Plus from "lucide-react/icons/plus";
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
import type { OrvixBrand } from "../shell/brand-types";
import { term } from "../shell/brands";
import { useDelayedDeletes } from "../shell/delayed-delete";
import { useMediaQuery } from "../shell/hooks";
import { useCatalogEnv } from "./api";
import type { EditorPreview } from "./editor";
import { CatalogFilters, SORT_LABELS, ViewSwitch } from "./filters";
import { categoryLabel, countText, intervalLabel, noun, toastTitle } from "./format";
import { cardsOf, catalogItemQuery, catalogListQuery, refetchCatalog } from "./queries";
import {
  type CatalogPatch,
  type CatalogSearch,
  catalogRequest,
  clearedPatch,
  effectiveSort,
  isFiltered,
} from "./search";
import type { CatalogSpec } from "./spec";
import { CatalogEmpty, CatalogError } from "./states";
import { GridView, TableView } from "./views";

/**
 * The catalog page body (ADR-0020; design-system §11 "Catalog"), router-agnostic so the state
 * pages render it too: the view switcher and "New <property>" (into the header's actions), the
 * filters with their chips and count, the grid or table over one paged query, and the editor
 * (loaded on intent, kept mounted while it animates out). Deletes are delayed with Undo (D7):
 * focus moves to the next card, and back to the restored one after Undo.
 */

const ListingEditor = lazy(() => import("./editor"));
export const prefetchListingEditor = (): void => void import("./editor");

export interface CatalogScreenProps {
  brand: OrvixBrand;
  spec: CatalogSpec;
  search: CatalogSearch;
  /** Writes to the URL (replace, no scroll reset). Must be stable. */
  onSearch: (patch: CatalogPatch) => void;
  /** Opens `?item=<id>` (or `new`). */
  onOpenItem: (id: string) => void;
  onCloseItem: () => void;
  /** After a save that changed the ID (a copy-on-write edit) or created an item: replace `item`. */
  onFollowItem: (id: string) => void;
  header: (actions: ReactNode) => ReactNode;
  /** State pages: the editor in a fixed state. */
  editorPreview?: EditorPreview;
}

/** Focus a card's (or row's) open button, or the fallback, once the list has re-rendered. */
function focusLater(selector: string, fallback?: string) {
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      const target =
        document.querySelector<HTMLElement>(selector) ??
        (fallback ? document.querySelector<HTMLElement>(fallback) : null);
      target?.focus();
    }),
  );
}

export function CatalogScreen({
  brand,
  spec,
  search,
  onSearch,
  onOpenItem,
  onCloseItem,
  onFollowItem,
  header,
  editorPreview,
}: CatalogScreenProps) {
  const phone = !useMediaQuery("(min-width: 768px)");
  const env = useCatalogEnv();
  const client = useQueryClient();
  const toast = useToast();
  const deletes = useDelayedDeletes();

  const request = useMemo(() => {
    const { cursor: _cursor, ...rest } = catalogRequest(search, spec);
    return rest;
  }, [search, spec]);
  const list = useInfiniteQuery({
    ...catalogListQuery(env, request, deletes),
    placeholderData: keepPreviousData,
  });
  const items = list.data ? cardsOf(list.data) : undefined;
  // What the rows on screen answer: while new results load, the last ones stay (1.11c, C8).
  const asked = JSON.stringify(request);
  const [question, setQuestion] = useState(asked);
  if (!list.isPlaceholderData && question !== asked) setQuestion(asked);
  const more = list.hasNextPage === true;
  const count = items ? countText(brand, items.length, more) : "";
  const filtered = isFiltered(search);
  const clear = useCallback(() => onSearch(clearedPatch(search)), [onSearch, search]);
  const view = search.view === "table" ? "table" : "grid";
  const sort = effectiveSort(search);

  const onIntent = useCallback(
    (id: string) => {
      prefetchListingEditor();
      void client.prefetchQuery(catalogItemQuery(env, id));
    },
    [client, env],
  );

  // The editor stays mounted with its last item while it animates out.
  const [editorId, setEditorId] = useState(search.item);
  useEffect(() => {
    if (search.item) setEditorId(search.item);
  }, [search.item]);

  const one = noun(brand, 1);
  // After a delete, the sheet hands focus to the next card (the deleted one is gone).
  const afterClose = useRef<string | null>(null);
  const focusAfterClose = useCallback(() => {
    const selector = afterClose.current;
    afterClose.current = null;
    return selector ? document.querySelector<HTMLElement>(selector) : null;
  }, []);
  const onDelete = useCallback(
    (item: CatalogItem) => {
      const order = items?.map((card) => card.id) ?? [];
      const at = order.indexOf(item.id);
      const next = order[at + 1] ?? order[at - 1];
      deletes.start(
        {
          id: item.id,
          deleted: `Deleted ${toastTitle(item.title)}`,
          failed: `Couldn't delete ${toastTitle(item.title)}`,
          send: ({ keepalive }) => env.api.remove(item.id, { keepalive }),
          settle: () => refetchCatalog(client),
          onUndo: () => focusLater(`[data-open-for="${CSS.escape(item.id)}"]`),
        },
        toast,
      );
      afterClose.current = next ? `[data-open-for="${CSS.escape(next)}"]` : "[data-new-item]";
      onCloseItem();
      focusLater(next ? `[data-open-for="${CSS.escape(next)}"]` : "[data-new-item]", "main h1");
    },
    [items, deletes, env, client, toast, onCloseItem],
  );

  const caption = [
    term(brand, "catalogItem"),
    search.category ? categoryLabel(spec, search.category) : null,
    search.interval ? intervalLabel(spec, search.interval) : null,
    `sorted by ${SORT_LABELS[sort].toLowerCase()}`,
  ]
    .filter(Boolean)
    .join(", ");
  const anyInherited = items?.some((card) => card.origin === "inherited") ?? false;

  let body: ReactNode;
  if (list.isError && list.data === undefined) {
    body = <CatalogError brand={brand} error={list.error} onRetry={() => void list.refetch()} />;
  } else if (items !== undefined && items.length === 0) {
    body = (
      <CatalogEmpty
        brand={brand}
        filtered={filtered}
        onClearFilters={clear}
        onNew={() => onOpenItem("new")}
      />
    );
  } else {
    const viewProps = {
      brand,
      spec,
      items,
      hasMore: more,
      loadingMore: list.isFetchingNextPage,
      onMore: () => void list.fetchNextPage(),
      onOpen: onOpenItem,
      onIntent,
    };
    body =
      view === "table" ? (
        <TableView
          {...viewProps}
          sort={sort}
          priceSortable={search.interval !== undefined}
          onSort={(next) => onSearch({ sort: next === "newest" ? undefined : next })}
          phone={phone}
          caption={caption}
          question={question}
        />
      ) : (
        <GridView {...viewProps} />
      );
  }

  return (
    <div data-catalog="" className="grid gap-5">
      {header(
        <>
          <ViewSwitch
            view={view}
            onChange={(next) => onSearch({ view: next === "table" ? "table" : undefined })}
          />
          <Button size="sm" variant="smoked" onClick={() => onOpenItem("new")} data-new-item="">
            <Plus aria-hidden="true" />
            New {one}
          </Button>
        </>,
      )}
      <CatalogFilters
        brand={brand}
        spec={spec}
        search={search}
        onSearch={onSearch}
        phone={phone}
        count={count}
      />
      {anyInherited ? (
        <p data-slot="catalog-note" className="-mt-2 m-0 text-muted-foreground text-small">
          From demo marks shared sample {noun(brand)}. Editing one saves your own copy; deleting one
          hides it for you only.
        </p>
      ) : null}
      {body}
      {editorId ? (
        <Suspense fallback={null}>
          <ListingEditor
            key={editorId}
            brand={brand}
            spec={spec}
            id={editorId}
            open={search.item !== undefined}
            phone={phone}
            onClose={onCloseItem}
            onSaved={(item, created, wasInherited) => {
              toast.add({
                title: created
                  ? `Added ${toastTitle(item.title)}`
                  : wasInherited
                    ? `Saved your copy of ${toastTitle(item.title)}`
                    : `Saved ${toastTitle(item.title)}`,
                ...(wasInherited
                  ? { description: "Other visitors still see the demo original." }
                  : {}),
                type: "success",
              });
              if (item.id !== editorId) {
                setEditorId(item.id);
                onFollowItem(item.id);
              }
            }}
            onDelete={onDelete}
            focusAfterClose={focusAfterClose}
            preview={editorPreview}
          />
        </Suspense>
      ) : null}
    </div>
  );
}
