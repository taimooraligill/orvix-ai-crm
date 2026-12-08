/**
 * OKLCH ⇄ sRGB conversion and gamut mapping (ADR-0012). A line-for-line port of the step 1.1
 * preview generator's maths (`~/orvix-archive/previews/step-1-1/tools/build-tokens.mjs`): the
 * arithmetic order is kept identical so the six presets reproduce the 1.1 output exactly.
 */

/** OKLCH: lightness 0–1, chroma ≥ 0, hue in degrees. */
export type Oklch = readonly [l: number, c: number, h: number];
/** Gamma-encoded sRGB channels in 0–1. */
export type Rgb = readonly [r: number, g: number, b: number];

const HEX = /^#[0-9a-f]{6}$/i;

const rad = (d: number): number => (d * Math.PI) / 180;
const encode = (x: number): number => (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055);
/** sRGB transfer function, gamma-encoded → linear. */
export const decode = (x: number): number =>
  x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;

/** OKLCH → linear sRGB (may fall outside 0–1 when out of gamut). */
export function oklchToLinear([L, C, H]: Oklch): Rgb {
  const a = C * Math.cos(rad(H));
  const b = C * Math.sin(rad(H));
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

export const inGamut = (c: Oklch): boolean =>
  oklchToLinear(c).every((v) => v >= -1e-4 && v <= 1 + 1e-4);

/** Gamut-maps by reducing chroma in 0.002 steps (keeps lightness and hue), as in 1.1. */
export function mapGamut([L, C, H]: Oklch): Oklch {
  let c = C;
  while (c > 0 && !inGamut([L, c, H])) c -= 0.002;
  return [L, Math.max(0, c), H];
}

/** OKLCH → gamma-encoded sRGB, gamut-mapped and clamped. */
export function oklchToRgb(c: Oklch): Rgb {
  const [r, g, b] = oklchToLinear(mapGamut(c));
  const channel = (v: number) => encode(Math.min(1, Math.max(0, v)));
  return [channel(r), channel(g), channel(b)];
}

const byte = (v: number): string =>
  Math.round(v * 255)
    .toString(16)
    .padStart(2, "0");

export const rgbToHex = ([r, g, b]: Rgb): string => `#${byte(r)}${byte(g)}${byte(b)}`;

/** OKLCH → lowercase `#rrggbb`. */
export const toHex = (c: Oklch): string => rgbToHex(oklchToRgb(c));

export function isHexColor(value: string): boolean {
  return HEX.test(value);
}

/** `#rrggbb` (either case) → gamma-encoded sRGB in 0–1. Throws on anything else. */
export function hexToRgb(hex: string): Rgb {
  if (!HEX.test(hex)) throw new Error(`Not a #RRGGBB colour: ${JSON.stringify(hex)}`);
  const n = hex.slice(1);
  const channel = (i: number) => Number.parseInt(n.slice(i, i + 2), 16) / 255;
  return [channel(0), channel(2), channel(4)];
}

/** `#rrggbb` → OKLCH. Achromatic input gives chroma ≈ 0 and hue 0 (never NaN). */
export function hexToOklch(hex: string): Oklch {
  const [r, g, b] = hexToRgb(hex).map(decode) as [number, number, number];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  let H = (Math.atan2(B, A) * 180) / Math.PI;
  if (H < 0) H += 360;
  return [L, Math.hypot(A, B), H];
}
