import { type ColorInput, contrastRatio } from "./contrast";
import { mapGamut, type Oklch } from "./oklch";

/**
 * Lightness fitting, ported unchanged from the step 1.1 generator (ADR-0012): every search walks
 * lightness in 0.005 steps and stops at a fixed bound, so results are deterministic. A fit that
 * reaches its bound without passing is caught by the contrast checks, never emitted silently.
 */

/** Darkens until a white label reaches `target` even on the brightest gloss stop (L + `hiDelta`). */
export function fitUnderWhite([L, C, H]: Oklch, target = 4.6, hiDelta = 0.045): Oklch {
  let l = L;
  while (l > 0.2 && contrastRatio("#ffffff", [l + hiDelta, C, H]) < target) l -= 0.005;
  return mapGamut([l, C, H]);
}

/** Lightens until an `ink` label reaches `target` even on the darkest gloss stop (L − `loDelta`). */
export function fitUnderInk([L, C, H]: Oklch, ink: string, target = 4.6, loDelta = 0.06): Oklch {
  let l = L;
  while (l < 0.95 && contrastRatio(ink, [l - loDelta, C, H]) < target) l += 0.005;
  return mapGamut([l, C, H]);
}

/**
 * Text colour of chroma `C` and hue `H`: from `start`, steps lightness in direction `dir` (−1
 * darker, +1 lighter) until it reaches `target` on every background.
 */
export function fitText(
  [, C, H]: Oklch,
  backgrounds: readonly ColorInput[],
  target = 4.6,
  dir: -1 | 1 = -1,
  start?: number,
): Oklch {
  let l = start ?? (dir < 0 ? 0.62 : 0.6);
  const ok = (x: number) => backgrounds.every((bg) => contrastRatio([x, C, H], bg) >= target);
  while (!ok(l) && l > 0.05 && l < 0.98) l += dir * 0.005;
  return mapGamut([l, C, H]);
}
