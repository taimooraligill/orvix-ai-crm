import catalogSpecs from "virtual:orvix-catalog";
import { createFileRoute, useNavigate, useRouter } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef } from "react";
import { CatalogScreen } from "../../catalog/screen";
import {
  type CatalogPatch,
  type CatalogSearch,
  parseCatalogSearch,
  patchSearch,
} from "../../catalog/search";
import { WorkspaceRouteError, WorkspaceUnavailable } from "../../shell/errors";
import { WorkspaceHeader } from "../../shell/page";
import type { WorkspaceSearch } from "../../shell/search";
import { useWorkspace } from "../../shell/workspace";

/**
 * `/app/catalog` (1.10a; ADR-0020): the grid or table, filters in the URL, and the listing editor
 * at `?item=<id>` (or `new`), a search param like the client drawer (a path param would get HTTP
 * 404 under `404-page`, ADR-0017 "Revision 1.7"). The editor follows ADR-0019's owner notes: it
 * never shares the screen with a panel, opening pushes one history entry, closing goes back when
 * this page opened it (otherwise replaces), and every other param survives.
 */
export const Route = createFileRoute("/app/catalog")({
  validateSearch: (raw: Record<string, unknown>) => parseCatalogSearch(raw),
  component: CatalogPage,
  errorComponent: WorkspaceRouteError,
});

type Search = CatalogSearch & WorkspaceSearch;

function CatalogPage() {
  const { brand, panels, closePanels, registerPropertyOpener } = useWorkspace();
  const spec = catalogSpecs[brand.key];
  // The router hands a page its parent's raw params as well, so one this page's parser dropped would
  // still be here: read them through the parser, once per change (the screen builds its request from it).
  const raw = Route.useSearch();
  const search = useMemo(() => parseCatalogSearch({ ...raw }), [raw]);
  const navigate = useNavigate();
  const router = useRouter();
  const openedHere = useRef(false);

  const go = useCallback(
    (patch: CatalogPatch & { panel?: "ai" | "appearance" | undefined }, replace: boolean) =>
      void navigate({
        to: "/app/catalog",
        // The router merges every route's search type; this page's own keys are what it patches.
        search: (prev: Record<string, unknown>) => patchSearch(prev, patch) as Search,
        replace,
        resetScroll: false,
      }),
    [navigate],
  );
  const onSearch = useCallback((patch: CatalogPatch) => go(patch, true), [go]);
  const onOpenItem = useCallback(
    (id: string) => {
      closePanels();
      openedHere.current = true;
      go({ item: id, panel: undefined }, false);
    },
    [closePanels, go],
  );
  const closeItem = useCallback(
    (how: "user" | { panel: "ai" | "appearance" }) => {
      const back = how === "user" && openedHere.current;
      openedHere.current = false;
      if (back) router.history.back();
      else go({ item: undefined, ...(how === "user" ? {} : { panel: how.panel }) }, true);
    },
    [go, router],
  );
  const onCloseItem = useCallback(() => closeItem("user"), [closeItem]);
  // A save that made a copy with a new ID (or created one) swaps the param in place.
  const onFollowItem = useCallback((id: string) => go({ item: id }, true), [go]);
  useEffect(() => registerPropertyOpener(onOpenItem), [registerPropertyOpener, onOpenItem]);
  useEffect(() => {
    if (search.item === undefined) openedHere.current = false;
  }, [search.item]);

  // A deep link to an item closes any panel the URL also asked for; only on arrival.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs once per page visit.
  useEffect(() => {
    if (search.item !== undefined && (panels.ai || panels.appearance)) {
      closePanels();
      go({ panel: undefined }, true);
    }
  }, []);
  // A panel opened while the editor is open closes the editor (the guard asked first, D9).
  const before = useRef(panels);
  useEffect(() => {
    const ai = panels.ai && !before.current.ai;
    const appearance = panels.appearance && !before.current.appearance;
    before.current = panels;
    if ((ai || appearance) && search.item !== undefined) {
      closeItem({ panel: ai ? "ai" : "appearance" });
    }
  }, [panels, search.item, closeItem]);

  if (!spec) return <WorkspaceUnavailable reason="brand" />;
  return (
    <CatalogScreen
      brand={brand}
      spec={spec}
      search={search}
      onSearch={onSearch}
      onOpenItem={onOpenItem}
      onCloseItem={onCloseItem}
      onFollowItem={onFollowItem}
      header={(actions) => <WorkspaceHeader id="catalog" actions={actions} />}
    />
  );
}
