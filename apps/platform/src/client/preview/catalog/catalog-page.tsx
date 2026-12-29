import catalogSpecs from "virtual:orvix-catalog";
import { CommandMenu, type CommandRecordGroup } from "@orvix-ai-crm/ui";
import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useState } from "react";
import { CatalogEnvProvider, useCatalogEnv } from "../../catalog/api";
import { CatalogScreen } from "../../catalog/screen";
import { type CatalogPatch, type CatalogSearch, patchSearch } from "../../catalog/search";
import type { OrvixBrand } from "../../shell/brand-types";
import { term } from "../../shell/brands";
import { workspaceCommands } from "../../shell/commands";
import { delayedDeletes, useDelayedDeletes } from "../../shell/delayed-delete";
import { usePaintedMode } from "../../shell/hooks";
import { propertyCommand, propertySearchQuery } from "../../shell/property-search";
import { confirmHold, focusMovedOn, typeInto, waitFor } from "../actions";
import { during } from "../ready";
import {
  previewBrand,
  StateHeader,
  type StateProps,
  useStateQueries,
  VERTICAL,
  WorkspaceState,
} from "../state-page";
import {
  type CatalogState,
  PREVIEW_NOW,
  previewCatalogApi,
  previewStore,
  type StateAction,
} from "./states";

/**
 * A catalog state: the real screen over the mock store at a fixed instant. Filters, the editor and
 * deletes work locally, so the review can click through.
 */

async function run(action: StateAction) {
  switch (action.kind) {
    case "save": {
      (await waitFor('[data-slot="editor-save"]')).click();
      return;
    }
    case "scroll-to": {
      (await waitFor(action.selector)).scrollIntoView({ block: "center" });
      return;
    }
    case "open-filters": {
      (await waitFor('[data-slot="filters-open"]')).click();
      return;
    }
    case "delete": {
      await confirmHold();
      if (action.flush) {
        await focusMovedOn();
        await delayedDeletes.flush(action.id);
      }
      return;
    }
  }
}

export function CatalogPreview({ state, ...page }: StateProps & { state: CatalogState }) {
  const [brand] = useState(() => previewBrand());
  const spec = catalogSpecs[VERTICAL];
  const view = useMemo(() => state.build(), [state]);
  const env = useMemo(() => {
    const store = previewStore(view);
    return { api: previewCatalogApi(store, view), now: () => PREVIEW_NOW };
  }, [view]);
  const [search, setSearch] = useState<CatalogSearch>(() =>
    view.after?.kind === "delete" ? { ...view.search, item: view.after.id } : view.search,
  );
  const onSearch = useCallback(
    (patch: CatalogPatch) => setSearch((prev) => patchSearch(prev, patch)),
    [],
  );
  useEffect(() => {
    if (view.after) void during(run(view.after));
  }, [view]);
  if (!spec) throw new Error(`Preview: no catalog for ${VERTICAL}.`);
  return (
    <CatalogEnvProvider value={env}>
      <WorkspaceState
        {...page}
        client={useStateQueries()}
        aside={
          view.command ? (
            <PropertySearchState
              brand={brand}
              query={view.command.query}
              pending={view.command.pending === true}
            />
          ) : null
        }
      >
        <CatalogScreen
          brand={brand}
          spec={spec}
          search={search}
          onSearch={onSearch}
          onOpenItem={(item) => onSearch({ item })}
          onCloseItem={() => onSearch({ item: undefined })}
          onFollowItem={(item) => onSearch({ item })}
          editorPreview={view.editor}
          header={(actions) => <StateHeader id="catalog" brand={brand} actions={actions} />}
        />
      </WorkspaceState>
    </CatalogEnvProvider>
  );
}

/** Types into the command menu's search like a person would. */
const typeQuery = async (text: string) =>
  typeInto(await waitFor('[data-slot="command-input"]'), text);

/** Ctrl+K open with a query typed: the workspace's commands and the property group (1.10a). */
function PropertySearchState({
  brand,
  query,
  pending,
}: {
  brand: OrvixBrand;
  query: string;
  pending: boolean;
}) {
  const env = useCatalogEnv();
  const deletes = useDelayedDeletes();
  const dark = usePaintedMode() === "dark";
  const [typed, setTyped] = useState("");
  const asked = typed.trim().length >= 2 ? typed.trim() : undefined;
  const found = useQuery({
    ...propertySearchQuery(env, asked ?? "", deletes),
    enabled: asked !== undefined && !pending,
  });
  const commands = useMemo(
    () =>
      workspaceCommands({ brand, dark, hasRail: true, railCollapsed: false, platform: "other" }),
    [brand, dark],
  );
  const waiting = pending || found.isFetching;
  const records: CommandRecordGroup[] =
    asked === undefined
      ? []
      : [
          { group: term(brand, "lead"), items: [], pending: false },
          {
            group: term(brand, "catalogItem"),
            items: waiting ? [] : (found.data ?? []).map((c) => propertyCommand(brand, c)),
            pending: waiting,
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
      placeholder={`Search pages, actions, ${term(brand, "lead").toLocaleLowerCase(brand.locale)} and ${term(brand, "catalogItem").toLocaleLowerCase(brand.locale)}`}
      closeLabel="Close the command menu"
      searchingText="Searching…"
      locale={brand.locale}
    />
  );
}
