import registry from "virtual:orvix-brands";
import type { InsightsWindow } from "@orvix-ai-crm/contracts";
import { AmbientLight, BrandScope, PageHeader, StatusBadge } from "@orvix-ai-crm/ui";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { InsightsApiProvider } from "../../insights/api";
import { InsightsScreen } from "../../insights/screen";
import { brandByKey } from "../../shell/brands";
import { navEntry } from "../../shell/nav";
import { INSIGHTS_STATES, type InsightsState, insightsState, previewInsightsApi } from "./states";

/**
 * `/__preview/insights/<state>` (1.12; preview builds only): every Insights state from the registry,
 * drawn by the real page over the generated sample at a fixed instant. `?dir=rtl` mirrors it, and
 * `?pair=stronger` shows the other pair of chart colours, for the owner's choice at the 1.12 gate.
 */

const VERTICAL = "real-estate";

/** The pair not in the build (owner, 2026-12-29: "show me both at the gate"). */
const STRONGER = `:root { --data-1: #2253cf; --data-2: #7694d3 }
[data-mode="dark"] { --data-1: #58a0ee; --data-2: #195fd9 }`;

export function InsightsPreview({ id }: { id: string | null }) {
  const state = id ? insightsState(id) : undefined;
  if (!state) return <InsightsIndex unknown={id} />;
  const params = new URLSearchParams(location.search);
  return (
    <StatePage
      key={state.id}
      state={state}
      dir={params.get("dir") === "rtl" ? "rtl" : undefined}
      stronger={params.get("pair") === "stronger"}
    />
  );
}

function StatePage({
  state,
  dir,
  stronger,
}: {
  state: InsightsState;
  dir: "rtl" | undefined;
  stronger: boolean;
}) {
  const brand = brandByKey(registry, VERTICAL);
  const api = useMemo(() => previewInsightsApi(state.view), [state]);
  const client = useMemo(
    () => new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } }),
    [],
  );
  const [window, setWindow] = useState<InsightsWindow>(state.view.window);

  useEffect(() => {
    document.title = `${state.title} · Insights states · preview`;
  }, [state.title]);

  if (!brand) return null;
  const entry = navEntry("insights");
  const title = entry.label(brand);
  return (
    <div data-orvix-preview="" className="relative isolate min-h-dvh bg-canvas text-foreground">
      {stronger ? <style>{STRONGER}</style> : null}
      <PreviewBar state={state} />
      <BrandScope
        preset={VERTICAL}
        dir={dir}
        className="relative isolate mx-auto w-full max-w-[90rem] px-3 pt-4 pb-28 sm:px-6"
      >
        <AmbientLight aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10" />
        <QueryClientProvider client={client}>
          <InsightsApiProvider value={api}>
            <main id="main" data-view="" className="min-w-0">
              <InsightsScreen
                brand={brand}
                window={window}
                onWindow={setWindow}
                onTalk={() => undefined}
                header={(actions) => (
                  <PageHeader
                    title={title}
                    crumbs={[brand.name, title]}
                    description={entry.description(brand)}
                    meta={
                      <>
                        <StatusBadge tone="demo">Demo</StatusBadge>
                        <StatusBadge tone="neutral">Sample numbers</StatusBadge>
                      </>
                    }
                    actions={actions}
                  />
                )}
              />
            </main>
          </InsightsApiProvider>
        </QueryClientProvider>
      </BrandScope>
    </div>
  );
}

const link = "inline-flex min-h-6 items-center text-link underline-offset-4 hover:underline";

function PreviewBar({ state }: { state: InsightsState }) {
  const index = INSIGHTS_STATES.indexOf(state);
  const near = [
    ["Previous", INSIGHTS_STATES[index - 1]],
    ["Next", INSIGHTS_STATES[index + 1]],
  ] as const;
  return (
    <header className="mx-auto grid w-full max-w-[90rem] gap-2 px-3 pt-5 sm:px-6">
      <p className="eyebrow m-0 text-link">
        <a href="/__preview/insights" className={link}>
          Insights states (1.12)
        </a>{" "}
        · {index + 1} of {INSIGHTS_STATES.length} · sample data at a fixed date
      </p>
      <p className="m-0 max-w-[70ch] text-muted-foreground text-small">
        <span className="font-[650] text-foreground">{state.title}.</span> {state.description}
      </p>
      <nav aria-label="Preview options" className="flex flex-wrap gap-x-4 gap-y-1 text-small">
        {near.map(([label, other]) =>
          other ? (
            <a key={label} href={`/__preview/insights/${other.id}`} className={link}>
              {label}: {other.title}
            </a>
          ) : null,
        )}
        <a href={`/__preview/insights/${state.id}`} className={link}>
          Quieter blues
        </a>
        <a href={`/__preview/insights/${state.id}?pair=stronger`} className={link}>
          Stronger blues
        </a>
      </nav>
    </header>
  );
}

function InsightsIndex({ unknown }: { unknown: string | null }) {
  return (
    <main data-orvix-preview="" className="mx-auto grid max-w-[60ch] gap-4 px-6 py-16">
      <h1 className="display m-0 text-page-title">Insights states</h1>
      {unknown ? <p className="m-0 text-danger-text">No state named “{unknown}”.</p> : null}
      <ol className="grid gap-2">
        {INSIGHTS_STATES.map((state) => (
          <li key={state.id}>
            <a href={`/__preview/insights/${state.id}`} className={link}>
              {state.title}
            </a>
          </li>
        ))}
      </ol>
    </main>
  );
}
