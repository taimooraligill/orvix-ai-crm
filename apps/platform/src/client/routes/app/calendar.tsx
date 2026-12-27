import calendarSpecs from "virtual:orvix-calendar";
import { createFileRoute, useNavigate, useRouter } from "@tanstack/react-router";
import { useCallback, useEffect, useRef } from "react";
import { type CalendarPatch, CalendarScreen, type SheetTarget } from "../../calendar/screen";
import { type CalendarSearch, parseCalendarSearch } from "../../calendar/search";
import { WorkspaceRouteError } from "../../shell/errors";
import { WorkspaceHeader } from "../../shell/page";
import type { WorkspaceSearch } from "../../shell/search";
import { useWorkspace } from "../../shell/workspace";

/**
 * `/app/calendar` (1.11a, 1.11b; ADR-0021, ADR-0017 "Revision 1.11"): the week view and the agenda,
 * the agent Select, and one sheet at a time, each a search param like the client drawer's (a path
 * param would get HTTP 404 under `404-page`): a booking at `?booking=<id>`, an agent's hours at
 * `?hours=<agentKey>`, time off or extra hours at `?exception=new` or `?exception=<id>`. The sheets
 * follow ADR-0019's owner notes: they never share the screen with a panel, opening pushes one
 * history entry, closing goes back when this page opened it (otherwise replaces), and every other
 * param survives. Week, view and agent changes replace the URL without a scroll reset. While
 * mounted, the page opens the realtime toast's bookings itself (U7).
 */
export const Route = createFileRoute("/app/calendar")({
  validateSearch: (raw: Record<string, unknown>) => parseCalendarSearch(raw),
  component: CalendarPage,
  errorComponent: WorkspaceRouteError,
});

type Search = CalendarSearch & WorkspaceSearch;
type Sheets = Pick<CalendarSearch, "booking" | "hours" | "exception">;
type Patch = CalendarPatch & {
  [K in keyof Sheets]?: Sheets[K] | undefined;
} & { panel?: "ai" | "appearance" | undefined };

const NO_SHEET = { booking: undefined, hours: undefined, exception: undefined };

function CalendarPage() {
  const { brand, panels, closePanels, openClient, openProperty, registerBookingOpener } =
    useWorkspace();
  const spec = calendarSpecs[brand.key];
  // The router hands a page its parent's raw params as well, so one this page's parser dropped (a
  // second sheet, a bad ID) would still be here: read them through the parser.
  const search = parseCalendarSearch({ ...Route.useSearch() });
  const navigate = useNavigate();
  const router = useRouter();
  /**
   * The history entries this page pushed to open a sheet: closing one of them goes back. An
   * exception links to its booked showings, so sheets can follow each other.
   */
  const pushed = useRef(new Set<number>());
  const entry = useCallback(
    () => (router.history.location.state as { __TSR_index?: number }).__TSR_index ?? 0,
    [router],
  );

  const go = useCallback(
    (patch: Patch, replace: boolean) =>
      void navigate({
        to: "/app/calendar",
        // The router merges every route's search type; this page's own keys are what it patches.
        search: (prev: Record<string, unknown>) => ({ ...prev, ...patch }) as Search,
        replace,
        resetScroll: false,
      }),
    [navigate],
  );
  const onPatch = useCallback((patch: CalendarPatch) => go(patch, true), [go]);
  const onOpenSheet = useCallback(
    (sheet: SheetTarget, { week, replace = false }: { week?: string; replace?: boolean } = {}) => {
      closePanels();
      if (!replace) pushed.current.add(entry() + 1);
      go({ ...NO_SHEET, ...sheet, ...(week ? { week } : {}), panel: undefined }, replace);
    },
    [closePanels, entry, go],
  );
  const closeSheet = useCallback(
    (how: "user" | { panel: "ai" | "appearance" }) => {
      const mine = pushed.current.delete(entry());
      if (how === "user" && mine) router.history.back();
      else go({ ...NO_SHEET, ...(how === "user" ? {} : { panel: how.panel }) }, true);
    },
    [entry, go, router],
  );
  const onCloseSheet = useCallback(() => closeSheet("user"), [closeSheet]);
  const sheetOpen =
    search.booking !== undefined || search.hours !== undefined || search.exception !== undefined;
  useEffect(() => {
    if (!sheetOpen) pushed.current.clear();
  }, [sheetOpen]);
  useEffect(
    () => registerBookingOpener((id) => onOpenSheet({ booking: id })),
    [registerBookingOpener, onOpenSheet],
  );

  // A deep link to a sheet closes any panel the URL also asked for; only on arrival.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs once per page visit.
  useEffect(() => {
    if (sheetOpen && (panels.ai || panels.appearance)) {
      closePanels();
      go({ panel: undefined }, true);
    }
  }, []);
  // A panel opened while a sheet is open closes the sheet (the one-panel rule).
  const before = useRef(panels);
  useEffect(() => {
    const ai = panels.ai && !before.current.ai;
    const appearance = panels.appearance && !before.current.appearance;
    before.current = panels;
    if ((ai || appearance) && sheetOpen) closeSheet({ panel: ai ? "ai" : "appearance" });
  }, [panels, sheetOpen, closeSheet]);

  if (spec === undefined) return null;
  return (
    <CalendarScreen
      brand={brand}
      spec={spec}
      search={search}
      onPatch={onPatch}
      onOpenSheet={onOpenSheet}
      onCloseSheet={onCloseSheet}
      onOpenClient={openClient}
      onOpenProperty={openProperty}
      header={(actions) => <WorkspaceHeader id="calendar" actions={actions} />}
    />
  );
}
