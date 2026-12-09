import {
  type Appearance,
  readAppearance,
  resolvedMode,
  subscribeAppearance,
} from "@orvix-ai-crm/ui";
import { type CSSProperties, useEffect, useState, useSyncExternalStore } from "react";

/** Breakpoints (design-system §11, ADR-0017). */
export const MEDIA = {
  /** The rail exists (otherwise the top bar and the dock). */
  rail: "(min-width: 768px)",
  /** Panels sit inline beside the page (otherwise they open as sheets); the rail starts expanded. */
  desktop: "(min-width: 1280px)",
  /** Both side panels may be open at once. */
  wide: "(min-width: 1680px)",
} as const;

export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const list = matchMedia(query);
      list.addEventListener("change", onChange);
      return () => list.removeEventListener("change", onChange);
    },
    () => matchMedia(query).matches,
  );
}

/** The stored appearance preference, kept current. */
export function useAppearance(): Appearance {
  const [appearance, setAppearance] = useState(readAppearance);
  useEffect(() => subscribeAppearance(setAppearance), []);
  return appearance;
}

/** The painted mode (`<html data-mode>`), so `System` reports what is shown. */
export function usePaintedMode(): "light" | "dark" {
  return useSyncExternalStore((onChange) => {
    const observer = new MutationObserver(onChange);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-mode"],
    });
    return () => observer.disconnect();
  }, resolvedMode);
}

/** Sets `document.title` while mounted. */
export function useDocumentTitle(title: string): void {
  useEffect(() => {
    document.title = title;
  }, [title]);
}

/** `true` for the first painted frames, so deep-linked panels open without animation. */
export function useInstantFirstPaint(): boolean {
  const [instant, setInstant] = useState(true);
  useEffect(() => {
    let id = requestAnimationFrame(() => {
      id = requestAnimationFrame(() => setInstant(false));
    });
    return () => cancelAnimationFrame(id);
  }, []);
  return instant;
}

const RAIL_KEY = "orvix:rail";

/** The user's rail choice (remembered), else collapsed below the desktop breakpoint. */
export function useRailCollapsed(desktop: boolean): [boolean, (collapsed: boolean) => void] {
  const [stored, setStored] = useState<boolean | null>(() => {
    try {
      const value = localStorage.getItem(RAIL_KEY);
      return value === "collapsed" ? true : value === "expanded" ? false : null;
    } catch {
      return null;
    }
  });
  const set = (collapsed: boolean) => {
    setStored(collapsed);
    try {
      localStorage.setItem(RAIL_KEY, collapsed ? "collapsed" : "expanded");
    } catch {
      // Storage disabled: the choice lasts for this page view.
    }
  };
  return [stored ?? !desktop, set];
}

// ── Where toasts may sit (1.9b audit) ───────────────────────────────────────────────────────

/** The toast's width cap (26rem) and its gap to what it must not cover. */
const TOAST_MAX_PX = 416;
const TOAST_GAP_PX = 8;

/**
 * Toasts stay at the bottom centre, but of the area that's free (design-system §11 "Toast"):
 * just above an open assistant sheet's composer, across its width (tablets and phones); over the
 * main column while a desktop side panel is open, so the panel and its composer stay uncovered;
 * above the floating dock on phones. `undefined` keeps the default (the viewport's bottom centre).
 */
export function measureToastArea(sidePanelOpen: boolean): CSSProperties | undefined {
  const vw = document.documentElement.clientWidth;
  const vh = window.innerHeight;
  const composer = document.querySelector<HTMLElement>(
    '[role="dialog"][data-open] [data-slot="composer"]',
  );
  if (composer) {
    const r = composer.getBoundingClientRect();
    return {
      left: Math.round(r.left),
      right: Math.round(vw - r.right),
      bottom: Math.round(vh - r.top + TOAST_GAP_PX),
      width: Math.round(Math.min(TOAST_MAX_PX, r.width)),
    };
  }
  const dock = document.querySelector<HTMLElement>('[data-slot="dock"]');
  const main = document.getElementById("main");
  if (!dock && !(sidePanelOpen && main)) return undefined;
  const area: CSSProperties = {};
  if (dock) area.bottom = Math.round(vh - dock.getBoundingClientRect().top + TOAST_GAP_PX);
  if (sidePanelOpen && main) {
    const m = main.getBoundingClientRect();
    area.left = Math.round(Math.max(0, m.left));
    area.right = Math.round(Math.max(0, vw - m.right));
    area.width = Math.round(Math.min(TOAST_MAX_PX, m.width - 32));
  }
  return area;
}

const sameArea = (a: CSSProperties | undefined, b: CSSProperties | undefined) =>
  JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/**
 * `measureToastArea`, kept current: on resize, when panels open or close, while a sheet slides in
 * (transition ends), and as the composer grows with a draft.
 */
export function useToastArea(
  sidePanelOpen: boolean,
  sheetOpen: boolean,
): CSSProperties | undefined {
  const [area, setArea] = useState<CSSProperties | undefined>(undefined);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `sheetOpen` restarts the short poll for a sheet's lazily loaded composer.
  useEffect(() => {
    let frame = 0;
    let watched: Element | null = null;
    const resize = new ResizeObserver(() => schedule());
    const measure = () => {
      frame = 0;
      const next = measureToastArea(sidePanelOpen);
      setArea((prev) => (sameArea(prev, next) ? prev : next));
      const composer = document.querySelector('[role="dialog"][data-open] [data-slot="composer"]');
      if (composer !== watched) {
        if (watched) resize.unobserve(watched);
        if (composer) resize.observe(composer);
        watched = composer;
      }
    };
    const schedule = () => {
      if (frame === 0) frame = requestAnimationFrame(measure);
    };
    // A sheet's chat loads on demand: look for its composer for a moment after it opens.
    let tries = 0;
    const poll = window.setInterval(() => {
      schedule();
      if (++tries >= 20) window.clearInterval(poll);
    }, 100);
    const main = document.getElementById("main");
    if (main) resize.observe(main);
    window.addEventListener("resize", schedule);
    document.addEventListener("transitionend", schedule, true);
    schedule();
    return () => {
      window.clearInterval(poll);
      window.removeEventListener("resize", schedule);
      document.removeEventListener("transitionend", schedule, true);
      resize.disconnect();
      if (frame !== 0) cancelAnimationFrame(frame);
    };
  }, [sidePanelOpen, sheetOpen]);
  return area;
}
