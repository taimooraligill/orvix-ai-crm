import { contrastRatio, over, rgba } from "./contrast";
import { fitText, fitUnderInk, fitUnderWhite } from "./fit";
import { hexToOklch, mapGamut, type Oklch, toHex } from "./oklch";
import type { BrandSeeds } from "./presets";
import { buildScale, SCALE_CHECKS, type Scale, type ScaleName, solidFor } from "./scales";

/**
 * Brand theme generator (ADR-0012, revision 1.5): three seeds → light and dark semantic tokens,
 * 12-step scales and a WCAG 2.2 AA check of every text and control pair.
 *
 * The 28 semantic tokens per mode follow the step 1.1 rules exactly (golden test). New in 1.5:
 * `--sidebar-ring` with ring checks on every surface (U1), the scales (D1), and a repair pass that
 * refits the link only when the chip pair would fail, so the presets' output never changes.
 * Checks are computed on the emitted `#rrggbb` values (what the browser paints).
 */

export type ThemeMode = "light" | "dark";
/** CSS custom property → value (`#rrggbb` or `rgba(…)`), in emission order. */
export type TokenMap = Readonly<Record<string, string>>;

export interface ContrastCheck {
  readonly scope: ThemeMode | "status";
  readonly label: string;
  readonly foreground: string;
  readonly background: string;
  readonly ratio: number;
  readonly min: number;
  readonly ok: boolean;
}

export interface BrandTheme {
  readonly light: TokenMap;
  readonly dark: TokenMap;
  readonly checks: readonly ContrastCheck[];
}

export type BrandThemeResult =
  | { readonly ok: true; readonly theme: BrandTheme }
  | {
      readonly ok: false;
      readonly failures: readonly ContrastCheck[];
      readonly checks: readonly ContrastCheck[];
    };

/** Label ink for bright fills. */
export const INK = "#141821";
const WHITE = "#ffffff";
/** Fixed dark surfaces (ADR-0012). */
export const DARK_SURFACES = {
  canvas: "#0b0e14",
  surface: "#121620",
  surface2: "#171c26",
  foreground: "#f0f2f4",
  muted: "#a7abb3",
  input: "#686d76",
} as const;
/** Glass tint: the minimum that keeps glass text readable over the worst-case backdrop. */
export const GLASS_ALPHA = { light: 0.86, dark: 0.8 } as const;
/** Shared status colours (design-system §4); identical for every brand. */
export const STATUS_COLORS = {
  success: "#137738",
  danger: "#be2323",
  warning: "#8d5406",
  replay: "#953490",
  live: "#22b35e",
  dangerTextDark: "#ff8a80",
} as const;

/**
 * The two colours that draw data (design-system §14, ADR-0022): one hue, shared by every brand like
 * the status colours, and set per mode. `1` is the series that matters most, so it stands out from
 * the card more. `color.test.ts` holds how far apart they must stay, from each other and from every
 * status colour, for people with and without colour blindness.
 */
export const DATA_COLORS = {
  light: { 1: "#3d64bb", 2: "#7694d3" },
  dark: { 1: "#7694d3", 2: "#3d64bb" },
} as const;

const SOFT_ALPHA_DARK = 0.16;

function checker(scope: ContrastCheck["scope"], into: ContrastCheck[]) {
  return (label: string, foreground: string, background: string, min: number) => {
    const ratio = contrastRatio(foreground, background);
    into.push({ scope, label, foreground, background, ratio, min, ok: ratio >= min });
  };
}

function scaleTokens(name: ScaleName, scale: Scale): Record<string, string> {
  const tokens: Record<string, string> = {};
  scale.steps.forEach((value, i) => {
    tokens[`--${name}-${i + 1}`] = value;
  });
  tokens[`--${name}-contrast`] = scale.contrast;
  return tokens;
}

function checkScale(check: ReturnType<typeof checker>, name: ScaleName, scale: Scale): void {
  const step = (n: number) => scale.steps[n - 1] as string;
  for (const [label, fg, bg, min] of SCALE_CHECKS)
    check(`${name} scale ${label}`, step(fg), step(bg), min);
  check(`${name} scale label / 9`, scale.contrast, step(9), 4.5);
  check(`${name} scale label / 10`, scale.contrast, step(10), 4.5);
}

function lightTokens(seeds: BrandSeeds, checks: ContrastCheck[]): TokenMap {
  const seed = hexToOklch(seeds.primary);
  const sec = hexToOklch(seeds.secondary);
  const tint = hexToOklch(seeds.tint);
  const glassWorst = over(WHITE, GLASS_ALPHA.light, "#000000");

  const whiteOnPrimary = contrastRatio(WHITE, seed) >= 4.5;
  const prim = whiteOnPrimary ? fitUnderWhite(seed) : fitUnderInk(seed, INK);
  const onPrim = whiteOnPrimary ? WHITE : INK;
  const primHi = mapGamut([prim[0] + 0.045, prim[1], prim[2]]);
  const primLo = mapGamut([prim[0] - 0.06, prim[1] * 1.02, prim[2]]);
  const primHover = whiteOnPrimary
    ? mapGamut([prim[0] - 0.05, prim[1], prim[2]])
    : mapGamut([prim[0] + 0.03, prim[1], prim[2]]);
  const canvas = mapGamut([0.958, Math.min(tint[1], 0.014), tint[2]]);
  const surface2 = mapGamut([0.982, Math.min(tint[1], 0.008), tint[2]]);
  const fg = mapGamut([0.21, Math.min(sec[1], 0.03), sec[2]]);
  const muted = fitText(
    [0, Math.min(tint[1], 0.016), tint[2]],
    [toHex(canvas), WHITE, toHex(surface2), glassWorst],
    4.6,
    -1,
    0.56,
  );
  const border = mapGamut([0.905, Math.min(tint[1], 0.012), tint[2]]);
  const input = fitText(
    [0, Math.min(tint[1], 0.014), tint[2]],
    [WHITE, toHex(canvas)],
    3.1,
    -1,
    0.7,
  );
  const soft = mapGamut([0.94, 0.035, seed[2]]);
  const linkBase: Oklch = whiteOnPrimary ? prim : mapGamut([0.5, Math.min(seed[1], 0.13), seed[2]]);
  const linkSource: Oklch = [0, Math.min(seed[1], 0.13), seed[2]];
  let link =
    contrastRatio(linkBase, canvas) >= 4.6 && contrastRatio(linkBase, WHITE) >= 4.6
      ? linkBase
      : fitText(linkSource, [toHex(canvas), WHITE], 4.6, -1, 0.55);
  // Repair (1.5): refit against the chip too, only when the 1.1 rule would fail there.
  if (contrastRatio(toHex(link), toHex(soft)) < 4.5) {
    const bgs = [toHex(canvas), WHITE, toHex(soft)];
    link = bgs.every((bg) => contrastRatio(linkBase, bg) >= 4.6)
      ? linkBase
      : fitText(linkSource, bgs, 4.6, -1, 0.55);
  }
  const side = mapGamut([Math.min(sec[0], 0.36), sec[1], sec[2]]);
  const sideFg = mapGamut([0.97, 0.008, tint[2]]);
  const sideMuted = fitText([0, Math.min(sec[1], 0.04), sec[2]], [toHex(side)], 4.6, 1, 0.74);
  const sideRing = fitText(linkSource, [toHex(side)], 3.1, 1, 0.66);

  const hex = {
    canvas: toHex(canvas),
    surface2: toHex(surface2),
    fg: toHex(fg),
    muted: toHex(muted),
    border: toHex(border),
    input: toHex(input),
    link: toHex(link),
    prim: toHex(prim),
    primHi: toHex(primHi),
    primLo: toHex(primLo),
    primHover: toHex(primHover),
    soft: toHex(soft),
    side: toHex(side),
    sideFg: toHex(sideFg),
    sideMuted: toHex(sideMuted),
    sideRing: toHex(sideRing),
  };

  const primaryScale = buildScale("light", seed, { solid: prim, hover: primHover, label: onPrim });
  const secondaryScale = buildScale("light", sec, solidFor(sec, INK));
  const neutralSource: Oklch = [tint[0], Math.min(tint[1], 0.02), tint[2]];
  const neutralScale = buildScale(
    "light",
    neutralSource,
    solidFor([0.52, neutralSource[1], tint[2]], INK),
  );

  const check = checker("light", checks);
  check("text / canvas", hex.fg, hex.canvas, 4.5);
  check("text / card", hex.fg, WHITE, 4.5);
  check("secondary text / canvas", hex.muted, hex.canvas, 4.5);
  check("secondary text / card", hex.muted, WHITE, 4.5);
  check("button label / button top", onPrim, hex.primHi, 4.5);
  check("button label / button", onPrim, hex.prim, 4.5);
  check("button label / button base", onPrim, hex.primLo, 4.5);
  check("button label / hover", onPrim, hex.primHover, 4.5);
  check("link / canvas", hex.link, hex.canvas, 4.5);
  check("link / card", hex.link, WHITE, 4.5);
  check("chip text / chip", hex.link, hex.soft, 4.5);
  check("focus ring / canvas", hex.link, hex.canvas, 3);
  check("field border / card", hex.input, WHITE, 3);
  check("sidebar text / sidebar", hex.sideFg, hex.side, 4.5);
  check("sidebar secondary / sidebar", hex.sideMuted, hex.side, 4.5);
  check("glass text (worst backdrop)", hex.fg, glassWorst, 4.5);
  check("glass secondary (worst)", hex.muted, glassWorst, 4.5);
  // 1.5 (U1): the ring on every surface it can sit on.
  check("focus ring / card", hex.link, WHITE, 3);
  check("focus ring / raised", hex.link, hex.surface2, 3);
  check("focus ring / glass (worst backdrop)", hex.link, glassWorst, 3);
  check("sidebar focus ring / sidebar", hex.sideRing, hex.side, 3);
  checkScale(check, "primary", primaryScale);
  checkScale(check, "secondary", secondaryScale);
  checkScale(check, "neutral", neutralScale);

  return {
    "--canvas": hex.canvas,
    "--surface": WHITE,
    "--surface-2": hex.surface2,
    "--foreground": hex.fg,
    "--muted-foreground": hex.muted,
    "--border": hex.border,
    "--input": hex.input,
    "--ring": hex.link,
    "--link": hex.link,
    "--primary": hex.prim,
    "--primary-hi": hex.primHi,
    "--primary-lo": hex.primLo,
    "--primary-hover": hex.primHover,
    "--primary-foreground": onPrim,
    "--soft": hex.soft,
    "--soft-foreground": hex.link,
    "--sidebar": hex.side,
    "--sidebar-foreground": hex.sideFg,
    "--sidebar-muted": hex.sideMuted,
    "--sidebar-active": hex.canvas,
    "--sidebar-active-foreground": hex.fg,
    "--glass": `rgba(255,255,255,${GLASS_ALPHA.light})`,
    "--glass-edge": "rgba(255,255,255,.95)",
    "--glass-border": "rgba(20,24,33,.08)",
    "--hairline": "rgba(20,24,33,.08)",
    "--bloom-a": rgba(mapGamut([0.78, 0.12, seed[2]]), 0.38),
    "--bloom-b": rgba(mapGamut([0.84, 0.06, sec[2]]), 0.32),
    "--glow-color": rgba(prim, 0.45),
    "--sidebar-ring": hex.sideRing,
    ...scaleTokens("primary", primaryScale),
    ...scaleTokens("secondary", secondaryScale),
    ...scaleTokens("neutral", neutralScale),
  };
}

function darkTokens(seeds: BrandSeeds, checks: ContrastCheck[]): TokenMap {
  const D = DARK_SURFACES;
  const dseed = hexToOklch(seeds.primaryDark ?? seeds.primary);
  const sec = hexToOklch(seeds.secondary);
  const tint = hexToOklch(seeds.tint);

  const dWhite = contrastRatio(WHITE, fitUnderWhite(dseed)) >= 4.5 && dseed[0] < 0.7;
  const dprim = dWhite ? fitUnderWhite(dseed) : fitUnderInk(dseed, INK);
  const dOn = dWhite ? WHITE : INK;
  const dHi = mapGamut([dprim[0] + 0.045, dprim[1], dprim[2]]);
  const dLo = mapGamut([dprim[0] - 0.06, dprim[1], dprim[2]]);
  const dHover = dWhite
    ? mapGamut([dprim[0] - 0.04, dprim[1], dprim[2]])
    : mapGamut([dprim[0] + 0.03, dprim[1], dprim[2]]);
  const linkSource: Oklch = [0, Math.min(dseed[1], 0.12), dseed[2]];
  const softOnSurface = over(toHex(dprim), SOFT_ALPHA_DARK, D.surface);
  let dlink = fitText(linkSource, [D.canvas, D.surface, D.surface2], 4.6, 1, 0.74);
  // Repair (1.5): refit against the chip too, only when the 1.1 rule would fail there.
  if (contrastRatio(toHex(dlink), softOnSurface) < 4.5) {
    dlink = fitText(linkSource, [D.canvas, D.surface, D.surface2, softOnSurface], 4.6, 1, 0.74);
  }
  const bloomA = mapGamut([0.62, 0.16, dseed[2]]);
  const brightestBloom = over(toHex(bloomA), 0.24, D.canvas);
  // Repair (1.5): a bright dark-mode primary can show through 80% glass enough to fail the
  // secondary text above it; only then the glass darkens in 1% steps (max 95%).
  let glassPercent = Math.round(GLASS_ALPHA.dark * 100);
  const glassOver = (under: string) => over(D.surface, glassPercent / 100, under);
  while (glassPercent < 95 && contrastRatio(D.muted, glassOver(toHex(dHi))) < 4.5)
    glassPercent += 1;
  const glassAlpha = glassPercent / 100;
  const glassOverBloom = glassOver(brightestBloom);
  const glassOverButton = glassOver(toHex(dHi));

  const hex = {
    prim: toHex(dprim),
    hi: toHex(dHi),
    lo: toHex(dLo),
    hover: toHex(dHover),
    link: toHex(dlink),
  };

  const primaryScale = buildScale("dark", dseed, { solid: dprim, hover: dHover, label: dOn });
  const secondaryScale = buildScale("dark", sec, solidFor(sec, INK));
  const neutralSource: Oklch = [tint[0], Math.min(tint[1], 0.02), tint[2]];
  const neutralScale = buildScale(
    "dark",
    neutralSource,
    solidFor([0.52, neutralSource[1], tint[2]], INK),
  );

  const check = checker("dark", checks);
  check("text / canvas", D.foreground, D.canvas, 4.5);
  check("secondary text / card", D.muted, D.surface, 4.5);
  check("secondary text / raised", D.muted, D.surface2, 4.5);
  check("button label / button top", dOn, hex.hi, 4.5);
  check("button label / button", dOn, hex.prim, 4.5);
  check("button label / button base", dOn, hex.lo, 4.5);
  check("button label / hover", dOn, hex.hover, 4.5);
  check("link / canvas", hex.link, D.canvas, 4.5);
  check("link / card", hex.link, D.surface, 4.5);
  check("chip text / chip", hex.link, softOnSurface, 4.5);
  check("focus ring / canvas", hex.link, D.canvas, 3);
  check("field border / card", D.input, D.surface, 3);
  check("glass text over light bloom", D.foreground, glassOverBloom, 4.5);
  check("glass secondary over light bloom", D.muted, glassOverBloom, 4.5);
  check("glass secondary over a button", D.muted, glassOverButton, 4.5);
  // 1.5 (U1): the ring on every surface it can sit on (the dark sidebar is glass).
  check("focus ring / card", hex.link, D.surface, 3);
  check("focus ring / raised", hex.link, D.surface2, 3);
  check("focus ring / glass over light bloom", hex.link, glassOverBloom, 3);
  check("sidebar focus ring / glass sidebar over light bloom", hex.link, glassOverBloom, 3);
  checkScale(check, "primary", primaryScale);
  checkScale(check, "secondary", secondaryScale);
  checkScale(check, "neutral", neutralScale);

  return {
    "--canvas": D.canvas,
    "--surface": D.surface,
    "--surface-2": D.surface2,
    "--foreground": D.foreground,
    "--muted-foreground": D.muted,
    "--border": "rgba(255,255,255,.08)",
    "--input": D.input,
    "--ring": hex.link,
    "--link": hex.link,
    "--primary": hex.prim,
    "--primary-hi": hex.hi,
    "--primary-lo": hex.lo,
    "--primary-hover": hex.hover,
    "--primary-foreground": dOn,
    "--soft": rgba(dprim, SOFT_ALPHA_DARK),
    "--soft-foreground": hex.link,
    "--sidebar": `rgba(18,22,32,${glassAlpha})`,
    "--sidebar-foreground": D.foreground,
    "--sidebar-muted": D.muted,
    "--sidebar-active": "rgba(255,255,255,.09)",
    "--sidebar-active-foreground": D.foreground,
    "--glass": `rgba(18,22,32,${glassAlpha})`,
    "--glass-edge": "rgba(255,255,255,.13)",
    "--glass-border": "rgba(255,255,255,.07)",
    "--hairline": "rgba(255,255,255,.07)",
    "--bloom-a": rgba(bloomA, 0.24),
    "--bloom-b": rgba(mapGamut([0.55, 0.1, sec[2]]), 0.18),
    "--glow-color": rgba(dprim, 0.55),
    "--sidebar-ring": hex.link,
    ...scaleTokens("primary", primaryScale),
    ...scaleTokens("secondary", secondaryScale),
    ...scaleTokens("neutral", neutralScale),
  };
}

/** Checks of the shared status colours (brand-independent). */
export function statusChecks(): readonly ContrastCheck[] {
  const checks: ContrastCheck[] = [];
  const check = checker("status", checks);
  check("white on success", WHITE, STATUS_COLORS.success, 4.5);
  check("white on danger", WHITE, STATUS_COLORS.danger, 4.5);
  check("white on warning", WHITE, STATUS_COLORS.warning, 4.5);
  check("white on replay", WHITE, STATUS_COLORS.replay, 4.5);
  check("danger text on dark card", STATUS_COLORS.dangerTextDark, DARK_SURFACES.surface, 4.5);
  return checks;
}

/**
 * Generates a brand's light and dark tokens. Returns the theme only when every pair passes;
 * otherwise the failing pairs (never a theme with a failing pair). Seeds must be `#RRGGBB`.
 */
export function generateBrandTheme(seeds: BrandSeeds): BrandThemeResult {
  const checks: ContrastCheck[] = [];
  const light = lightTokens(seeds, checks);
  const dark = darkTokens(seeds, checks);
  const failures = checks.filter((c) => !c.ok);
  if (failures.length > 0) return { ok: false, failures, checks };
  return { ok: true, theme: { light, dark, checks } };
}

/** "light · chip text / chip 4.31:1 (needs 4.5:1)" */
export function describeCheck(check: ContrastCheck): string {
  return `${check.scope} · ${check.label} ${check.ratio.toFixed(2)}:1 (needs ${check.min}:1)`;
}
