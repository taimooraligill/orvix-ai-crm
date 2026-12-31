import "../styles/fonts.css";
import "./entry.css";
import { generateBrandTheme, PRESETS, type TokenMap } from "@orvix-ai-crm/core";
import axe from "axe-core";
import type { ReactNode } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { cdp } from "vitest/browser";
import { type ThemeScope, themeCss } from "../theme/theme-css";

/**
 * Shared browser-test harness for the 1.5b primitives: every preset as a scope (`pine` with sans
 * headings and roundness 0, as in the 1.5a tests), React rendering, and helpers for
 * computed colours, hit areas, axe and media emulation.
 */

// Real events drive these tests (vitest/browser `userEvent`), so React runs as in an app, not
// under `act()`: renders commit synchronously and effects flush before the next frame.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = false;

export const html = document.documentElement;
export const PRESET_KEYS = PRESETS.map((p) => p.key);

const themes = new Map(
  PRESETS.map((p) => {
    const r = generateBrandTheme(p.seeds);
    if (!r.ok) throw new Error(`${p.key} failed`);
    return [p.key, r.theme] as const;
  }),
);

export const tokens = (key: string, mode: "light" | "dark"): TokenMap =>
  themes.get(key)?.[mode] ?? ({} as TokenMap);

let installed = false;
export function installThemes(): void {
  if (installed) return;
  installed = true;
  const scopes: ThemeScope[] = PRESETS.map((p) => ({
    key: p.key,
    theme: themes.get(p.key) as ThemeScope["theme"],
    roundness: p.key === "pine" ? 0 : 0.55,
    heading: p.key === "pine" ? "sans" : "serif",
  }));
  const el = document.createElement("style");
  el.textContent = themeCss(scopes);
  document.head.append(el);
}

export function resetPage(preset = "lagoon", mode: "light" | "dark" = "light"): void {
  localStorage.clear();
  for (const [name, value] of Object.entries({
    "data-preset": preset,
    "data-mode": mode,
    "data-motion": "full",
    "data-surfaces": "glass",
  })) {
    html.setAttribute(name, value);
  }
  html.removeAttribute("dir");
  html.style.removeProperty("--glow");
}

const roots: Root[] = [];

/**
 * Loads the app's own font, for a file that measures text. Fails if the page doesn't ask for it first
 * or its file won't load: "Inter Fallback" counts as loaded too, and it's only a system font.
 */
export async function loadAppFont(): Promise<void> {
  const font = '"Inter Variable"';
  const first = getComputedStyle(document.body).fontFamily.split(",")[0];
  if (first !== font) throw new Error(`The page asks for ${first} first, not for ${font}.`);
  const faces = await document.fonts.load(`12px ${font}`);
  const loaded = faces.map((face) => `${face.family} ${face.status}`);
  if (faces.length !== 1 || faces[0]?.status !== "loaded") {
    throw new Error(`The app's font isn't loaded: ${loaded.join(", ") || "it has no file"}.`);
  }
}

export const nextFrame = () =>
  new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(undefined))));

/** Renders into a fresh container on `<body>`, commits synchronously and lets effects run. */
export async function render(ui: ReactNode): Promise<HTMLElement> {
  const container = document.createElement("div");
  container.setAttribute("data-testroot", "");
  document.body.append(container);
  const root = createRoot(container);
  roots.push(root);
  flushSync(() => root.render(ui));
  await nextFrame();
  return container;
}

export async function cleanup(): Promise<void> {
  flushSync(() => {
    for (const root of roots.splice(0)) root.unmount();
  });
  document.body.replaceChildren();
  await cdp().send("Emulation.setEmulatedMedia", { features: [] });
  await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: false });
  // Move the pointer off the page. One pointer serves every file in a tab, so a click at the
  // top-left (where each test renders) would hover the next test's first control and change its
  // styles: the rail's 2 px hover nudge failed CI 48219898872. (-1, -1) clears :hover; (0, 0)
  // doesn't, as the test frame starts there.
  await cdp().send("Input.dispatchMouseEvent", { type: "mouseMoved", x: -1, y: -1 });
}

export const style = (el: Element) => getComputedStyle(el);
export const byTestId = (id: string, root: ParentNode = document) =>
  root.querySelector(`[data-testid="${id}"]`) as HTMLElement;

export function hexOf(rgb: string): string {
  const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(rgb);
  if (!m) throw new Error(`Not an rgb() colour: ${rgb}`);
  return `#${[m[1], m[2], m[3]].map((v) => Number(v).toString(16).padStart(2, "0")).join("")}`;
}

/** Resolves a custom property as computed on `el` (scoped tokens differ per subtree). */
export const token = (el: Element, name: string) => style(el).getPropertyValue(name).trim();

/** Waits until `check` passes (popups mount and settle across a few frames). */
export async function until<T>(
  check: () => T | null | undefined | false,
  timeout = 2000,
): Promise<T> {
  const start = performance.now();
  for (;;) {
    const value = check();
    if (value) return value;
    if (performance.now() - start > timeout) throw new Error("until(): timed out");
    await new Promise((r) => requestAnimationFrame(() => r(undefined)));
  }
}

export async function settle(el: Element): Promise<void> {
  await Promise.all(
    el.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => undefined)),
  );
}

/**
 * Whether `el`'s clickable region (its shape after border-radius, plus pseudo-element hit areas)
 * contains a circle of `diameter` px centred on it. Stricter than WCAG 2.5.8's bounding box, and it
 * makes the spacing exception's circle lie inside the target itself. Points are sampled 1 px inside
 * the circle's edge, so a shared edge between adjacent segments (sub-pixel layout) doesn't count.
 */
export function hitsCircle(el: Element, diameter: number): boolean {
  const r = el.getBoundingClientRect();
  const cx = r.left + r.width / 2;
  const cy = r.top + r.height / 2;
  const radius = diameter / 2 - 1;
  const points: [number, number][] = [[cx, cy]];
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * 2 * Math.PI;
    points.push([cx + radius * Math.cos(a), cy + radius * Math.sin(a)]);
  }
  return points.every(([x, y]) => {
    const hit = document.elementFromPoint(x, y);
    return hit !== null && (hit === el || el.contains(hit));
  });
}

export async function emulate(features: { name: string; value: string }[]): Promise<void> {
  await cdp().send("Emulation.setEmulatedMedia", { features });
}

/** Touch emulation: Chromium then matches `(pointer: coarse)` and `(hover: none)`. */
export async function emulateTouch(enabled: boolean): Promise<void> {
  await cdp().send("Emulation.setTouchEmulationEnabled", { enabled, maxTouchPoints: 5 });
}

export interface AxeIssue {
  id: string;
  impact: string;
  targets: string[];
}

/**
 * Waits until every animation that will end has ended. Text that's still fading in has too little
 * contrast on its way: axe read the phone tabs' panel 40 ms into its 320 (CI 52945003010).
 */
async function still(timeout = 5000): Promise<void> {
  const moving = () =>
    document
      .getAnimations()
      .filter(
        ({ playState, effect }) =>
          playState === "running" && effect?.getComputedTiming().endTime !== Infinity,
      );
  const start = performance.now();
  // Two calm frames in a row: one animation can start another as it ends.
  for (let calm = 0; calm < 2; calm = moving().length > 0 ? 0 : calm + 1) {
    if (performance.now() - start > timeout) {
      const names = moving().map((a) =>
        a instanceof CSSAnimation ? a.animationName : a.id || "?",
      );
      throw new Error(`still(): moving after ${timeout} ms: ${names.join(", ")}`);
    }
    await new Promise((r) => requestAnimationFrame(() => r(undefined)));
  }
}

/**
 * axe-core on `context`, once nothing moves any more: serious and critical violations only. Its
 * default rules, as at the 1.5a gate, plus `target-size` (WCAG 2.5.8), which axe ships disabled.
 * No test calls axe itself, so none can forget to wait.
 */
export async function seriousAxe(context: Element | Document = document): Promise<AxeIssue[]> {
  await still();
  const result = await axe.run(context, {
    resultTypes: ["violations"],
    rules: { "target-size": { enabled: true } },
  });
  return result.violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map((v) => ({
      id: v.id,
      impact: v.impact ?? "",
      targets: v.nodes.map((n) => n.target.join(" ")),
    }));
}
