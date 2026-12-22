import registry from "virtual:orvix-brands";
import catalogSpecs from "virtual:orvix-catalog";
import {
  AmbientLight,
  BrandScope,
  CommandMenu,
  type CommandRecordGroup,
  PageHeader,
  StatusBadge,
  Toaster,
  ToastProvider,
  TooltipProvider,
} from "@orvix-ai-crm/ui";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useState } from "react";
import { CatalogEnvProvider, useCatalogEnv } from "../../catalog/api";
import { CatalogScreen } from "../../catalog/screen";
import { type CatalogPatch, type CatalogSearch, patchSearch } from "../../catalog/search";
import type { OrvixBrand } from "../../shell/brand-types";
import { brandByKey, term } from "../../shell/brands";
import { workspaceCommands } from "../../shell/commands";
import { delayedDeletes, useDelayedDeletes } from "../../shell/delayed-delete";
import { usePaintedMode } from "../../shell/hooks";
import { navEntry } from "../../shell/nav";
import { propertyCommand, propertySearchQuery } from "../../shell/property-search";
import { UnsavedGuardProvider, useNoGuard } from "../../shell/unsaved";
import {
  CATALOG_STATES,
  type CatalogState,
  catalogState,
  PREVIEW_NOW,
  previewCatalogApi,
  previewStore,
  type StateAction,
} from "./states";

/**
 * `/__preview/catalog/<state>` (1.10a; preview builds only): every catalog state from the
 * registry, rendered by the real catalog screen over the mock store at a fixed instant. Filters,
 * the editor and deletes work locally, so the review can click through; `?dir=rtl` mirrors.
 */

const VERTICAL = "real-estate";

export function CatalogPreview({ id }: { id: string | null }) {
  const state = id ? catalogState(id) : undefined;
  if (!state) return <CatalogIndex unknown={id} />;
  const dir = new URLSearchParams(location.search).get("dir") === "rtl" ? "rtl" : undefined;
  return <StatePage key={state.id} state={state} dir={dir} />;
}

async function waitFor(selector: string, timeout = 4000): Promise<HTMLElement | null> {
  const start = performance.now();
  while (performance.now() - start < timeout) {
    const el = document.querySelector<HTMLElement>(selector);
    if (el) return el;
    await new Promise((r) => requestAnimationFrame(r));
  }
  return null;
}

async function run(action: StateAction) {
  switch (action.kind) {
    case "save": {
      (await waitFor('[data-slot="editor-save"]'))?.click();
      return;
    }
    case "scroll-to": {
      (await waitFor(action.selector, 6000))?.scrollIntoView({ block: "center" });
      return;
    }
    case "open-filters": {
      (await waitFor('[data-slot="filters-open"]'))?.click();
      return;
    }
    case "delete": {
      (await waitFor('[data-slot="hold-to-confirm"]', 6000))?.click();
      const group = await waitFor('[data-slot="hold-confirm"]');
      const confirm = [...(group?.querySelectorAll("button") ?? [])].at(-1);
      confirm?.click();
      if (action.flush) {
        await new Promise((r) => setTimeout(r, 50));
        await delayedDeletes.flush(action.id);
      }
      return;
    }
  }
}

function StatePage({ state, dir }: { state: CatalogState; dir: "rtl" | undefined }) {
  const brand = brandByKey(registry, VERTICAL);
  const spec = catalogSpecs[VERTICAL];
  const view = useMemo(() => state.build(), [state]);
  const env = useMemo(() => {
    const store = previewStore(view);
    return { api: previewCatalogApi(store, view), now: () => PREVIEW_NOW };
  }, [view]);
  const client = useMemo(
    () => new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } }),
    [],
  );
  const [search, setSearch] = useState<CatalogSearch>(() =>
    view.after?.kind === "delete" ? { ...view.search, item: view.after.id } : view.search,
  );
  const onSearch = useCallback(
    (patch: CatalogPatch) => setSearch((prev) => patchSearch(prev, patch)),
    [],
  );

  useEffect(() => {
    document.title = `${state.title} · Catalog states · preview`;
    if (view.after) void run(view.after);
  }, [state.title, view.after]);

  if (!brand || !spec) return null;
  const entry = navEntry("catalog");
  const title = entry.label(brand);
  return (
    <div data-orvix-preview="" className="relative isolate min-h-dvh bg-canvas text-foreground">
      <PreviewBar state={state} />
      <BrandScope
        preset={VERTICAL}
        dir={dir}
        className="relative isolate mx-auto w-full max-w-[90rem] px-3 pt-4 pb-28 sm:px-6"
      >
        <AmbientLight aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10" />
        <QueryClientProvider client={client}>
          <CatalogEnvProvider value={env}>
            <UnsavedGuardProvider value={useNoGuard}>
              <TooltipProvider>
                <ToastProvider>
                  <main id="main" data-view="" className="min-w-0">
                    <CatalogScreen
                      brand={brand}
                      spec={spec}
                      search={search}
                      onSearch={onSearch}
                      onOpenItem={(item) => onSearch({ item })}
                      onCloseItem={() => onSearch({ item: undefined })}
                      onFollowItem={(item) => onSearch({ item })}
                      editorPreview={view.editor}
                      header={(actions) => (
                        <PageHeader
                          title={title}
                          crumbs={[brand.name, title]}
                          description={entry.description(brand)}
                          meta={<StatusBadge tone="demo">Demo</StatusBadge>}
                          actions={actions}
                        />
                      )}
                    />
                  </main>
                  {view.command ? (
                    <PropertySearchState
                      brand={brand}
                      query={view.command.query}
                      pending={view.command.pending === true}
                    />
                  ) : null}
                  <Toaster />
                </ToastProvider>
              </TooltipProvider>
            </UnsavedGuardProvider>
          </CatalogEnvProvider>
        </QueryClientProvider>
      </BrandScope>
    </div>
  );
}

/** Types into the command menu's search like a person would (React sees an input event). */
async function typeQuery(text: string) {
  const input = await waitFor('[data-slot="command-input"]');
  if (!(input instanceof HTMLInputElement)) return;
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  setValue?.call(input, text);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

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
    void typeQuery(query);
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

const link = "inline-flex min-h-6 items-center text-link underline-offset-4 hover:underline";

function PreviewBar({ state }: { state: CatalogState }) {
  const index = CATALOG_STATES.indexOf(state);
  const prev = CATALOG_STATES[index - 1];
  const next = CATALOG_STATES[index + 1];
  return (
    <header className="mx-auto grid w-full max-w-[90rem] gap-2 px-3 pt-5 sm:px-6">
      <p className="eyebrow m-0 text-link">
        <a href="/__preview/catalog" className={link}>
          Catalog states (1.10a)
        </a>{" "}
        · {index + 1} of {CATALOG_STATES.length} · sample data at a fixed date
      </p>
      <p className="m-0 max-w-[70ch] text-muted-foreground text-small">
        <span className="font-[650] text-foreground">{state.title}.</span> {state.description}
      </p>
      <nav aria-label="Preview options" className="flex flex-wrap gap-x-4 gap-y-1 text-small">
        {prev ? (
          <a href={`/__preview/catalog/${prev.id}`} className={link}>
            Previous: {prev.title}
          </a>
        ) : null}
        {next ? (
          <a href={`/__preview/catalog/${next.id}`} className={link}>
            Next: {next.title}
          </a>
        ) : null}
      </nav>
    </header>
  );
}

function CatalogIndex({ unknown }: { unknown: string | null }) {
  return (
    <main data-orvix-preview="" className="mx-auto grid max-w-[60ch] gap-4 px-6 py-16">
      <h1 className="display m-0 text-page-title">Catalog states</h1>
      {unknown ? <p className="m-0 text-danger-text">No state named “{unknown}”.</p> : null}
      <ol className="grid gap-2">
        {CATALOG_STATES.map((s) => (
          <li key={s.id}>
            <a href={`/__preview/catalog/${s.id}`} className={link}>
              {s.title}
            </a>
          </li>
        ))}
      </ol>
    </main>
  );
}
