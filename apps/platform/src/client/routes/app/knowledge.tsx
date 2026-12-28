import { createFileRoute, useNavigate, useRouter } from "@tanstack/react-router";
import { useCallback, useEffect, useRef } from "react";
import { KnowledgeScreen } from "../../knowledge/screen";
import { type KnowledgeSearch, parseKnowledgeSearch } from "../../knowledge/search";
import { WorkspaceRouteError } from "../../shell/errors";
import { WorkspaceHeader } from "../../shell/page";
import type { WorkspaceSearch } from "../../shell/search";
import { useWorkspace } from "../../shell/workspace";

/**
 * `/app/knowledge` (1.10b; ADR-0020 D10–D12): the documents list, the upload capsule, and the
 * document editor at `?doc=<id>` (or `new`), a search param like the listing editor's (a path param
 * would get HTTP 404 under `404-page`, ADR-0017 "Revision 1.7"). The editor follows ADR-0019's owner
 * notes: it never shares the screen with a panel, opening pushes one history entry, closing goes
 * back when this page opened it (otherwise replaces), and every other param survives.
 */
export const Route = createFileRoute("/app/knowledge")({
  validateSearch: (raw: Record<string, unknown>) => parseKnowledgeSearch(raw),
  component: KnowledgePage,
  errorComponent: WorkspaceRouteError,
});

type Search = KnowledgeSearch & WorkspaceSearch;
type Patch = { doc?: string | undefined; panel?: "ai" | "appearance" | undefined };

function KnowledgePage() {
  const { brand, panels, closePanels } = useWorkspace();
  // The router hands a page its parent's raw params as well, so one this page's parser dropped would
  // still be here: read them through the parser.
  const search = parseKnowledgeSearch({ ...Route.useSearch() });
  const navigate = useNavigate();
  const router = useRouter();
  const openedHere = useRef(false);

  const go = useCallback(
    (patch: Patch, replace: boolean) =>
      void navigate({
        to: "/app/knowledge",
        // The router merges every route's search type; this page's own keys are what it patches.
        search: (prev: Record<string, unknown>) => ({ ...prev, ...patch }) as Search,
        replace,
        resetScroll: false,
      }),
    [navigate],
  );
  const onOpenDoc = useCallback(
    (id: string) => {
      closePanels();
      openedHere.current = true;
      go({ doc: id, panel: undefined }, false);
    },
    [closePanels, go],
  );
  const closeDoc = useCallback(
    (how: "user" | { panel: "ai" | "appearance" }) => {
      const back = how === "user" && openedHere.current;
      openedHere.current = false;
      if (back) router.history.back();
      else go({ doc: undefined, ...(how === "user" ? {} : { panel: how.panel }) }, true);
    },
    [go, router],
  );
  const onCloseDoc = useCallback(() => closeDoc("user"), [closeDoc]);
  // A save that made a copy with a new ID (or created one) swaps the param in place.
  const onFollowDoc = useCallback((id: string) => go({ doc: id }, true), [go]);
  useEffect(() => {
    if (search.doc === undefined) openedHere.current = false;
  }, [search.doc]);

  // A deep link to a document closes any panel the URL also asked for; only on arrival.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs once per page visit.
  useEffect(() => {
    if (search.doc !== undefined && (panels.ai || panels.appearance)) {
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
    if ((ai || appearance) && search.doc !== undefined) {
      closeDoc({ panel: ai ? "ai" : "appearance" });
    }
  }, [panels, search.doc, closeDoc]);

  return (
    <KnowledgeScreen
      brand={brand}
      search={search}
      onOpenDoc={onOpenDoc}
      onCloseDoc={onCloseDoc}
      onFollowDoc={onFollowDoc}
      header={(actions) => <WorkspaceHeader id="knowledge" actions={actions} />}
    />
  );
}
