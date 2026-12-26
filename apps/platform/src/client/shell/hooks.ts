import {
  type Appearance,
  readAppearance,
  resolvedMode,
  subscribeAppearance,
} from "@orvix-ai-crm/ui";
import { useEffect, useState, useSyncExternalStore } from "react";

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
