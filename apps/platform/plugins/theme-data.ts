import { readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import agency from "@orvix-ai-crm/agency";
import { type Brand, localeDirection, type VerticalConfig } from "@orvix-ai-crm/config";
import { describeCheck, generateBrandTheme, PRESETS } from "@orvix-ai-crm/core";
import {
  APPEARANCE_DEFAULTS,
  APPEARANCE_SCRIPT,
  appearanceAttributes,
  FONT_LICENSES,
  FONT_PACKAGES,
  PRELOAD_FONT_STEMS,
  type ThemeScope,
  themeCss,
} from "@orvix-ai-crm/ui/build";
import realEstate from "@orvix-ai-crm/vertical-real-estate";
import type { OrvixBrand } from "../src/client/shell/brand-types.ts";

/**
 * Build-time theme data (ADR-0012 revision 1.5, ADR-0016): the generated scope CSS and the HTML
 * shell's appearance. `plugins/theme.ts` runs this file through tsx once per config load (Vite 8's
 * config loader can't import workspace TypeScript), and tests import it directly.
 *
 * A new vertical (`pnpm white-label new`) adds its import to THEMED_BRANDS.
 */

export interface ThemedBrand {
  /** `data-preset` scope key. */
  readonly key: string;
  readonly brand: Brand;
  /** The workspace package holding the brand's files (`brand.logo` paths are relative to it). */
  readonly packageName: string;
  readonly locale: string;
  /** Verticals only. */
  readonly vertical?: Pick<VerticalConfig, "terminology" | "pipeline">;
}

export const THEMED_BRANDS: readonly ThemedBrand[] = [
  {
    key: "agency",
    brand: agency.brand,
    packageName: "@orvix-ai-crm/agency",
    locale: agency.locale,
  },
  {
    key: realEstate.key,
    brand: realEstate.brand,
    packageName: "@orvix-ai-crm/vertical-real-estate",
    locale: realEstate.locale,
    vertical: realEstate,
  },
];

export interface ThemeData {
  css: string;
  /** `<meta name="theme-color">`: the agency canvas in the default (dark) mode. */
  themeColor: string;
  htmlAttributes: Record<string, string>;
  headScript: string;
  preloadFontStems: string[];
  licences: { fileName: string; source: string }[];
  /** Bytes per font file stem (preview builds only). */
  fontReport: Record<string, number>;
  /** `virtual:orvix-brands` (ADR-0017 U5). */
  brands: OrvixBrand[];
}

/** The shell's view of each brand: names, logo SVGs, direction and vocabulary, nothing else. */
export function brandRegistry(brands: readonly ThemedBrand[]): OrvixBrand[] {
  const require = createRequire(import.meta.url);
  return brands.map(({ key, brand, packageName, locale, vertical }) => {
    // Logo paths are package-relative (`assets/mark.svg`), resolved through the `./assets/*` export.
    const svg = (file: string) =>
      readFileSync(require.resolve(`${packageName}/${file}`), "utf8").trim();
    return {
      key,
      name: brand.name,
      locale,
      dir: localeDirection(locale),
      logo: {
        name: brand.name,
        mark: svg(brand.logo.mark),
        ...(brand.logo.tile ? { tile: svg(brand.logo.tile) } : {}),
        wordmark: { ...brand.logo.wordmark },
      },
      terminology: vertical ? vertical.terminology : null,
      stages: vertical ? vertical.pipeline.stages : null,
    };
  });
}

/** The generated stylesheet; throws with every failing pair named. */
export function buildThemeCss(
  brands: readonly ThemedBrand[],
  { presets }: { presets: boolean },
): string {
  const problems: string[] = [];
  const scopes: ThemeScope[] = [];
  const add = (key: string, tokens: Brand["tokens"]) => {
    const result = generateBrandTheme(tokens);
    if (!result.ok) {
      problems.push(...result.failures.map((f) => `${key}: ${describeCheck(f)}`));
      return;
    }
    scopes.push({ key, theme: result.theme, roundness: tokens.roundness, heading: tokens.heading });
  };
  for (const { key, brand } of brands) add(key, brand.tokens);
  if (presets) {
    for (const preset of PRESETS)
      add(preset.key, { ...preset.seeds, roundness: 0.55, heading: "serif" });
  }
  if (problems.length > 0) {
    throw new Error(`Brand tokens fail WCAG 2.2 AA (ADR-0012):\n  ${problems.join("\n  ")}`);
  }
  return themeCss(scopes);
}

function fontPackageDir(name: string): string {
  const require = createRequire(import.meta.url);
  const uiDir = path.dirname(require.resolve("@orvix-ai-crm/ui/package.json"));
  return path.dirname(
    createRequire(path.join(uiDir, "package.json")).resolve(`${name}/package.json`),
  );
}

export function fontReport(): Record<string, number> {
  const report: Record<string, number> = {};
  const files: [string, string[]][] = [
    [
      FONT_PACKAGES.inter,
      ["inter-latin-wght-normal", "inter-latin-ext-wght-normal", "inter-latin-opsz-normal"],
    ],
    [
      FONT_PACKAGES.serif,
      [
        "source-serif-4-latin-opsz-normal",
        "source-serif-4-latin-ext-opsz-normal",
        "source-serif-4-latin-wght-normal",
        "source-serif-4-latin-ext-wght-normal",
      ],
    ],
  ];
  for (const [pkg, stems] of files) {
    const dir = fontPackageDir(pkg);
    for (const stem of stems)
      report[stem] = statSync(path.join(dir, "files", `${stem}.woff2`)).size;
  }
  return report;
}

export function themeData({ preview }: { preview: boolean }): ThemeData {
  // First: throws naming every failing pair of every brand (the build-time WCAG gate).
  const css = buildThemeCss(THEMED_BRANDS, { presets: preview });
  const agencyTheme = generateBrandTheme(agency.brand.tokens);
  if (!agencyTheme.ok) throw new Error("unreachable: buildThemeCss checked the agency brand");
  return {
    css,
    themeColor: agencyTheme.theme.dark["--canvas"] as string,
    htmlAttributes: { "data-preset": "agency", ...appearanceAttributes(APPEARANCE_DEFAULTS, true) },
    headScript: APPEARANCE_SCRIPT,
    preloadFontStems: [...PRELOAD_FONT_STEMS],
    licences: FONT_LICENSES.map((l) => ({
      fileName: l.fileName,
      source: readFileSync(path.join(fontPackageDir(l.package), "LICENSE"), "utf8"),
    })),
    fontReport: preview ? fontReport() : {},
    brands: brandRegistry(THEMED_BRANDS),
  };
}

const invoked = process.argv[1];
if (invoked !== undefined && path.resolve(invoked) === fileURLToPath(import.meta.url)) {
  process.stdout.write(JSON.stringify(themeData({ preview: process.argv.includes("--preview") })));
}
