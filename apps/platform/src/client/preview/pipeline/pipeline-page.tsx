import registry from "virtual:orvix-brands";
import {
  AmbientLight,
  BrandScope,
  PageHeader,
  StatusBadge,
  Toaster,
  ToastProvider,
  TooltipProvider,
} from "@orvix-ai-crm/ui";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useState } from "react";
import { PipelineEnvProvider } from "../../pipeline/api";
import { PipelineScreen } from "../../pipeline/screen";
import { type PipelinePatch, type PipelineSearch, patchSearch } from "../../pipeline/search";
import { brandByKey } from "../../shell/brands";
import { navEntry } from "../../shell/nav";
import {
  PIPELINE_STATES,
  type PipelineState,
  PREVIEW_NOW,
  pipelineState,
  previewApi,
  previewStore,
  type StateAction,
} from "./states";

/**
 * `/__preview/pipeline/<state>` (1.9a; preview builds only): every pipeline state from the
 * registry, rendered by the real pipeline screen over the mock store at a fixed instant. Moves,
 * filters and the drawer work locally, so the review can click through; `?dir=rtl` mirrors.
 */

const VERTICAL = "real-estate";

export function PipelinePreview({ id }: { id: string | null }) {
  const state = id ? pipelineState(id) : undefined;
  if (!state) return <PipelineIndex unknown={id} />;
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
  const esc = (id: string) => CSS.escape(id);
  switch (action.kind) {
    case "scroll": {
      const scroller = await waitFor('[data-slot="board-scroller"] [data-slot="board-item"]');
      const el = scroller?.closest<HTMLElement>('[data-slot="board-scroller"]');
      if (!el) return;
      const max = el.scrollWidth - el.clientWidth;
      const sign = getComputedStyle(el).direction === "rtl" ? -1 : 1;
      el.scrollLeft = sign * (action.to === "end" ? max : Math.round(max / 2));
      return;
    }
    case "open-menu": {
      (await waitFor(`main [data-move-for="${esc(action.lead)}"]`))?.click();
      return;
    }
    case "move": {
      (await waitFor(`main [data-move-for="${esc(action.lead)}"]`))?.click();
      const option = await waitFor(`[data-slot="menu-content"] [data-value="${esc(action.to)}"]`);
      option?.click();
      return;
    }
    case "open-source": {
      (
        await waitFor('[data-slot="lead-drawer"] [data-slot="citation-chip"]:not([data-pending])')
      )?.click();
      return;
    }
  }
}

function StatePage({ state, dir }: { state: PipelineState; dir: "rtl" | undefined }) {
  const brand = brandByKey(registry, VERTICAL);
  const view = useMemo(() => state.build(), [state]);
  const env = useMemo(() => {
    const store = previewStore(view);
    return { api: previewApi(store, view), now: () => PREVIEW_NOW };
  }, [view]);
  const client = useMemo(
    () => new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } }),
    [],
  );
  const [search, setSearch] = useState<PipelineSearch>(view.search);
  const onSearch = useCallback(
    (patch: PipelinePatch) => setSearch((prev) => patchSearch(prev, patch)),
    [],
  );

  useEffect(() => {
    document.title = `${state.title} · Pipeline states · preview`;
    if (view.after) void run(view.after);
  }, [state.title, view.after]);

  if (!brand) return null;
  const entry = navEntry("pipeline");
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
          <PipelineEnvProvider value={env}>
            <TooltipProvider>
              <ToastProvider>
                <main id="main" data-view="" className="min-w-0">
                  <PipelineScreen
                    brand={brand}
                    search={search}
                    onSearch={onSearch}
                    onOpenLead={(lead) => onSearch({ lead })}
                    onCloseLead={() => onSearch({ lead: undefined })}
                    staticDrag={view.staticDrag}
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
                <Toaster />
              </ToastProvider>
            </TooltipProvider>
          </PipelineEnvProvider>
        </QueryClientProvider>
      </BrandScope>
    </div>
  );
}

const link = "inline-flex min-h-6 items-center text-link underline-offset-4 hover:underline";

function PreviewBar({ state }: { state: PipelineState }) {
  const index = PIPELINE_STATES.indexOf(state);
  const prev = PIPELINE_STATES[index - 1];
  const next = PIPELINE_STATES[index + 1];
  return (
    <header className="mx-auto grid w-full max-w-[90rem] gap-2 px-3 pt-5 sm:px-6">
      <p className="eyebrow m-0 text-link">
        <a href="/__preview/pipeline" className={link}>
          Pipeline states (1.9a)
        </a>{" "}
        · {index + 1} of {PIPELINE_STATES.length} · sample data at a fixed date
      </p>
      <p className="m-0 max-w-[70ch] text-muted-foreground text-small">
        <span className="font-[650] text-foreground">{state.title}.</span> {state.description}
      </p>
      <nav aria-label="Preview options" className="flex flex-wrap gap-x-4 gap-y-1 text-small">
        {prev ? (
          <a href={`/__preview/pipeline/${prev.id}`} className={link}>
            Previous: {prev.title}
          </a>
        ) : null}
        {next ? (
          <a href={`/__preview/pipeline/${next.id}`} className={link}>
            Next: {next.title}
          </a>
        ) : null}
      </nav>
    </header>
  );
}

function PipelineIndex({ unknown }: { unknown: string | null }) {
  return (
    <main data-orvix-preview="" className="mx-auto grid max-w-[60ch] gap-4 px-6 py-16">
      <h1 className="display m-0 text-page-title">Pipeline states</h1>
      {unknown ? <p className="m-0 text-danger-text">No state named “{unknown}”.</p> : null}
      <ol className="grid gap-2">
        {PIPELINE_STATES.map((s) => (
          <li key={s.id}>
            <a href={`/__preview/pipeline/${s.id}`} className={link}>
              {s.title}
            </a>
          </li>
        ))}
      </ol>
    </main>
  );
}
