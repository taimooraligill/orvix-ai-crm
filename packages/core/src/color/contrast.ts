import { decode, hexToRgb, type Oklch, oklchToRgb, type Rgb, rgbToHex } from "./oklch";

/** A colour as `#rrggbb` or OKLCH. */
export type ColorInput = string | Oklch;

const asRgb = (x: ColorInput): Rgb => (typeof x === "string" ? hexToRgb(x) : oklchToRgb(x));

/** WCAG 2.x relative luminance of gamma-encoded sRGB. */
export function relativeLuminance(rgb: Rgb): number {
  const [r, g, b] = rgb.map(decode) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG 2.x contrast ratio, 1–21 (order of the arguments doesn't matter). */
export function contrastRatio(a: ColorInput, b: ColorInput): number {
  const [x, y] = [relativeLuminance(asRgb(a)), relativeLuminance(asRgb(b))].sort(
    (p, q) => q - p,
  ) as [number, number];
  return (x + 0.05) / (y + 0.05);
}

/**
 * `top` at `alpha` composited over an opaque `under`, in gamma-encoded sRGB (as browsers blend
 * `rgba()` over an opaque colour), rounded to `#rrggbb`.
 */
export function over(top: string, alpha: number, under: ColorInput): string {
  const t = hexToRgb(top);
  const u = asRgb(under);
  const mix = (i: 0 | 1 | 2) => Math.round((alpha * t[i] + (1 - alpha) * u[i]) * 255) / 255;
  return rgbToHex([mix(0), mix(1), mix(2)]);
}

/** `rgba(r,g,b,a)` of an OKLCH colour, with `a` printed as given (`0.38` → `0.38`). */
export function rgba(c: Oklch, alpha: number): string {
  const [r, g, b] = oklchToRgb(c).map((v) => Math.round(v * 255)) as [number, number, number];
  return `rgba(${r},${g},${b},${alpha})`;
}
