import fc from "fast-check";
import { describe, expect, it } from "vitest";
import golden from "./__fixtures__/golden-1.1.json";
import {
  type BrandSeeds,
  contrastRatio,
  DARK_SURFACES,
  DATA_COLORS,
  describeCheck,
  generateBrandTheme,
  hexToOklch,
  hexToRgb,
  over,
  PRESETS,
  SCALE_NAMES,
  STATUS_COLORS,
  statusChecks,
  toHex,
} from "./index";

// An independent WCAG 2.2 implementation (not the module under test), used to re-check output.
const linear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
function luminance(hex: string): number {
  const n = Number.parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => linear(v / 255));
  return 0.2126 * (r as number) + 0.7152 * (g as number) + 0.0722 * (b as number);
}
function wcagRatio(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p) as [number, number];
  return (x + 0.05) / (y + 0.05);
}

const HEX = /^#[0-9a-f]{6}$/;
const RGBA = /^rgba\(\d{1,3},\d{1,3},\d{1,3},(?:0?\.\d+|1|0)\)$/;
const hexArb = fc
  .integer({ min: 0, max: 0xffffff })
  .chain((n) =>
    fc
      .boolean()
      .map((upper) =>
        `#${n.toString(16).padStart(6, "0")}`[upper ? "toUpperCase" : "toLowerCase"](),
      ),
  );
const seedsArb: fc.Arbitrary<BrandSeeds> = fc.record(
  { primary: hexArb, primaryDark: hexArb, secondary: hexArb, tint: hexArb },
  { requiredKeys: ["primary", "secondary", "tint"] },
);

type GoldenCheck = { scope: string; label: string; ratio: number; min: number };
const goldenPresets = golden.presets as Record<
  string,
  { name: string; light: Record<string, string>; dark: Record<string, string> }
>;
const goldenChecks = golden.checks as GoldenCheck[];

function themeOf(seeds: BrandSeeds) {
  const result = generateBrandTheme(seeds);
  if (!result.ok) throw new Error(result.failures.map(describeCheck).join("; "));
  return result.theme;
}

describe("colour maths", () => {
  it("converts reference colours to OKLCH (CSS Color 4 / Ottosson values)", () => {
    const [wl, wc] = hexToOklch("#ffffff");
    expect(wl).toBeCloseTo(1, 4);
    expect(wc).toBeLessThan(1e-4);
    expect(hexToOklch("#000000")[0]).toBeCloseTo(0, 6);
    const [rl, rc, rh] = hexToOklch("#ff0000");
    expect(rl).toBeCloseTo(0.628, 3);
    expect(rc).toBeCloseTo(0.2577, 3);
    expect(rh).toBeCloseTo(29.23, 1);
  });

  it("round-trips any in-gamut hex through OKLCH within one step per channel", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 0xffffff }), (n) => {
        const hex = `#${n.toString(16).padStart(6, "0")}`;
        const back = hexToRgb(toHex(hexToOklch(hex)));
        hexToRgb(hex).forEach((v, i) => {
          expect(
            Math.abs(Math.round(v * 255) - Math.round((back[i] as number) * 255)),
          ).toBeLessThanOrEqual(1);
        });
      }),
      { numRuns: 2000 },
    );
  });

  it("gives achromatic seeds a finite hue and near-zero chroma", () => {
    for (const grey of ["#000000", "#777777", "#808080", "#ffffff"]) {
      const [l, c, h] = hexToOklch(grey);
      expect([l, c, h].every(Number.isFinite)).toBe(true);
      expect(c).toBeLessThan(1e-4);
    }
  });

  it("computes WCAG contrast (21:1, 4.48:1 for #777 on white, symmetric, 1:1 for equal colours)", () => {
    expect(contrastRatio("#ffffff", "#000000")).toBeCloseTo(21, 6);
    expect(contrastRatio("#777777", "#ffffff")).toBeCloseTo(4.48, 2);
    expect(contrastRatio("#ffffff", "#777777")).toBe(contrastRatio("#777777", "#ffffff"));
    expect(contrastRatio("#3a2e29", "#3a2e29")).toBe(1);
  });

  it("composites rgba over an opaque colour like a browser (white 86% over black = #dbdbdb)", () => {
    expect(over("#ffffff", 0.86, "#000000")).toBe("#dbdbdb");
    expect(over("#121620", 1, "#ffffff")).toBe("#121620");
  });

  it("rejects anything but #RRGGBB", () => {
    for (const bad of ["#fff", "0f7f79", "#0f7f7g", "", "#0F7F79 ", "rgb(0,0,0)"]) {
      expect(() => hexToRgb(bad)).toThrow(/#RRGGBB/);
    }
  });
});

describe("generateBrandTheme: the step 1.1 golden output (ADR-0012)", () => {
  it("covers the six presets in the fixture", () => {
    expect(PRESETS.map((p) => p.key)).toEqual(Object.keys(goldenPresets));
    expect(PRESETS.map((p) => p.name)).toEqual(Object.values(goldenPresets).map((p) => p.name));
  });

  for (const preset of PRESETS) {
    it(`${preset.name}: every 1.1 semantic token is identical in both modes`, () => {
      const theme = themeOf(preset.seeds);
      const want = goldenPresets[preset.key];
      for (const mode of ["light", "dark"] as const) {
        const tokens = want?.[mode] ?? {};
        expect(Object.keys(tokens)).toHaveLength(28);
        for (const [name, value] of Object.entries(tokens))
          expect(theme[mode][name], name).toBe(value);
      }
    });

    it(`${preset.name}: the 1.1 checks are all present and pass, within 0.15 of the 1.1 ratios`, () => {
      // 1.1 measured unrounded OKLCH values; 1.5 measures the emitted #rrggbb, so hex rounding
      // moves some ratios slightly (measured maximum 0.10).
      const theme = themeOf(preset.seeds);
      for (const mode of ["light", "dark"] as const) {
        const want = goldenChecks.filter((c) => c.scope === `${preset.key}·${mode}`);
        expect(want.length).toBe(mode === "light" ? 17 : 15);
        for (const g of want) {
          const mine = theme.checks.find((c) => c.scope === mode && c.label === g.label);
          expect(mine, `${mode} ${g.label}`).toBeDefined();
          expect(mine?.ok).toBe(true);
          expect(mine?.min).toBe(g.min);
          expect(Math.abs((mine?.ratio ?? 0) - g.ratio)).toBeLessThanOrEqual(0.15);
        }
      }
    });
  }

  it("keeps the shared status checks equal to 1.1", () => {
    const mine = statusChecks();
    const want = goldenChecks.filter((c) => c.scope === "status");
    expect(mine.map((c) => c.label)).toEqual(want.map((c) => c.label));
    mine.forEach((c, i) => {
      expect(c.ok).toBe(true);
      expect(c.ratio).toBeCloseTo(want[i]?.ratio ?? 0, 1);
    });
  });

  it("totals 197 checks for the presets and status colours, as recorded in 1.1", () => {
    const legacy = PRESETS.flatMap((p) =>
      themeOf(p.seeds).checks.filter((c) =>
        goldenChecks.some((g) => g.scope === `${p.key}·${c.scope}` && g.label === c.label),
      ),
    );
    expect(legacy.length + statusChecks().length).toBe(197);
  });
});

describe("generateBrandTheme: 1.5 additions", () => {
  it("fixes the light-sidebar focus ring (U1): measured 2.33:1 (Lagoon) and 1.74:1 (Brass & Pine) before", () => {
    for (const [key, before] of [
      ["lagoon", 2.33],
      ["pine", 1.74],
    ] as const) {
      const preset = PRESETS.find((p) => p.key === key);
      const light = themeOf(preset?.seeds as BrandSeeds).light;
      const sidebar = light["--sidebar"] as string;
      expect(wcagRatio(light["--ring"] as string, sidebar)).toBeCloseTo(before, 2);
      expect(wcagRatio(light["--sidebar-ring"] as string, sidebar)).toBeGreaterThanOrEqual(3);
    }
  });

  it("checks the ring on card, raised, glass and sidebar in both modes", () => {
    const theme = themeOf(PRESETS[0]?.seeds as BrandSeeds);
    const labels = (mode: string) =>
      theme.checks.filter((c) => c.scope === mode).map((c) => c.label);
    expect(labels("light")).toEqual(
      expect.arrayContaining([
        "focus ring / card",
        "focus ring / raised",
        "focus ring / glass (worst backdrop)",
        "sidebar focus ring / sidebar",
      ]),
    );
    expect(labels("dark")).toEqual(
      expect.arrayContaining([
        "focus ring / card",
        "focus ring / raised",
        "focus ring / glass over light bloom",
        "sidebar focus ring / glass sidebar over light bloom",
      ]),
    );
  });

  for (const preset of PRESETS) {
    it(`${preset.name}: 12-step scales are ordered and pass their checks in both modes (D1)`, () => {
      const theme = themeOf(preset.seeds);
      for (const mode of ["light", "dark"] as const) {
        for (const name of SCALE_NAMES) {
          const steps = Array.from(
            { length: 12 },
            (_, i) => theme[mode][`--${name}-${i + 1}`] as string,
          );
          expect(steps.every((s) => HEX.test(s))).toBe(true);
          const l = steps.map((s) => hexToOklch(s)[0]);
          for (let i = 1; i < 8; i++) {
            if (mode === "light")
              expect(l[i], `${mode} ${name} ${i + 1}`).toBeLessThan(l[i - 1] as number);
            else expect(l[i], `${mode} ${name} ${i + 1}`).toBeGreaterThan(l[i - 1] as number);
          }
          if (mode === "light") expect(l[11]).toBeLessThan(l[10] as number);
          else expect(l[11]).toBeGreaterThan(l[10] as number);
          const label = theme[mode][`--${name}-contrast`] as string;
          for (const [fg, bg, min] of [
            [steps[10], steps[0], 4.5],
            [steps[10], steps[1], 4.5],
            [steps[11], steps[0], 4.5],
            [steps[11], steps[1], 4.5],
            [steps[7], steps[0], 3],
            [label, steps[8], 4.5],
            [label, steps[9], 4.5],
          ] as const) {
            expect(wcagRatio(fg as string, bg as string)).toBeGreaterThanOrEqual(min);
          }
        }
      }
    });
  }

  it("emits the same complete token set for every brand and mode, so a nested scope never leaks", () => {
    const keys = (seeds: BrandSeeds, mode: "light" | "dark") => Object.keys(themeOf(seeds)[mode]);
    const reference = keys(PRESETS[0]?.seeds as BrandSeeds, "light");
    expect(reference).toHaveLength(28 + 1 + 3 * 13);
    for (const preset of PRESETS) {
      expect(keys(preset.seeds, "light")).toEqual(reference);
      expect(keys(preset.seeds, "dark")).toEqual(reference);
    }
  });

  it("describes a check with its scope, pair and threshold", () => {
    expect(
      describeCheck({
        scope: "light",
        label: "chip text / chip",
        foreground: "#000000",
        background: "#000000",
        ratio: 4.314,
        min: 4.5,
        ok: false,
      }),
    ).toBe("light · chip text / chip 4.31:1 (needs 4.5:1)");
  });
});

describe("generateBrandTheme: properties (fast-check)", () => {
  it("never emits a failing pair: a theme passes every check, recomputed independently from its output; otherwise only failures are reported", {
    timeout: 60_000,
  }, () => {
    fc.assert(
      fc.property(seedsArb, (seeds) => {
        const result = generateBrandTheme(seeds);
        if (!result.ok) {
          expect(result.failures.length).toBeGreaterThan(0);
          for (const f of result.failures) expect(f.ratio).toBeLessThan(f.min);
          return;
        }
        for (const check of result.theme.checks) {
          expect(check.ok).toBe(true);
          expect(wcagRatio(check.foreground, check.background)).toBeGreaterThanOrEqual(check.min);
        }
        for (const mode of ["light", "dark"] as const) {
          const t = result.theme[mode];
          for (const value of Object.values(t))
            expect(HEX.test(value) || RGBA.test(value)).toBe(true);
          // The core pairs, read back from the emitted tokens.
          const pair = (fg: string, bg: string) => wcagRatio(t[fg] as string, t[bg] as string);
          expect(pair("--foreground", "--canvas")).toBeGreaterThanOrEqual(4.5);
          expect(pair("--primary-foreground", "--primary-hi")).toBeGreaterThanOrEqual(4.5);
          expect(pair("--primary-foreground", "--primary-lo")).toBeGreaterThanOrEqual(4.5);
          expect(pair("--link", "--canvas")).toBeGreaterThanOrEqual(4.5);
          expect(pair("--ring", "--surface-2")).toBeGreaterThanOrEqual(3);
        }
        const light = result.theme.light;
        expect(
          wcagRatio(light["--sidebar-ring"] as string, light["--sidebar"] as string),
        ).toBeGreaterThanOrEqual(3);
        expect(
          wcagRatio(light["--sidebar-muted"] as string, light["--sidebar"] as string),
        ).toBeGreaterThanOrEqual(4.5);
      }),
      { numRuns: 300 },
    );
  });

  it("is deterministic and case-insensitive in its seeds", () => {
    fc.assert(
      fc.property(seedsArb, (seeds) => {
        const lower = Object.fromEntries(
          Object.entries(seeds).map(([k, v]) => [k, v.toLowerCase()]),
        ) as unknown as BrandSeeds;
        expect(generateBrandTheme(seeds)).toEqual(generateBrandTheme(lower));
      }),
      { numRuns: 50 },
    );
  });

  it("fits greys and extreme seeds (no NaN, every pair passes)", () => {
    const extremes = [
      "#000000",
      "#ffffff",
      "#808080",
      "#ff0000",
      "#00ff00",
      "#0000ff",
      "#ffff00",
      "#00ffff",
    ];
    for (const primary of extremes) {
      for (const secondary of extremes) {
        const result = generateBrandTheme({ primary, secondary, tint: secondary });
        expect(result.ok, `${primary} ${secondary}`).toBe(true);
      }
    }
  });
});

// Colour vision, simulated: Machado, Oliveira & Fernandes (2009), severity 1.0, on linear RGB.
const VISION = {
  protanopia: [
    [0.152286, 1.052583, -0.204868],
    [0.114503, 0.786281, 0.099216],
    [-0.003882, -0.048116, 1.051998],
  ],
  deuteranopia: [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501, 0.047413],
    [-0.01182, 0.04294, 0.968881],
  ],
} as const;
type Vision = "full" | keyof typeof VISION;

/** Linear RGB → OKLab (Ottosson), as this eye sees it. */
function oklabSeen(hex: string, vision: Vision): number[] {
  const n = Number.parseInt(hex.slice(1), 16);
  const rgb = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => linear(v / 255));
  const mix = (row: readonly number[], v: readonly number[]) =>
    row.reduce((sum, weight, i) => sum + weight * (v[i] ?? 0), 0);
  const seen =
    vision === "full" ? rgb : VISION[vision].map((row) => Math.min(1, Math.max(0, mix(row, rgb))));
  const lms = [
    [0.4122214708, 0.5363325363, 0.0514459929],
    [0.2119034982, 0.6806995451, 0.1073969566],
    [0.0883024619, 0.2817188376, 0.6299787005],
  ].map((row) => Math.cbrt(mix(row, seen)));
  return [
    [0.2104542553, 0.793617785, -0.0040720468],
    [1.9779984951, -2.428592205, 0.4505937099],
    [0.0259040371, 0.7827717662, -0.808675766],
  ].map((row) => mix(row, lms));
}
/** The distance between two colours for this eye: OKLab ΔE × 100. */
function apart(a: string, b: string, vision: Vision): number {
  const [x, y] = [oklabSeen(a, vision), oklabSeen(b, vision)];
  return 100 * Math.hypot(...x.map((v, i) => v - (y[i] ?? 0)));
}

/** What a pair of chart colours breaks in a mode (ADR-0022 §19); empty when it may be used. */
function dataColorProblems(mode: "light" | "dark", pair: { 1: string; 2: string }): string[] {
  const card = mode === "light" ? "#ffffff" : DARK_SURFACES.surface;
  const { dangerTextDark, ...shared } = STATUS_COLORS;
  const status = Object.entries(mode === "dark" ? { ...shared, dangerTextDark } : shared);
  const problems: string[] = [];
  const limit = (what: string, value: number, min: number) => {
    if (value < min) problems.push(`${mode} ${what}: ${value.toFixed(2)} < ${min}`);
  };
  for (const vision of ["full", "protanopia", "deuteranopia"] as const) {
    const min = vision === "full" ? 15 : 8;
    limit(`1 / 2 (${vision})`, apart(pair[1], pair[2], vision), min);
    for (const [name, color] of status) {
      limit(`1 / ${name} (${vision})`, apart(pair[1], color, vision), min);
      limit(`2 / ${name} (${vision})`, apart(pair[2], color, vision), min);
    }
  }
  limit("1 on the card", wcagRatio(pair[1], card), 3);
  limit("2 on the card", wcagRatio(pair[2], card), 3);
  return problems;
}

describe("the two chart colours (design-system §14, ADR-0022 §19)", () => {
  it("stay apart from each other and from every status colour, with and without colour blindness, and stand out from the card", () => {
    expect(dataColorProblems("light", DATA_COLORS.light)).toEqual([]);
    expect(dataColorProblems("dark", DATA_COLORS.dark)).toEqual([]);
  });

  it("the check fails a status colour, a brand's own colours and two shades too close", () => {
    expect(dataColorProblems("light", { 1: STATUS_COLORS.replay, 2: "#7694d3" })).not.toEqual([]);
    expect(dataColorProblems("light", { 1: "#3d64bb", 2: "#4a6fc2" })).not.toEqual([]);
    expect(dataColorProblems("light", { 1: "#3d64bb", 2: "#a9c0ee" }).join()).toMatch(
      /light 2 on the card: 1\.\d\d < 3/,
    );
    const brands = PRESETS.filter(({ seeds }) => {
      const pair = { 1: seeds.primary, 2: seeds.secondary };
      return dataColorProblems("light", pair).length > 0;
    });
    expect(brands.length).toBeGreaterThanOrEqual(4);
  });
});
