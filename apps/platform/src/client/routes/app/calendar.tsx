import calendarSpecs from "virtual:orvix-calendar";
import { createFileRoute, useNavigate, useRouter } from "@tanstack/react-router";
import { useCallback, useEffect, useRef } from "react";
import { type CalendarPatch, CalendarScreen } from "../../calendar/screen";
import { type CalendarSearch, parseCalendarSearch } from "../../calendar/search";
import { WorkspaceRouteError } from "../../shell/errors";
import { WorkspaceHeader } from "../../shell/page";
import type { WorkspaceSearch } from "../../shell/search";
import { useWorkspace } from "../../shell/workspace";

/**
 * `/app/calendar` (1.11a; ADR-0021, ADR-0017 "Revision 1.11"): the week view and the agenda, the
 * agent Select, and the booking sheet at `?booking=<id>`, a search param like the client drawer's (a
 * path param would get HTTP 404 under `404-page`). The sheet follows ADR-0019's owner notes: it
 * never shares the screen with a panel, opening pushes one history entry, closing goes back when
 * this page opened it (otherwise replaces), and every other param survives. Week, view and agent
 * changes replace the URL without a scroll reset. While mounted, the page opens the realtime
 * toast's bookings itself (U7).
 */
export const Route = createFileRoute("/app/calendar")({
  validateSearch: (raw: Record<string, unknown>) => parseCalendarSearch(raw),
  component: CalendarPage,
  errorComponent: WorkspaceRouteError,
});

type Search = CalendarSearch & WorkspaceSearch;
type Patch = CalendarPatch & {
  booking?: string | undefined;
  panel?: "ai" | "appearance" | undefined;
};

function CalendarPage() {
  const { brand, panels, closePanels, openClient, openProperty, registerBookingOpener } =
    useWorkspace();
  const spec = calendarSpecs[brand.key];
  const search = Route.useSearch();
  const navigate = useNavigate();
  const router = useRouter();
  const openedHere = useRef(false);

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
  const onOpenBooking = useCallback(
    (id: string) => {
      closePanels();
      openedHere.current = true;
      go({ booking: id, panel: undefined }, false);
    },
    [closePanels, go],
  );
  const closeBooking = useCallback(
    (how: "user" | { panel: "ai" | "appearance" }) => {
      const back = how === "user" && openedHere.current;
      openedHere.current = false;
      if (back) router.history.back();
      else go({ booking: undefined, ...(how === "user" ? {} : { panel: how.panel }) }, true);
    },
    [go, router],
  );
  const onCloseBooking = useCallback(() => closeBooking("user"), [closeBooking]);
  useEffect(() => {
    if (search.booking === undefined) openedHere.current = false;
  }, [search.booking]);
  useEffect(() => registerBookingOpener(onOpenBooking), [registerBookingOpener, onOpenBooking]);

  // A deep link to a booking closes any panel the URL also asked for; only on arrival.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs once per page visit.
  useEffect(() => {
    if (search.booking !== undefined && (panels.ai || panels.appearance)) {
      closePanels();
      go({ panel: undefined }, true);
    }
  }, []);
  // A panel opened while the sheet is open closes the sheet (the one-panel rule).
  const before = useRef(panels);
  useEffect(() => {
    const ai = panels.ai && !before.current.ai;
    const appearance = panels.appearance && !before.current.appearance;
    before.current = panels;
    if ((ai || appearance) && search.booking !== undefined) {
      closeBooking({ panel: ai ? "ai" : "appearance" });
    }
  }, [panels, search.booking, closeBooking]);

  if (spec === undefined) return null;
  return (
    <CalendarScreen
      brand={brand}
      spec={spec}
      search={search}
      onPatch={onPatch}
      onOpenBooking={onOpenBooking}
      onCloseBooking={onCloseBooking}
      onOpenClient={openClient}
      onOpenProperty={openProperty}
      header={(actions) => <WorkspaceHeader id="calendar" actions={actions} />}
    />
  );
}
