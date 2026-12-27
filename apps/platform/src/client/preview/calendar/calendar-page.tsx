import registry from "virtual:orvix-brands";
import calendarSpecs from "virtual:orvix-calendar";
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
import { CalendarEnvProvider } from "../../calendar/api";
import { CalendarScreen } from "../../calendar/screen";
import type { CalendarSearch } from "../../calendar/search";
import { brandByKey } from "../../shell/brands";
import { delayedDeletes } from "../../shell/delayed-delete";
import { navEntry } from "../../shell/nav";
import {
  CALENDAR_STATES,
  type CalendarState,
  calendarState,
  OFFICE_ZONE,
  previewCalendarApi,
  previewStore,
  type StateAction,
} from "./states";

/**
 * `/__preview/calendar/<state>` (1.11a; preview builds only): every calendar state from the
 * registry, rendered by the real calendar screen over the mock store at a fixed instant. The week
 * bar, the agent Select, the sheet, cancels and moves work locally, so the review can click through;
 * `?dir=rtl` mirrors.
 */

const VERTICAL = "real-estate";

export function CalendarPreview({ id }: { id: string | null }) {
  const state = id ? calendarState(id) : undefined;
  if (!state) return <CalendarIndex unknown={id} />;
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

async function run(action: StateAction, bookingId: string | undefined) {
  if (action.kind === "move") {
    (await waitFor('[data-slot="move-showing"]', 6000))?.click();
    return;
  }
  (await waitFor('[data-slot="booking-sheet"] [data-slot="hold-to-confirm"]', 6000))?.click();
  const group = await waitFor('[data-slot="hold-confirm"]');
  const confirm = [...(group?.querySelectorAll("button") ?? [])].at(-1);
  confirm?.click();
  if (action.flush && bookingId) {
    await new Promise((r) => setTimeout(r, 50));
    await delayedDeletes.flush(bookingId);
  }
}

function StatePage({ state, dir }: { state: CalendarState; dir: "rtl" | undefined }) {
  const brand = brandByKey(registry, VERTICAL);
  const spec = calendarSpecs[VERTICAL];
  const view = useMemo(() => state.build(), [state]);
  const env = useMemo(() => {
    const store = previewStore(view);
    return {
      api: previewCalendarApi(store, view),
      now: () => view.now,
      viewerZone: () => view.viewerZone ?? OFFICE_ZONE,
    };
  }, [view]);
  const client = useMemo(
    () => new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } }),
    [],
  );
  const [search, setSearch] = useState<CalendarSearch>(view.search);
  const highlight = useMemo(() => new Set(view.highlight ?? []), [view]);

  useEffect(() => {
    document.title = `${state.title} · Calendar states · preview`;
    if (view.after) void run(view.after, view.search.booking);
  }, [state.title, view]);

  if (!brand || !spec) return null;
  const entry = navEntry("calendar");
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
          <CalendarEnvProvider value={env}>
            <TooltipProvider>
              <ToastProvider>
                <main id="main" data-view="" className="grid min-w-0 gap-4">
                  <CalendarScreen
                    brand={brand}
                    spec={spec}
                    search={search}
                    onPatch={(patch) => setSearch((prev) => ({ ...prev, ...patch }))}
                    onOpenBooking={(booking) => setSearch((prev) => ({ ...prev, booking }))}
                    onCloseBooking={() => setSearch(({ booking: _, ...rest }) => rest)}
                    onOpenClient={() => undefined}
                    onOpenProperty={() => undefined}
                    sheetPreview={view.sheet}
                    staticHighlight={highlight}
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
          </CalendarEnvProvider>
        </QueryClientProvider>
      </BrandScope>
    </div>
  );
}

const link = "inline-flex min-h-6 items-center text-link underline-offset-4 hover:underline";

function PreviewBar({ state }: { state: CalendarState }) {
  const index = CALENDAR_STATES.indexOf(state);
  const prev = CALENDAR_STATES[index - 1];
  const next = CALENDAR_STATES[index + 1];
  return (
    <header className="mx-auto grid w-full max-w-[90rem] gap-2 px-3 pt-5 sm:px-6">
      <p className="eyebrow m-0 text-link">
        <a href="/__preview/calendar" className={link}>
          Calendar states (1.11a)
        </a>{" "}
        · {index + 1} of {CALENDAR_STATES.length} · sample data at a fixed date
      </p>
      <p className="m-0 max-w-[70ch] text-muted-foreground text-small">
        <span className="font-[650] text-foreground">{state.title}.</span> {state.description}
      </p>
      <nav aria-label="Preview options" className="flex flex-wrap gap-x-4 gap-y-1 text-small">
        {prev ? (
          <a href={`/__preview/calendar/${prev.id}`} className={link}>
            Previous: {prev.title}
          </a>
        ) : null}
        {next ? (
          <a href={`/__preview/calendar/${next.id}`} className={link}>
            Next: {next.title}
          </a>
        ) : null}
      </nav>
    </header>
  );
}

function CalendarIndex({ unknown }: { unknown: string | null }) {
  return (
    <main data-orvix-preview="" className="mx-auto grid max-w-[60ch] gap-4 px-6 py-16">
      <h1 className="display m-0 text-page-title">Calendar states</h1>
      {unknown ? <p className="m-0 text-danger-text">No state named “{unknown}”.</p> : null}
      <ol className="grid gap-2">
        {CALENDAR_STATES.map((s) => (
          <li key={s.id}>
            <a href={`/__preview/calendar/${s.id}`} className={link}>
              {s.title}
            </a>
          </li>
        ))}
      </ol>
    </main>
  );
}
