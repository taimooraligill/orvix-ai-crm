import { type BrandTheme, DATA_COLORS, generateBrandTheme, PRESETS } from "@orvix-ai-crm/core";
import { describe, expect, it } from "vitest";
import { HEADING_TOKENS, type ThemeScope, themeCss } from "./theme-css";

function theme(index = 0): BrandTheme {
  const seeds = PRESETS[index]?.seeds;
  if (!seeds) throw new Error(`no preset ${index}`);
  const result = generateBrandTheme(seeds);
  if (!result.ok) throw new Error("preset failed");
  return result.theme;
}

const scope = (key: string, index = 0, heading: "sans" | "serif" = "serif"): ThemeScope => ({
  key,
  theme: theme(index),
  roundness: 0.55,
  heading,
});

/** `selector { --a: 1; … }` blocks → selector → declared property names. */
function blocks(css: string): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const m of css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^}]*)\}/g)) {
    const names = [...(m[2] ?? "").matchAll(/(--[\w-]+)\s*:/g)].map((d) => d[1] as string);
    out.set((m[1] ?? "").trim(), names);
  }
  return out;
}

describe("themeCss", () => {
  it("emits status colours once, then a light and a dark block per scope", () => {
    const css = themeCss(PRESETS.map((p, i) => scope(p.key, i)));
    const b = blocks(css);
    expect(b.get(":root")).toContain("--danger-text");
    expect(b.get('[data-mode="dark"]')).toEqual(["--danger-text", "--data-1", "--data-2"]);
    for (const p of PRESETS) {
      expect(b.has(`[data-preset="${p.key}"]`)).toBe(true);
      expect(
        b.has(
          `[data-mode="dark"][data-preset="${p.key}"], [data-mode="dark"] [data-preset="${p.key}"]`,
        ),
      ).toBe(true);
    }
  });

  it("emits the two chart colours once for all brands, swapped in dark mode (design-system §14)", () => {
    const css = themeCss(PRESETS.map((p, i) => scope(p.key, i)));
    const [light, dark, ...more] = [...css.matchAll(/--data-1: (#\w+);\s+--data-2: (#\w+);/g)];
    expect(light?.slice(1)).toEqual([DATA_COLORS.light[1], DATA_COLORS.light[2]]);
    expect(dark?.slice(1)).toEqual([DATA_COLORS.dark[1], DATA_COLORS.dark[2]]);
    expect(more).toEqual([]);
  });

  it("defines the complete colour set in both modes of every scope (a nested scope can't leak)", () => {
    const tokens = Object.keys(theme().light);
    const b = blocks(themeCss(PRESETS.map((p, i) => scope(p.key, i))));
    for (const p of PRESETS) {
      const light = b.get(`[data-preset="${p.key}"]`) ?? [];
      const dark =
        b.get(
          `[data-mode="dark"][data-preset="${p.key}"], [data-mode="dark"] [data-preset="${p.key}"]`,
        ) ?? [];
      expect(light).toEqual(["--round", ...Object.keys(HEADING_TOKENS.serif), ...tokens]);
      expect(dark).toEqual(tokens);
    }
  });

  it("switches the heading tokens for Modern (sans) brands", () => {
    const css = themeCss([scope("real-estate", 3, "sans")]);
    expect(css).toContain("--heading-font: var(--font-sans);");
    expect(css).toContain("--hero-size: clamp(2.6rem, 4.3vw, 3.9rem);");
  });

  it("rejects unsafe keys, duplicate keys, bad roundness and unexpected values", () => {
    expect(() => themeCss([scope('agency"] { color: red } [x="')])).toThrow(/Unsafe scope key/);
    expect(() => themeCss([scope("Agency")])).toThrow(/Unsafe scope key/);
    expect(() => themeCss([scope("agency"), scope("agency", 1)])).toThrow(/Duplicate/);
    expect(() => themeCss([{ ...scope("agency"), roundness: 1.5 }])).toThrow(/roundness/);
    const bad = theme();
    const tampered: BrandTheme = { ...bad, light: { ...bad.light, "--canvas": "red; } * { x: y" } };
    expect(() => themeCss([{ ...scope("agency"), theme: tampered }])).toThrow(/Unexpected value/);
  });
});
