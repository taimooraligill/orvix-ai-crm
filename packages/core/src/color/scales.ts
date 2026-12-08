import { contrastRatio } from "./contrast";
import { fitText, fitUnderInk, fitUnderWhite } from "./fit";
import { mapGamut, type Oklch, toHex } from "./oklch";

/**
 * 12-step OKLCH scales (step 1.5, D1; ADR-0012 revision 1.5). Step roles: 1–2 backgrounds,
 * 3–5 component fills (normal, hover, pressed), 6–8 borders, 9–10 solid fills (normal, hover),
 * 11–12 text (secondary, primary). Steps 1–7 sit at fixed lightness; 8, 11 and 12 are fitted
 * to their contrast targets against steps 1–2, so every scale passes in both modes.
 */

export type ScaleName = "primary" | "secondary" | "neutral";
export const SCALE_NAMES: readonly ScaleName[] = ["primary", "secondary", "neutral"];
export const SCALE_STEPS = 12;

/** A step-9 solid with its label and step-10 hover. */
export interface ScaleSolid {
  readonly solid: Oklch;
  readonly hover: Oklch;
  readonly label: string;
}

export interface Scale {
  /** Steps 1–12 as `#rrggbb`. */
  readonly steps: readonly string[];
  /** Label colour for steps 9 and 10. */
  readonly contrast: string;
}

const LIGHT = {
  lightness: [0.988, 0.972, 0.946, 0.921, 0.894, 0.861, 0.815],
  chroma: [0.06, 0.12, 0.22, 0.3, 0.38, 0.46, 0.58],
} as const;
const DARK = {
  lightness: [0.18, 0.205, 0.245, 0.275, 0.305, 0.345, 0.4],
  chroma: [0.12, 0.16, 0.3, 0.38, 0.45, 0.52, 0.6],
} as const;

/** A solid fill from `source` whose label (white where it passes, else `ink`) reaches 4.6:1. */
export function solidFor(source: Oklch, ink: string): ScaleSolid {
  if (contrastRatio("#ffffff", source) >= 4.5) {
    const solid = fitUnderWhite(source, 4.6, 0);
    return { solid, hover: mapGamut([solid[0] - 0.05, solid[1], solid[2]]), label: "#ffffff" };
  }
  const solid = fitUnderInk(source, ink, 4.6, 0);
  return { solid, hover: mapGamut([solid[0] + 0.03, solid[1], solid[2]]), label: ink };
}

/** One 12-step scale of hue `source[2]` and chroma `source[1]`, for `mode`. */
export function buildScale(mode: "light" | "dark", source: Oklch, solid: ScaleSolid): Scale {
  const [, C, H] = source;
  const spec = mode === "light" ? LIGHT : DARK;
  const base = spec.lightness.map((l, i) => toHex(mapGamut([l, C * (spec.chroma[i] ?? 1), H])));
  const [s1, s2] = base as [string, string];
  const light = mode === "light";
  const step8 = light
    ? fitText([0, C * 0.72, H], [s1], 3.1, -1, 0.72)
    : fitText([0, C * 0.7, H], [s1], 3.1, 1, 0.46);
  const step11 = light
    ? fitText([0, C * 0.85, H], [s1, s2], 4.6, -1, 0.56)
    : fitText([0, C * 0.8, H], [s1, s2], 4.6, 1, 0.72);
  const step12 = light
    ? fitText([0, C * 0.45, H], [s1, s2], 4.6, -1, 0.3)
    : fitText([0, C * 0.3, H], [s1, s2], 4.6, 1, 0.93);
  return {
    steps: [
      ...base,
      toHex(step8),
      toHex(solid.solid),
      toHex(solid.hover),
      toHex(step11),
      toHex(step12),
    ],
    contrast: solid.label,
  };
}

/** `[label, foreground index, background index, minimum]` checks for every scale (1-based steps). */
export const SCALE_CHECKS: readonly (readonly [string, number, number, number])[] = [
  ["11 / 1", 11, 1, 4.5],
  ["11 / 2", 11, 2, 4.5],
  ["12 / 1", 12, 1, 4.5],
  ["12 / 2", 12, 2, 4.5],
  ["8 / 1", 8, 1, 3],
];
