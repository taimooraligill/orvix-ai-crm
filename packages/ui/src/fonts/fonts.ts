/**
 * Font facts shared by the build plugin (preloads, licences) and the tests (ADR-0016, U2).
 * `src/styles/fonts.css` holds the `@font-face` rules.
 */

/** Fontsource packages and versions (pinned in package.json; 2-day rule, 2026-12-08). */
export const FONT_PACKAGES = {
  inter: "@fontsource-variable/inter",
  serif: "@fontsource-variable/source-serif-4",
} as const;

/**
 * File stems preloaded on first load (Latin only; Latin Extended loads on demand). Source Serif 4
 * uses the optical-size file (owner, 1.5a gate); `check:bundle` budgets these at 170 KiB.
 */
export const PRELOAD_FONT_STEMS = [
  "inter-latin-wght-normal",
  "source-serif-4-latin-opsz-normal",
] as const;

/** OFL-1.1 licence files emitted next to the fonts in the build. */
export const FONT_LICENSES = [
  { package: FONT_PACKAGES.inter, fileName: "fonts/OFL-Inter.txt" },
  { package: FONT_PACKAGES.serif, fileName: "fonts/OFL-SourceSerif4.txt" },
] as const;

export const FONT_STACKS = {
  sans: '"Inter Variable", "Inter Fallback", ui-sans-serif, system-ui, "Segoe UI", Roboto, "Noto Sans", "Noto Sans Arabic", sans-serif',
  serif:
    '"Source Serif 4 Variable", "Source Serif 4 Fallback", ui-serif, Georgia, "Noto Serif", serif',
  mono: 'ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace',
} as const;

/** Vertical metrics in font units, as read by `@capsizecss/unpack` (`xWidthAvg` = its Latin average). */
export interface FontMetrics {
  readonly unitsPerEm: number;
  readonly ascent: number;
  readonly descent: number;
  readonly lineGap: number;
  readonly xWidthAvg: number;
}

/**
 * Reference metrics of the fallback faces: Liberation Sans / Serif Regular (metric-compatible with
 * Arial / Times New Roman), read with `@capsizecss/unpack` 4.0.1 from
 * `/usr/share/fonts/truetype/liberation/` on 2026-12-08. Inter over these matches Chrome's
 * published Inter-over-Arial example within 0.3 points (developer.chrome.com/blog/framework-tools-font-fallback).
 */
export const FALLBACK_REFERENCE: Readonly<Record<"sans" | "serif", FontMetrics>> = {
  sans: { unitsPerEm: 2048, ascent: 1854, descent: -434, lineGap: 67, xWidthAvg: 913 },
  serif: { unitsPerEm: 2048, ascent: 1825, descent: -443, lineGap: 87, xWidthAvg: 832 },
};

export interface FallbackOverrides {
  readonly sizeAdjust: string;
  readonly ascentOverride: string;
  readonly descentOverride: string;
  readonly lineGapOverride: string;
}

const percent = (value: number): string => `${(value * 100).toFixed(2)}%`;

/** `size-adjust` and metric overrides that make `fallback` occupy the web font's box. */
export function fallbackOverrides(web: FontMetrics, fallback: FontMetrics): FallbackOverrides {
  const size = web.xWidthAvg / web.unitsPerEm / (fallback.xWidthAvg / fallback.unitsPerEm);
  return {
    sizeAdjust: percent(size),
    ascentOverride: percent(web.ascent / web.unitsPerEm / size),
    descentOverride: percent(Math.abs(web.descent) / web.unitsPerEm / size),
    lineGapOverride: percent(web.lineGap / web.unitsPerEm / size),
  };
}
