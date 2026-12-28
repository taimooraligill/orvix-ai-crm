import { createFileRoute, useNavigate, useRouter } from "@tanstack/react-router";
import { useCallback, useEffect, useRef } from "react";
import { PipelineScreen } from "../../pipeline/screen";
import { type PipelinePatch, parsePipelineSearch, patchSearch } from "../../pipeline/search";
import { LiveStatus } from "../../realtime/status";
import { WorkspaceRouteError } from "../../shell/errors";
import { WorkspaceHeader } from "../../shell/page";
import type { WorkspaceSearch } from "../../shell/search";
import { useWorkspace } from "../../shell/workspace";

/**
 * `/app/pipeline` (1.9a; ADR-0019): the board or table, filters in the URL, and the client drawer
 * at `?lead=<id>` (a search param: a path param would get HTTP 404 under `404-page`, ADR-0017
 * "Revision 1.7").
 *
 * Owner notes (2026-12-09): (1) the drawer and the assistant or Appearance panel are never open
 * together: opening the drawer closes a panel, and opening a panel closes the drawer; (2) opening
 * the drawer pushes one history entry that only adds `lead`; closing goes back when this page
 * opened it, otherwise replaces the URL without `lead`. Every other param survives both ways.
 */
export const Route = createFileRoute("/app/pipeline")({
  validateSearch: (raw: Record<string, unknown>) => parsePipelineSearch(raw),
  component: PipelinePage,
  errorComponent: WorkspaceRouteError,
});

type Search = ReturnType<typeof parsePipelineSearch> & WorkspaceSearch;

function PipelinePage() {
  const { brand, panels, closePanels, setPanel, registerLeadOpener } = useWorkspace();
  // The router hands a page its parent's raw params as well, so one this page's parser dropped would
  // still be here: read them through the parser.
  const search = parsePipelineSearch({ ...Route.useSearch() });
  const navigate = useNavigate();
  const router = useRouter();
  /** The drawer was opened by a click on this page (so Back returns to where it was). */
  const openedHere = useRef(false);

  const go = useCallback(
    (patch: PipelinePatch & { panel?: "ai" | "appearance" | undefined }, replace: boolean) =>
      void navigate({
        to: "/app/pipeline",
        // The router merges every route's search type; this page's own keys are what it patches.
        search: (prev: Record<string, unknown>) => patchSearch(prev, patch) as Search,
        replace,
        resetScroll: false,
      }),
    [navigate],
  );
  const onSearch = useCallback((patch: PipelinePatch) => go(patch, true), [go]);
  const onOpenLead = useCallback(
    (id: string) => {
      closePanels();
      openedHere.current = true;
      go({ lead: id, panel: undefined }, false);
    },
    [closePanels, go],
  );
  const closeLead = useCallback(
    (how: "user" | { panel: "ai" | "appearance" }) => {
      const back = how === "user" && openedHere.current;
      openedHere.current = false;
      if (back) router.history.back();
      // A panel took over: name it in the same replace, so a navigation still in flight can't
      // drop it from the URL.
      else go({ lead: undefined, ...(how === "user" ? {} : { panel: how.panel }) }, true);
    },
    [go, router],
  );
  const onCloseLead = useCallback(() => closeLead("user"), [closeLead]);
  // Toasts' "View" and the command menu open clients through the workspace; here, like a card.
  useEffect(() => registerLeadOpener(onOpenLead), [registerLeadOpener, onOpenLead]);
  useEffect(() => {
    if (search.lead === undefined) openedHere.current = false;
  }, [search.lead]);

  // A deep link to a client closes any panel the URL also asked for (owner note 1); only on arrival,
  // later panel openings are handled below.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs once per page visit.
  useEffect(() => {
    if (search.lead !== undefined && (panels.ai || panels.appearance)) {
      closePanels();
      go({ panel: undefined }, true);
    }
  }, []);
  // A panel opened while the drawer is open closes the drawer (replacing: the panel keeps its URL).
  const before = useRef(panels);
  useEffect(() => {
    const ai = panels.ai && !before.current.ai;
    const appearance = panels.appearance && !before.current.appearance;
    before.current = panels;
    if ((ai || appearance) && search.lead !== undefined) {
      closeLead({ panel: ai ? "ai" : "appearance" });
    }
  }, [panels, search.lead, closeLead]);

  return (
    <PipelineScreen
      brand={brand}
      search={search}
      onSearch={onSearch}
      onOpenLead={onOpenLead}
      onCloseLead={onCloseLead}
      onAskAssistant={() => setPanel("ai", true)}
      header={(actions) => (
        <WorkspaceHeader id="pipeline" actions={actions} status={<LiveStatus />} />
      )}
    />
  );
}
