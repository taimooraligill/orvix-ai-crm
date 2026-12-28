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
import type { MockStore } from "../../mocks/store";
import { brandByKey } from "../../shell/brands";
import { delayedDeletes } from "../../shell/delayed-delete";
import { navEntry } from "../../shell/nav";
import { useToastArea } from "../../shell/toast-area";
import { UnsavedGuardProvider, useNoGuard } from "../../shell/unsaved";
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
 * bar, the agent Select, the sheets, cancels, moves, saves and deletes work locally, so the review can
 * click through; `?dir=rtl` mirrors.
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

async function run(
  action: StateAction,
  { search, store, refresh }: { search: CalendarSearch; store: MockStore; refresh: () => unknown },
) {
  if (action.kind === "move") {
    (await waitFor('[data-slot="move-showing"]', 6000))?.click();
    return;
  }
  if (action.kind === "type") {
    const field = (await waitFor(`[id="${action.into}"]`, 6000)) as HTMLInputElement | null;
    if (!field) return;
    field.scrollIntoView({ block: "center" });
    field.focus();
    // React reads a value set behind its back only with the native setter and an input event.
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(
      field,
      action.text,
    );
    field.dispatchEvent(
      new InputEvent("input", { bubbles: true, inputType: "insertText", data: action.text }),
    );
    return;
  }
  if (action.kind === "copy") {
    // Once the sheet is up, as a person would: a list opened with it would be hidden from the
    // accessibility tree along with the rest of the page.
    const day = await waitFor(
      `[data-slot="hours-editor"][data-open] [data-hours-day="${action.day}"]`,
      6000,
    );
    const open = [...(day?.querySelectorAll("button") ?? [])].find((button) =>
      button.textContent?.includes("Copy to other days"),
    );
    open?.scrollIntoView({ block: "center" });
    open?.click();
    const boxes = (await waitFor('[data-slot="copy-days"]'))?.querySelectorAll<HTMLElement>(
      '[role="checkbox"]',
    );
    for (const at of action.tick) boxes?.[at]?.click();
    return;
  }
  if (action.kind === "more") {
    // The lanes follow the columns' measured width, so the button comes a moment after the week.
    (await waitFor("[data-more]"))?.click();
    return;
  }
  if (action.kind === "elsewhere") {
    // Once the page has shown the data before it (and the sheet it's about, if one is open).
    await waitFor(
      '[data-slot="calendar-week"] [data-day-body], [data-slot="calendar-agenda"] [data-day]',
      6000,
    );
    if (search.exception) await waitFor('[data-slot="exception-sheet"] dl', 6000);
    action.change(store);
    refresh();
    return;
  }
  const sheet = action.kind === "delete" ? "exception-sheet" : "booking-sheet";
  (await waitFor(`[data-slot="${sheet}"] [data-slot="hold-to-confirm"]`, 6000))?.click();
  const group = await waitFor('[data-slot="hold-confirm"]');
  const confirm = [...(group?.querySelectorAll("button") ?? [])].at(-1);
  confirm?.click();
  const row = action.kind === "delete" ? search.exception : search.booking;
  if (action.flush && row) {
    await new Promise((r) => setTimeout(r, 50));
    await delayedDeletes.flush(row);
  }
}

function StatePage({ state, dir }: { state: CalendarState; dir: "rtl" | undefined }) {
  const brand = brandByKey(registry, VERTICAL);
  const spec = calendarSpecs[VERTICAL];
  const view = useMemo(() => state.build(), [state]);
  const store = useMemo(() => previewStore(view), [view]);
  const env = useMemo(() => {
    return {
      api: previewCalendarApi(store, view),
      now: () => view.now,
      viewerZone: () => view.viewerZone ?? OFFICE_ZONE,
    };
  }, [store, view]);
  const client = useMemo(
    () => new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } }),
    [],
  );
  const [search, setSearch] = useState<CalendarSearch>(view.search);
  const highlight = useMemo(() => new Set(view.highlight ?? []), [view]);
  // Toasts keep clear of an open sheet's footer here too, by the workspace's own rule.
  const toastArea = useToastArea(false, false);

  useEffect(() => {
    document.title = `${state.title} · Calendar states · preview`;
    if (view.after) {
      void run(view.after, {
        search: view.search,
        store,
        refresh: () => client.invalidateQueries({ queryKey: ["calendar"] }),
      });
    }
  }, [state.title, view, store, client]);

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
        style={view.width === undefined ? undefined : { maxWidth: view.width }}
      >
        <AmbientLight aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10" />
        <QueryClientProvider client={client}>
          <CalendarEnvProvider value={env}>
            <UnsavedGuardProvider value={useNoGuard}>
              <TooltipProvider>
                <ToastProvider>
                  <main id="main" data-view="" className="grid min-w-0 gap-4">
                    <CalendarScreen
                      brand={brand}
                      spec={spec}
                      search={search}
                      onPatch={(patch) => setSearch((prev) => ({ ...prev, ...patch }))}
                      onOpenSheet={(sheet, options) =>
                        setSearch((prev) => ({
                          ...withoutSheet(prev),
                          ...sheet,
                          ...(options?.week ? { week: options.week } : {}),
                        }))
                      }
                      onCloseSheet={() => setSearch(withoutSheet)}
                      onOpenClient={() => undefined}
                      onOpenProperty={() => undefined}
                      sheetPreview={view.sheet}
                      hoursPreview={view.hours}
                      exceptionPreview={view.exception}
                      newKind={view.newKind}
                      openDay={view.openDay}
                      openAgents={view.openAgents}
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
                  <Toaster style={toastArea} />
                </ToastProvider>
              </TooltipProvider>
            </UnsavedGuardProvider>
          </CalendarEnvProvider>
        </QueryClientProvider>
      </BrandScope>
    </div>
  );
}

const withoutSheet = ({
  booking: _booking,
  hours: _hours,
  exception: _exception,
  ...rest
}: CalendarSearch): CalendarSearch => rest;

const link = "inline-flex min-h-6 items-center text-link underline-offset-4 hover:underline";

function PreviewBar({ state }: { state: CalendarState }) {
  const index = CALENDAR_STATES.indexOf(state);
  const prev = CALENDAR_STATES[index - 1];
  const next = CALENDAR_STATES[index + 1];
  return (
    <header className="mx-auto grid w-full max-w-[90rem] gap-2 px-3 pt-5 sm:px-6">
      <p className="eyebrow m-0 text-link">
        <a href="/__preview/calendar" className={link}>
          Calendar states (1.11a, 1.11b)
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
