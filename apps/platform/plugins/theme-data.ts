import { readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import agency from "@orvix-ai-crm/agency";
import {
  AgencyConfigSchema,
  type Brand,
  buildShowcase,
  localeDirection,
  type VerticalConfig,
} from "@orvix-ai-crm/config";
import { formatIssues, VERTICALS_DIR } from "@orvix-ai-crm/config/node";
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
import { type CalendarSpec, calendarSpecOf } from "../src/client/calendar/spec.ts";
import { type CatalogSpec, catalogSpecOf } from "../src/client/catalog/spec.ts";
import { cardSpecOf } from "../src/client/chat/card-spec.ts";
import { factLabel, priceLabel, timeLabel } from "../src/client/landing/format.ts";
import type { LandingData, LandingShowcase } from "../src/client/landing/types.ts";
import { qualificationSpecOf } from "../src/client/pipeline/qualification-spec.ts";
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
  readonly vertical?: VerticalConfig;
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
  /** `virtual:orvix-landing` (ADR-0017 "Revision 1.7"). */
  landing: LandingData;
  /** `virtual:orvix-catalog` (ADR-0020 U1): each vertical's catalog spec, by vertical key (lazy). */
  catalog: Record<string, CatalogSpec>;
  /** `virtual:orvix-calendar` (ADR-0021 §15): each vertical's calendar spec, by vertical key (lazy). */
  calendar: Record<string, CalendarSpec>;
  /** `/favicon.svg`: the agency's tile with its light-mode colours filled in (no CSS variables). */
  favicon: string;
}

/** The brand tile as a standalone SVG: `var(--primary)` and friends become the generated hex. */
export function faviconSvg(tile: string, tokens: Record<string, string>): string {
  const svg = tile
    .replace(/\s*aria-hidden="true"/, "")
    .replace(/var\((--[a-z0-9-]+)\)/g, (match, name: string) => {
      const value = tokens[name];
      if (value === undefined)
        throw new Error(`favicon: the tile uses ${match}, which isn't a token`);
      return value;
    });
  if (svg.includes("var(")) throw new Error("favicon: unresolved CSS variable in the tile");
  return `${svg}\n`;
}

/**
 * The landing page's data: the agency's copy and each featured vertical's showcase, checked
 * against its seed (the build fails naming the problem, like `white-label:validate`).
 */
export function landingData(brands: readonly ThemedBrand[], year: number): LandingData {
  // The build refuses landing copy that breaks the agency schema (limits, voice-free rules, slugs),
  // like the brand contrast gate; `pnpm white-label:validate agency` reports the same problems.
  const parsed = AgencyConfigSchema.safeParse(agency);
  if (!parsed.success) {
    throw new Error(`agency/ is invalid (ADR-0013):\n  ${formatIssues(parsed.error).join("\n  ")}`);
  }
  const showcase = agency.landing.verticals.map((key) => {
    const vertical = brands.find((b) => b.key === key)?.vertical;
    if (vertical === undefined) {
      throw new Error(`landing.verticals: "${key}" is not a themed vertical (theme-data.ts)`);
    }
    if (vertical.site !== "demo") {
      throw new Error(`landing.verticals: "${key}" is a client's site, not a demo (ADR-0023)`);
    }
    const dir = path.join(VERTICALS_DIR, key);
    const json = (file: string) =>
      JSON.parse(readFileSync(path.join(dir, file), "utf8")) as unknown;
    const result = buildShowcase(vertical, {
      catalog: json(vertical.seed.catalogFile),
      leads: json(vertical.seed.leadsFile),
      bookings: json(vertical.seed.bookingsFile),
      docs: [],
    });
    if (!result.ok) throw new Error(`verticals/${key}: ${result.errors.join("; ")}`);
    const { locale, currency } = result.view;
    const view: LandingShowcase = {
      ...result.view,
      name: vertical.brand.name,
      scenarios: result.view.scenarios.map((scenario) => ({
        ...scenario,
        messages: scenario.messages.map(({ booking, ...message }) =>
          booking
            ? { ...message, booking: { ...booking, timeLabel: timeLabel(booking.time, locale) } }
            : message,
        ),
      })),
      listings: result.view.listings.map((listing) => ({
        ...listing,
        priceLabel: priceLabel(listing.price, listing.priceInterval, locale, currency),
        factLabels: listing.facts.map((fact) => factLabel(fact, locale)),
      })),
    };
    return view;
  });
  return { copy: agency.copy, landing: agency.landing, showcase, metrics: [], buildYear: year };
}

/** The shell's view of each brand: names, logo SVGs, direction, vocabulary and chat copy. */
export function brandRegistry(brands: readonly ThemedBrand[]): OrvixBrand[] {
  const require = createRequire(import.meta.url);
  return brands.map(({ key, brand, packageName, locale, vertical }) => {
    // Logo paths are package-relative (`assets/mark.svg`), resolved through the `./assets/*` export.
    const svg = (file: string) =>
      readFileSync(require.resolve(`${packageName}/${file}`), "utf8").trim();
    return {
      key,
      name: brand.name,
      site: vertical ? vertical.site : null,
      // Only a demo's: a business site's booking form opens empty (1.13, ADR-0023).
      sampleContact: vertical?.site === "demo" ? (vertical.sampleContact ?? null) : null,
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
      chat: vertical
        ? {
            disclosure: vertical.agent.disclosure,
            suggestions: vertical.showcase.scenarios.map((s) => s.label),
            cardSpec: cardSpecOf(vertical),
          }
        : null,
      qualification: vertical ? qualificationSpecOf(vertical) : null,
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

/** `virtual:orvix-catalog`: the catalog spec of every vertical (ADR-0020 U1). */
export function catalogSpecs(brands: readonly ThemedBrand[]): Record<string, CatalogSpec> {
  return Object.fromEntries(
    brands.flatMap(({ key, vertical }) => (vertical ? [[key, catalogSpecOf(vertical)]] : [])),
  );
}

/** `virtual:orvix-calendar`: the calendar spec of every vertical (ADR-0021 §15). */
export function calendarSpecs(brands: readonly ThemedBrand[]): Record<string, CalendarSpec> {
  return Object.fromEntries(
    brands.flatMap(({ key, vertical }) => (vertical ? [[key, calendarSpecOf(vertical)]] : [])),
  );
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
    // A fixed year in preview builds, so the footer's picture is the same next year (1.13).
    landing: landingData(THEMED_BRANDS, preview ? 2026 : new Date().getUTCFullYear()),
    catalog: catalogSpecs(THEMED_BRANDS),
    calendar: calendarSpecs(THEMED_BRANDS),
    favicon: faviconSvg(
      brandRegistry(THEMED_BRANDS).find((b) => b.key === "agency")?.logo.tile ?? "",
      agencyTheme.theme.light as Record<string, string>,
    ),
  };
}

const invoked = process.argv[1];
if (invoked !== undefined && path.resolve(invoked) === fileURLToPath(import.meta.url)) {
  process.stdout.write(JSON.stringify(themeData({ preview: process.argv.includes("--preview") })));
}
