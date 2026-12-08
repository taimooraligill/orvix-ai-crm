import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { fromFile } from "@capsizecss/unpack/fs";
import { describe, expect, it } from "vitest";
import {
  FALLBACK_REFERENCE,
  FONT_LICENSES,
  type FontMetrics,
  fallbackOverrides,
  PRELOAD_FONT_STEMS,
} from "./fonts";

const FONTS_CSS = new URL("../styles/fonts.css", import.meta.url);
const css = readFileSync(FONTS_CSS, "utf8");
const LIBERATION = {
  sans: "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
  serif: "/usr/share/fonts/truetype/liberation/LiberationSerif-Regular.ttf",
} as const;

interface FaceRule {
  family: string;
  url?: string;
  descriptors: Record<string, string>;
}

function faces(): FaceRule[] {
  return [...css.matchAll(/@font-face\s*\{([^}]*)\}/g)].map((m) => {
    const body = m[1] ?? "";
    const descriptors: Record<string, string> = {};
    for (const d of body.matchAll(/([\w-]+)\s*:\s*([^;]+);/g)) {
      descriptors[d[1] as string] = (d[2] as string).replace(/\s+/g, " ").trim();
    }
    return {
      family: (descriptors["font-family"] ?? "").replaceAll('"', ""),
      url: /url\("([^"]+)"\)/.exec(body)?.[1],
      descriptors,
    };
  });
}

async function metricsOf(file: string): Promise<FontMetrics> {
  const m = await fromFile(file);
  return {
    unitsPerEm: m.unitsPerEm,
    ascent: m.ascent,
    descent: m.descent,
    lineGap: m.lineGap,
    xWidthAvg: m.subsets.latin.xWidthAvg,
  };
}

const fileOf = (url: string) => fileURLToPath(new URL(url, FONTS_CSS));

describe("self-hosted fonts (ADR-0016, U2)", () => {
  it("serves only Latin and Latin Extended files, which exist, with swap", () => {
    const webFaces = faces().filter((f) => f.url);
    expect(webFaces).toHaveLength(4);
    for (const face of webFaces) {
      expect(face.url).toMatch(/-latin(-ext)?-(wght|opsz)-normal\.woff2$/);
      expect(existsSync(fileOf(face.url as string))).toBe(true);
      expect(face.descriptors["font-display"]).toBe("swap");
    }
    expect(
      webFaces.filter((f) => f.family === "Inter Variable").every((f) => f.url?.includes("-wght-")),
    ).toBe(true);
  });

  it("preloads exactly the two Latin files the CSS uses", () => {
    const latin = faces()
      .map((f) => f.url)
      .filter((u): u is string => u !== undefined && /-latin-(wght|opsz)-normal/.test(u))
      .map((u) => u.split("/").pop()?.replace(".woff2", ""));
    expect([...PRELOAD_FONT_STEMS].sort()).toEqual(latin.sort());
  });

  for (const [family, kind, webFamily] of [
    ["Inter Fallback", "sans", "Inter Variable"],
    ["Source Serif 4 Fallback", "serif", "Source Serif 4 Variable"],
  ] as const) {
    it(`${family}: overrides equal those measured from the installed font file (drift guard)`, async () => {
      const latinFile = faces().find(
        (f) => f.family === webFamily && /-latin-(wght|opsz)/.test(f.url ?? ""),
      )?.url;
      const want = fallbackOverrides(
        await metricsOf(fileOf(latinFile as string)),
        FALLBACK_REFERENCE[kind],
      );
      const face = faces().find((f) => f.family === family);
      // Compared as numbers: the CSS may write 0% where the formula gives 0.00%.
      const num = (v: string | undefined) => Number.parseFloat(v ?? "NaN");
      expect(num(face?.descriptors["size-adjust"])).toBe(num(want.sizeAdjust));
      expect(num(face?.descriptors["ascent-override"])).toBe(num(want.ascentOverride));
      expect(num(face?.descriptors["descent-override"])).toBe(num(want.descentOverride));
      expect(num(face?.descriptors["line-gap-override"])).toBe(num(want.lineGapOverride));
    });

    it.skipIf(!existsSync(LIBERATION[kind]))(
      `${family}: the committed reference metrics equal the local Liberation ${kind} file`,
      async () => {
        expect(await metricsOf(LIBERATION[kind])).toEqual(FALLBACK_REFERENCE[kind]);
      },
    );
  }

  it("agrees with Chrome's published Inter-over-Arial example within 0.5 points", async () => {
    // developer.chrome.com/blog/framework-tools-font-fallback: 107.40% / 90.20% / 22.48% / 0%.
    const inter = faces().find(
      (f) => f.family === "Inter Variable" && /-latin-wght/.test(f.url ?? ""),
    );
    const o = fallbackOverrides(
      await metricsOf(fileOf(inter?.url as string)),
      FALLBACK_REFERENCE.sans,
    );
    const pct = (s: string) => Number.parseFloat(s);
    expect(Math.abs(pct(o.sizeAdjust) - 107.4)).toBeLessThan(0.5);
    expect(Math.abs(pct(o.ascentOverride) - 90.2)).toBeLessThan(0.5);
    expect(Math.abs(pct(o.descentOverride) - 22.48)).toBeLessThan(0.5);
    expect(pct(o.lineGapOverride)).toBe(0);
  });

  it("has the OFL licence of every font package to ship with the build", () => {
    for (const { package: name } of FONT_LICENSES) {
      const licence = new URL(`../../node_modules/${name}/LICENSE`, import.meta.url);
      expect(readFileSync(licence, "utf8")).toContain("SIL Open Font License, Version 1.1");
    }
  });
});
