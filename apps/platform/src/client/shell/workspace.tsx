import registry from "virtual:orvix-brands";
import type { MeResponse } from "@orvix-ai-crm/contracts";
import {
  AmbientLight,
  BrandScope,
  SidePanel,
  SkipLink,
  Toaster,
  ToastProvider,
  TooltipProvider,
} from "@orvix-ai-crm/ui";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Outlet, useNavigate, useRouterState, useSearch } from "@tanstack/react-router";
import {
  createContext,
  lazy,
  type ReactNode,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { meQuery } from "../api/client";
import { RealtimeClient } from "../realtime/client";
import type { OrvixBrand } from "./brand-types";
import { agencyBrand, brandByKey } from "./brands";
import { WorkspaceUnavailable } from "./errors";
import {
  ASSISTANT_WIDTH,
  WORKSPACE_MAIN,
  WORKSPACE_RAIL,
  WORKSPACE_ROW,
  WORKSPACE_STICKY,
} from "./frame";
import { MEDIA, useInstantFirstPaint, useMediaQuery, useRailCollapsed } from "./hooks";
import { MobileDock, MobileTopBar } from "./mobile";
import {
  AppearanceBody,
  AssistantBody,
  AssistantFooter,
  AssistantHeaderActions,
  AssistantOrb,
  PanelSheets,
  prefetchAssistant,
} from "./panels";
import { WorkspaceRail } from "./rail";
import type { PanelId, WorkspaceSearch } from "./search";
import { matchShortcut, type ShortcutPlatform, shortcutPlatform } from "./shortcuts";
import { useToastArea } from "./toast-area";

/**
 * The workspace shell (design-system §11, ADR-0017): the session's vertical brand as a nested
 * scope (D1), the floating rail or the mobile top bar and dock, the paired assistant drawer and the
 * Appearance panel (inline from 1280 px, sheets below; both only from 1680 px), the command menu
 * (loaded on first use, prefetched when idle) and the keyboard shortcuts. From 1.9b: one realtime
 * socket for the whole workspace (dev and preview builds until 2.13, `__ORVIX_REALTIME__`), and
 * `openClient`, which opens a client's drawer from any page (toasts' "View", the command menu).
 */

type Session = NonNullable<MeResponse["session"]>;

export interface Workspace {
  brand: OrvixBrand;
  agency: OrvixBrand;
  session: Session;
  platform: ShortcutPlatform;
  hasRail: boolean;
  desktop: boolean;
  railCollapsed: boolean;
  setRailCollapsed: (collapsed: boolean) => void;
  panels: Record<PanelId, boolean>;
  setPanel: (id: PanelId, open: boolean) => void;
  /**
   * Closes both panels without touching the URL: a page that opens its own modal drawer (the
   * client drawer, ADR-0019 owner note 1) drops `panel` in the same navigation.
   */
  closePanels: () => void;
  openCommand: () => void;
  /**
   * Opens a client's drawer (`/app/pipeline?lead=<id>`) from any workspace page, closing a panel
   * (ADR-0019 owner note 1). On the pipeline itself its own opener runs (one history entry).
   */
  openClient: (id: string) => void;
  /** The pipeline page registers its opener while mounted; returns the unregister. */
  registerLeadOpener: (open: (id: string) => void) => () => void;
  /**
   * Opens a property's editor (`/app/catalog?item=<id>`) from any workspace page (the command
   * menu, ADR-0017 "Revision 1.10"). On the catalog itself its own opener runs.
   */
  openProperty: (id: string) => void;
  registerPropertyOpener: (open: (id: string) => void) => () => void;
  /**
   * Opens a booking's sheet while the calendar page is open (1.11a, ADR-0017 "Revision 1.11" §3):
   * `true` when it did. The realtime toast "<Showing> booked for …" uses it for View; elsewhere View
   * opens the client's drawer as before.
   */
  openBooking: (id: string) => boolean;
  registerBookingOpener: (open: (id: string) => void) => () => void;
  /**
   * An editor with unsaved changes registers a guard while mounted (ADR-0020 D9): opening a panel
   * asks it first, because the one-panel rule would close the editor. The guard returns `true`
   * when it blocks; it calls `proceed` once the visitor discards their changes.
   */
  registerLeaveGuard: (guard: LeaveGuard) => () => void;
}

export type LeaveGuard = (proceed: () => void) => boolean;

const WorkspaceContext = createContext<Workspace | null>(null);

export function useWorkspace(): Workspace {
  const workspace = useContext(WorkspaceContext);
  if (!workspace) throw new Error("useWorkspace() outside the workspace layout");
  return workspace;
}

/** Panel element ids (`aria-controls` of their toggles, desktop only). */
export const PANEL_IDS: Record<PanelId, string> = {
  ai: "panel-ai",
  appearance: "panel-appearance",
};

const CommandMenu = lazy(() => import("./command-menu"));
const prefetchCommandMenu = () => void import("./command-menu");

export function WorkspaceLayout() {
  const { session } = useSuspenseQuery(meQuery).data;
  const search = useSearch({ from: "/app" });
  if (!session) return <WorkspaceUnavailable reason="session" />;
  const brand = brandByKey(registry, session.tenant.verticalKey);
  if (!brand) return <WorkspaceUnavailable reason="brand" />;
  return <WorkspaceFrame brand={brand} session={session} search={search} />;
}

function WorkspaceFrame({
  brand,
  session,
  search,
}: {
  brand: OrvixBrand;
  session: Session;
  search: WorkspaceSearch;
}) {
  const navigate = useNavigate();
  const hasRail = useMediaQuery(MEDIA.rail);
  const desktop = useMediaQuery(MEDIA.desktop);
  const wide = useMediaQuery(MEDIA.wide);
  const instant = useInstantFirstPaint();
  const [railCollapsed, setRailCollapsed] = useRailCollapsed(desktop);
  const platform = useMemo(() => shortcutPlatform(navigator), []);

  // Panels: local state, mirrored into `?panel=` (replace, no scroll reset) for deep links.
  const [panels, setPanels] = useState<Record<PanelId, boolean>>(() => ({
    ai: search.panel === "ai",
    appearance: search.panel === "appearance",
  }));
  const panelsRef = useRef(panels);
  const leaveGuard = useRef<LeaveGuard | null>(null);
  const registerLeaveGuard = useCallback((guard: LeaveGuard) => {
    leaveGuard.current = guard;
    return () => {
      if (leaveGuard.current === guard) leaveGuard.current = null;
    };
  }, []);
  const applyPanel = useCallback(
    (id: PanelId, open: boolean) => {
      const other: PanelId = id === "ai" ? "appearance" : "ai";
      const next = { ...panelsRef.current, [id]: open };
      if (open && !wide) next[other] = false;
      panelsRef.current = next;
      setPanels(next);
      const shown: PanelId | undefined = next[id] ? id : next[other] ? other : undefined;
      void navigate({
        to: ".",
        search: (prev: WorkspaceSearch) => ({ ...prev, panel: shown }),
        replace: true,
        resetScroll: false,
      });
    },
    [navigate, wide],
  );
  const setPanel = useCallback(
    (id: PanelId, open: boolean) => {
      const guard = leaveGuard.current;
      if (open && guard?.(() => applyPanel(id, open))) return;
      applyPanel(id, open);
    },
    [applyPanel],
  );
  const closePanels = useCallback(() => {
    const next = { ai: false, appearance: false };
    panelsRef.current = next;
    setPanels(next);
  }, []);
  // Narrowing below 1680 px keeps only the assistant open.
  useEffect(() => {
    if (!wide && panels.ai && panels.appearance) setPanel("appearance", false);
  }, [wide, panels, setPanel]);

  const leadOpener = useRef<((id: string) => void) | null>(null);
  const registerLeadOpener = useCallback((open: (id: string) => void) => {
    leadOpener.current = open;
    return () => {
      if (leadOpener.current === open) leadOpener.current = null;
    };
  }, []);
  const openClient = useCallback(
    (id: string) => {
      const here = leadOpener.current;
      if (here) {
        here(id);
        return;
      }
      closePanels();
      // `panel` is set to undefined, not left out: the retained-params middleware would copy back
      // an absent key (1.9a gotcha).
      void navigate({
        to: "/app/pipeline",
        search: (prev: WorkspaceSearch) => ({ ...prev, panel: undefined, lead: id }),
      });
    },
    [closePanels, navigate],
  );

  const propertyOpener = useRef<((id: string) => void) | null>(null);
  const registerPropertyOpener = useCallback((open: (id: string) => void) => {
    propertyOpener.current = open;
    return () => {
      if (propertyOpener.current === open) propertyOpener.current = null;
    };
  }, []);
  const openProperty = useCallback(
    (id: string) => {
      const here = propertyOpener.current;
      if (here) {
        here(id);
        return;
      }
      closePanels();
      void navigate({
        to: "/app/catalog",
        search: (prev: WorkspaceSearch) => ({ ...prev, panel: undefined, item: id }),
      });
    },
    [closePanels, navigate],
  );

  const bookingOpener = useRef<((id: string) => void) | null>(null);
  const registerBookingOpener = useCallback((open: (id: string) => void) => {
    bookingOpener.current = open;
    return () => {
      if (bookingOpener.current === open) bookingOpener.current = null;
    };
  }, []);
  const openBooking = useCallback((id: string) => {
    const here = bookingOpener.current;
    if (!here) return false;
    here(id);
    return true;
  }, []);

  const [commandOpen, setCommandOpen] = useState(false);
  const [commandLoaded, setCommandLoaded] = useState(false);
  const openCommand = useCallback(() => {
    setCommandLoaded(true);
    setCommandOpen(true);
  }, []);
  useEffect(() => {
    const idle = window.requestIdleCallback ?? ((cb: () => void) => window.setTimeout(cb, 1500));
    idle(prefetchCommandMenu);
    idle(prefetchAssistant);
  }, []);
  // The desktop panel mounts the chat once it has opened (it stays mounted, inert, when closed).
  const [assistantUsed, setAssistantUsed] = useState(panels.ai);
  useEffect(() => {
    if (panels.ai) setAssistantUsed(true);
  }, [panels.ai]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const action = matchShortcut(event, platform);
      if (!action) return;
      event.preventDefault();
      if (action === "command") {
        setCommandLoaded(true);
        setCommandOpen((open) => !open);
      } else {
        setPanel("ai", !panelsRef.current.ai);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [platform, setPanel]);

  const workspace: Workspace = {
    brand,
    agency: agencyBrand(registry),
    session,
    platform,
    hasRail,
    desktop,
    railCollapsed,
    setRailCollapsed,
    panels,
    setPanel,
    closePanels,
    openCommand,
    openClient,
    registerLeadOpener,
    openProperty,
    registerPropertyOpener,
    openBooking,
    registerBookingOpener,
    registerLeaveGuard,
  };
  // Toasts keep clear of an open panel or sheet's composer and the phone dock (1.9b audit).
  const sidePanelOpen = desktop && (panels.ai || panels.appearance);
  const toastArea = useToastArea(sidePanelOpen, !desktop && (panels.ai || panels.appearance));
  // Preview builds only: another scope or right-to-left for the brand-switching gate.
  const scope = (__ORVIX_PREVIEW__ && search.preset) || brand.key;
  const dir = (__ORVIX_PREVIEW__ && search.dir) || brand.dir;

  return (
    <WorkspaceContext.Provider value={workspace}>
      <BrandScope
        preset={scope}
        dir={dir}
        data-instant={instant ? "" : undefined}
        className="relative isolate min-h-dvh bg-canvas text-foreground"
      >
        <AmbientLight aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10" />
        <TooltipProvider>
          <ToastProvider>
            <Realtime brand={brand} openClient={openClient} openBooking={openBooking}>
              <SkipLink />
              <div className={WORKSPACE_ROW}>
                {hasRail ? <WorkspaceRail className={WORKSPACE_RAIL} /> : null}
                {desktop ? (
                  <SidePanel
                    id={PANEL_IDS.ai}
                    side="start"
                    width={ASSISTANT_WIDTH}
                    open={panels.ai}
                    onOpenChange={(open) => setPanel("ai", open)}
                    title="Assistant"
                    description={`${brand.name} · Demo`}
                    icon={<AssistantOrb />}
                    closeLabel="Close the assistant"
                    className={WORKSPACE_STICKY}
                    footer={<AssistantFooter />}
                    headerActions={assistantUsed ? <AssistantHeaderActions /> : null}
                    bodyClassName="gap-0 overflow-hidden p-0"
                  >
                    {assistantUsed ? <AssistantBody /> : null}
                  </SidePanel>
                ) : null}
                <main
                  id="main"
                  tabIndex={-1}
                  data-view=""
                  className={`${WORKSPACE_MAIN} outline-none`}
                >
                  {hasRail ? null : <MobileTopBar />}
                  <RouteFade>
                    <Outlet />
                  </RouteFade>
                </main>
                {desktop ? (
                  <SidePanel
                    id={PANEL_IDS.appearance}
                    side="end"
                    width={344}
                    open={panels.appearance}
                    onOpenChange={(open) => setPanel("appearance", open)}
                    title="Appearance"
                    description="Saved on this device"
                    closeLabel="Close appearance"
                    className={WORKSPACE_STICKY}
                  >
                    <AppearanceBody />
                  </SidePanel>
                ) : null}
              </div>
              {desktop ? null : <PanelSheets />}
              {hasRail ? null : <MobileDock />}
              <Toaster style={toastArea} />
              {commandLoaded ? (
                <Suspense fallback={null}>
                  <CommandMenu open={commandOpen} onOpenChange={setCommandOpen} />
                </Suspense>
              ) : null}
            </Realtime>
          </ToastProvider>
        </TooltipProvider>
      </BrandScope>
    </WorkspaceContext.Provider>
  );
}

/**
 * The workspace's realtime client where it's built in (dev and preview builds until 2.13): with
 * `__ORVIX_REALTIME__` the literal `false`, production keeps only the children, and the client
 * module drops out of the bundle (`check:bundle` fails otherwise).
 */
function Realtime({
  brand,
  openClient,
  openBooking,
  children,
}: {
  brand: OrvixBrand;
  openClient: (id: string) => void;
  openBooking: (id: string) => boolean;
  children: ReactNode;
}) {
  return __ORVIX_REALTIME__ ? (
    <RealtimeClient brand={brand} openClient={openClient} openBooking={openBooking}>
      {children}
    </RealtimeClient>
  ) : (
    children
  );
}

/** Fades the page in after a navigation (opacity only); nothing animates on first load (§10). */
function RouteFade({ children }: { children: ReactNode }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const first = useRef(pathname);
  const [moved, setMoved] = useState(false);
  useEffect(() => {
    if (pathname !== first.current) setMoved(true);
  }, [pathname]);
  return (
    <div key={pathname} className={moved || pathname !== first.current ? "route-fade" : undefined}>
      {children}
    </div>
  );
}
