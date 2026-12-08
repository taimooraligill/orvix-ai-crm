import {
  APPEARANCE_STORAGE_KEY,
  type Appearance,
  appearanceAttributes,
  parseAppearance,
  type ResolvedMode,
} from "./preferences";

/**
 * Runtime appearance (ADR-0012 revision 1.5): reads and writes the stored preference, keeps the
 * `<html>` attributes in step with it, follows the system mode and other tabs, and cross-fades
 * mode changes through a same-document View Transition (U3). Framework-free; the app wraps it.
 */

const DARK_QUERY = "(prefers-color-scheme: dark)";
const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

type Listener = (appearance: Appearance) => void;
const listeners = new Set<Listener>();
let started = false;

function storage(): Storage | undefined {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

export function readAppearance(): Appearance {
  return parseAppearance(storage()?.getItem(APPEARANCE_STORAGE_KEY) ?? null);
}

export function resolvedMode(): ResolvedMode {
  return document.documentElement.getAttribute("data-mode") === "light" ? "light" : "dark";
}

function prefersDark(): boolean {
  return window.matchMedia(DARK_QUERY).matches;
}

function motionAllowed(appearance: Appearance): boolean {
  return appearance.motion === "full" && !window.matchMedia(REDUCED_MOTION_QUERY).matches;
}

/**
 * Cross-fades run only in a top-level document. Found in 1.5b: in Chromium 159 a View Transition
 * started inside an iframe while a CSS transition starts (a switch knob) crashes the renderer
 * (5 of 5 runs; 0 of 5 at top level), so an embedded widget switches instantly instead.
 */
function topLevel(): boolean {
  try {
    return window.self === window.top;
  } catch {
    return false;
  }
}

/** Keeps `<meta name="theme-color">` equal to the painted canvas (mobile browser chrome). */
function syncThemeColor(): void {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  const canvas = getComputedStyle(document.documentElement).getPropertyValue("--canvas").trim();
  if (meta && canvas) meta.content = canvas;
}

/**
 * Sets the attributes for `appearance`. With `animate`, a mode change cross-fades through a View
 * Transition when motion is allowed, the document is top-level and the API exists; otherwise it
 * switches instantly.
 */
export function applyAppearance(appearance: Appearance, { animate = false } = {}): void {
  const root = document.documentElement;
  const attributes = appearanceAttributes(appearance, prefersDark());
  const modeChanges = root.getAttribute("data-mode") !== attributes["data-mode"];
  const apply = () => {
    for (const [name, value] of Object.entries(attributes)) root.setAttribute(name, value);
    syncThemeColor();
  };
  if (
    animate &&
    modeChanges &&
    motionAllowed(appearance) &&
    topLevel() &&
    "startViewTransition" in document
  ) {
    document.startViewTransition(apply);
  } else {
    apply();
  }
}

/** Stores a change, applies it (animated) and notifies subscribers. */
export function setAppearance(patch: Partial<Appearance>): Appearance {
  const next = { ...readAppearance(), ...patch };
  try {
    storage()?.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Storage full or disabled: the change still applies for this page view.
  }
  applyAppearance(next, { animate: true });
  for (const listener of listeners) listener(next);
  return next;
}

export function subscribeAppearance(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * Starts following the system mode and other tabs (idempotent). The head script has already
 * applied the stored preference before first paint, so this never animates on load.
 */
export function startAppearance(): void {
  if (started) return;
  started = true;
  applyAppearance(readAppearance());
  window.matchMedia(DARK_QUERY).addEventListener("change", () => {
    const current = readAppearance();
    if (current.mode !== "system") return;
    applyAppearance(current, { animate: true });
    for (const listener of listeners) listener(current);
  });
  window.addEventListener("storage", (event) => {
    if (event.key !== APPEARANCE_STORAGE_KEY) return;
    const current = readAppearance();
    applyAppearance(current, { animate: true });
    for (const listener of listeners) listener(current);
  });
}
