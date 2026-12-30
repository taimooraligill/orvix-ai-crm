import { CommandMenu, type CommandRecordGroup, useToast } from "@orvix-ai-crm/ui";
import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useState } from "react";
import { PipelineEnvProvider, usePipelineEnv } from "../../pipeline/api";
import { PipelineScreen } from "../../pipeline/screen";
import { type PipelinePatch, type PipelineSearch, patchSearch } from "../../pipeline/search";
import type { RemoteToast } from "../../realtime/processor";
import { LiveStatusBadge, remoteToastOptions } from "../../realtime/status";
import type { OrvixBrand } from "../../shell/brand-types";
import { term } from "../../shell/brands";
import { clientCommand, clientSearchQuery, clientSearchTerm } from "../../shell/client-search";
import { workspaceCommands } from "../../shell/commands";
import { usePaintedMode } from "../../shell/hooks";
import { sheetUp, typeInto, waitFor } from "../actions";
import { during } from "../ready";
import {
  previewBrand,
  StateHeader,
  type StateProps,
  useStateQueries,
  WorkspaceState,
} from "../state-page";
import {
  type PipelineState,
  PREVIEW_NOW,
  previewApi,
  previewSetup,
  type StateAction,
} from "./states";

/**
 * A pipeline state: the real screen over the mock store at a fixed instant. Moves, filters and the
 * drawer work locally, so the review can click through.
 */

async function run(action: StateAction) {
  const move = (lead: string) => waitFor(`main [data-move-for="${CSS.escape(lead)}"]`);
  switch (action.kind) {
    case "scroll": {
      const item = await waitFor('[data-slot="board-scroller"] [data-slot="board-item"]');
      const el = item.closest<HTMLElement>('[data-slot="board-scroller"]');
      if (!el) return;
      const max = el.scrollWidth - el.clientWidth;
      const sign = getComputedStyle(el).direction === "rtl" ? -1 : 1;
      el.scrollLeft = sign * (action.to === "end" ? max : Math.round(max / 2));
      return;
    }
    case "open-menu": {
      (await move(action.lead)).click();
      return;
    }
    case "move": {
      (await move(action.lead)).click();
      const to = CSS.escape(action.to);
      (await waitFor(`[data-slot="menu-content"] [data-value="${to}"]`)).click();
      return;
    }
    case "open-source": {
      const chip = '[data-slot="citation-chip"]:not([data-pending])';
      (await waitFor(`[data-slot="lead-drawer"] ${chip}`)).click();
      return;
    }
  }
}

export function PipelinePreview({ state, ...page }: StateProps & { state: PipelineState }) {
  const [brand] = useState(() => previewBrand());
  const view = useMemo(() => state.build(), [state]);
  const { env, change } = useMemo(() => {
    const { store, change: made } = previewSetup(view);
    return { env: { api: previewApi(store, view), now: () => PREVIEW_NOW }, change: made };
  }, [view]);
  const tinted = useMemo(() => new Set(change?.tinted ?? []), [change]);
  const [search, setSearch] = useState<PipelineSearch>(view.search);
  const onSearch = useCallback(
    (patch: PipelinePatch) => setSearch((prev) => patchSearch(prev, patch)),
    [],
  );
  useEffect(() => {
    if (view.search.lead) void during(sheetUp());
    if (view.after) void during(run(view.after));
  }, [view]);
  return (
    <PipelineEnvProvider value={env}>
      <WorkspaceState
        {...page}
        client={useStateQueries()}
        aside={
          <>
            {change?.toast ? (
              <InitialToast
                brand={brand}
                toast={change.toast}
                onView={(lead) => onSearch({ lead })}
              />
            ) : null}
            {view.command ? <ClientSearchState brand={brand} query={view.command.query} /> : null}
          </>
        }
      >
        <PipelineScreen
          brand={brand}
          search={search}
          onSearch={onSearch}
          onOpenLead={(lead) => onSearch({ lead })}
          onCloseLead={() => onSearch({ lead: undefined })}
          staticDrag={view.staticDrag}
          staticHighlight={tinted}
          header={(actions) => (
            <StateHeader
              id="pipeline"
              brand={brand}
              meta={view.status ? <LiveStatusBadge status={view.status} /> : null}
              actions={actions}
            />
          )}
        />
      </WorkspaceState>
    </PipelineEnvProvider>
  );
}

/** The toast a live change earns, raised once the page is up (1.9b). */
function InitialToast({
  brand,
  toast,
  onView,
}: {
  brand: OrvixBrand;
  toast: RemoteToast;
  onView: (lead: string) => void;
}) {
  const toasts = useToast();
  // biome-ignore lint/correctness/useExhaustiveDependencies: raised once per state page.
  useEffect(() => {
    const id = toasts.add({ ...remoteToastOptions(brand, toast, onView), timeout: 0 });
    return () => toasts.close(id);
  }, []);
  return null;
}

/** Types into the command menu's search like a person would. */
const typeQuery = async (text: string) =>
  typeInto(await waitFor('[data-slot="command-input"]'), text);

/** Ctrl+K open with a query typed: the workspace's commands and its client search (1.9b). */
function ClientSearchState({ brand, query }: { brand: OrvixBrand; query: string }) {
  const env = usePipelineEnv();
  const dark = usePaintedMode() === "dark";
  const [typed, setTyped] = useState("");
  const asked = clientSearchTerm(typed);
  const found = useQuery({
    ...clientSearchQuery(env, asked ?? ""),
    enabled: asked !== undefined,
  });
  const commands = useMemo(
    () =>
      workspaceCommands({ brand, dark, hasRail: true, railCollapsed: false, platform: "other" }),
    [brand, dark],
  );
  const records: CommandRecordGroup[] =
    asked === undefined
      ? []
      : [
          {
            group: term(brand, "lead"),
            items: found.isFetching ? [] : (found.data ?? []).map((c) => clientCommand(brand, c)),
            pending: found.isFetching,
          },
        ];
  // biome-ignore lint/correctness/useExhaustiveDependencies: typed once per state page.
  useEffect(() => {
    void during(typeQuery(query));
  }, []);
  return (
    <CommandMenu
      open
      onOpenChange={() => undefined}
      commands={commands}
      records={records}
      onQueryChange={setTyped}
      onSelect={() => undefined}
      label="Command menu"
      placeholder={`Search pages, actions and ${term(brand, "lead").toLocaleLowerCase(brand.locale)}`}
      closeLabel="Close the command menu"
      locale={brand.locale}
    />
  );
}
