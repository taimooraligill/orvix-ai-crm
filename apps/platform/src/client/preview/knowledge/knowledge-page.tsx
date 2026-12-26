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
import { useEffect, useMemo, useState } from "react";
import { KnowledgeEnvProvider } from "../../knowledge/api";
import { KnowledgeScreen } from "../../knowledge/screen";
import type { KnowledgeSearch } from "../../knowledge/search";
import { brandByKey } from "../../shell/brands";
import { delayedDeletes } from "../../shell/delayed-delete";
import { navEntry } from "../../shell/nav";
import { UnsavedGuardProvider, useNoGuard } from "../../shell/unsaved";
import {
  KNOWLEDGE_STATES,
  type KnowledgeState,
  knowledgeState,
  PREVIEW_NOW,
  previewKnowledgeApi,
  previewStore,
  type StateAction,
} from "./states";

/**
 * `/__preview/knowledge/<state>` (1.10b; preview builds only): every knowledge state from the
 * registry, rendered by the real knowledge screen over the mock store at a fixed instant. The
 * editor, uploads and deletes work locally, so the review can click through; `?dir=rtl` mirrors.
 */

const VERTICAL = "real-estate";

export function KnowledgePreview({ id }: { id: string | null }) {
  const state = id ? knowledgeState(id) : undefined;
  if (!state) return <KnowledgeIndex unknown={id} />;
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
  (await waitFor('[data-slot="hold-to-confirm"]', 6000))?.click();
  const group = await waitFor('[data-slot="hold-confirm"]');
  const confirm = [...(group?.querySelectorAll("button") ?? [])].at(-1);
  confirm?.click();
  if (action.flush) {
    await new Promise((r) => setTimeout(r, 50));
    await delayedDeletes.flush(action.id);
  }
}

function StatePage({ state, dir }: { state: KnowledgeState; dir: "rtl" | undefined }) {
  const brand = brandByKey(registry, VERTICAL);
  const view = useMemo(() => state.build(), [state]);
  const env = useMemo(() => {
    const store = previewStore(view);
    return { api: previewKnowledgeApi(store, view), now: () => PREVIEW_NOW };
  }, [view]);
  const client = useMemo(
    () => new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } }),
    [],
  );
  const [search, setSearch] = useState<KnowledgeSearch>(view.search);

  useEffect(() => {
    document.title = `${state.title} · Knowledge states · preview`;
    if (view.after) void run(view.after);
  }, [state.title, view.after]);

  if (!brand) return null;
  const entry = navEntry("knowledge");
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
          <KnowledgeEnvProvider value={env}>
            <UnsavedGuardProvider value={useNoGuard}>
              <TooltipProvider>
                <ToastProvider>
                  <main id="main" data-view="" className="min-w-0">
                    <KnowledgeScreen
                      brand={brand}
                      search={search}
                      onOpenDoc={(doc) => setSearch({ doc })}
                      onCloseDoc={() => setSearch({})}
                      onFollowDoc={(doc) => setSearch({ doc })}
                      editorPreview={view.editor}
                      uploadPreview={view.upload}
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
            </UnsavedGuardProvider>
          </KnowledgeEnvProvider>
        </QueryClientProvider>
      </BrandScope>
    </div>
  );
}

const link = "inline-flex min-h-6 items-center text-link underline-offset-4 hover:underline";

function PreviewBar({ state }: { state: KnowledgeState }) {
  const index = KNOWLEDGE_STATES.indexOf(state);
  const prev = KNOWLEDGE_STATES[index - 1];
  const next = KNOWLEDGE_STATES[index + 1];
  return (
    <header className="mx-auto grid w-full max-w-[90rem] gap-2 px-3 pt-5 sm:px-6">
      <p className="eyebrow m-0 text-link">
        <a href="/__preview/knowledge" className={link}>
          Knowledge states (1.10b)
        </a>{" "}
        · {index + 1} of {KNOWLEDGE_STATES.length} · sample data at a fixed date
      </p>
      <p className="m-0 max-w-[70ch] text-muted-foreground text-small">
        <span className="font-[650] text-foreground">{state.title}.</span> {state.description}
      </p>
      <nav aria-label="Preview options" className="flex flex-wrap gap-x-4 gap-y-1 text-small">
        {prev ? (
          <a href={`/__preview/knowledge/${prev.id}`} className={link}>
            Previous: {prev.title}
          </a>
        ) : null}
        {next ? (
          <a href={`/__preview/knowledge/${next.id}`} className={link}>
            Next: {next.title}
          </a>
        ) : null}
      </nav>
    </header>
  );
}

function KnowledgeIndex({ unknown }: { unknown: string | null }) {
  return (
    <main data-orvix-preview="" className="mx-auto grid max-w-[60ch] gap-4 px-6 py-16">
      <h1 className="display m-0 text-page-title">Knowledge states</h1>
      {unknown ? <p className="m-0 text-danger-text">No state named “{unknown}”.</p> : null}
      <ol className="grid gap-2">
        {KNOWLEDGE_STATES.map((s) => (
          <li key={s.id}>
            <a href={`/__preview/knowledge/${s.id}`} className={link}>
              {s.title}
            </a>
          </li>
        ))}
      </ol>
    </main>
  );
}
