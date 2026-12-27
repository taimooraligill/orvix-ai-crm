import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Plugin } from "vite";
import type { ThemeData } from "./theme-data.ts";

/**
 * `virtual:orvix-theme.css`, `virtual:orvix-font-report`, `virtual:orvix-brands` (ADR-0017 U5),
 * `virtual:orvix-landing` (ADR-0017 "Revision 1.7"), `virtual:orvix-catalog` (ADR-0020 U1; lazy, the
 * catalog page only), `virtual:orvix-calendar` (ADR-0021 §15; lazy, the calendar page only) and
 * the HTML shell's appearance
 * (ADR-0012 revision 1.5, ADR-0016). The data comes from `theme-data.ts`, run through tsx: Vite 8's
 * config loader leaves workspace packages external, and Node 22 can't load their TypeScript. The
 * build fails if a brand can't be fitted (theme-data throws, naming every failing pair).
 */

const THEME_ID = "virtual:orvix-theme.css";
const FONT_REPORT_ID = "virtual:orvix-font-report";
const BRANDS_ID = "virtual:orvix-brands";
const LANDING_ID = "virtual:orvix-landing";
const CATALOG_ID = "virtual:orvix-catalog";
const CALENDAR_ID = "virtual:orvix-calendar";
const resolved = (id: string) => `\0${id}`;

export function loadThemeData(preview: boolean): ThemeData {
  const require = createRequire(import.meta.url);
  const script = fileURLToPath(new URL("./theme-data.ts", import.meta.url));
  const res = spawnSync(
    process.execPath,
    [require.resolve("tsx/cli"), script, ...(preview ? ["--preview"] : [])],
    { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
  );
  if (res.status !== 0) {
    throw new Error(`orvix:theme: ${res.stderr || res.error?.message || `exit ${res.status}`}`);
  }
  return JSON.parse(res.stdout) as ThemeData;
}

/** The virtual modules alone: also used by the build-time prerender (`prerender.ts`). */
export function themeModules(data: ThemeData): Plugin {
  return {
    name: "orvix:theme-modules",
    resolveId(id) {
      if (
        id === THEME_ID ||
        id === FONT_REPORT_ID ||
        id === BRANDS_ID ||
        id === LANDING_ID ||
        id === CATALOG_ID ||
        id === CALENDAR_ID
      ) {
        return resolved(id);
      }
      return undefined;
    },
    load(id) {
      if (id === resolved(THEME_ID)) return data.css;
      if (id === resolved(FONT_REPORT_ID))
        return `export default ${JSON.stringify(data.fontReport)};`;
      if (id === resolved(BRANDS_ID)) return `export default ${JSON.stringify(data.brands)};`;
      if (id === resolved(LANDING_ID)) return `export default ${JSON.stringify(data.landing)};`;
      if (id === resolved(CATALOG_ID)) return `export default ${JSON.stringify(data.catalog)};`;
      if (id === resolved(CALENDAR_ID)) return `export default ${JSON.stringify(data.calendar)};`;
      return undefined;
    },
  };
}

export function orvixTheme({ data }: { data: ThemeData }): Plugin {
  const modules = themeModules(data);
  return {
    name: "orvix:theme",
    resolveId: modules.resolveId,
    load: modules.load,
    transformIndexHtml: {
      order: "post",
      handler(html, ctx) {
        const attributes = Object.entries(data.htmlAttributes)
          .map(([k, v]) => ` ${k}="${v}"`)
          .join("");
        const withAttributes = html.replace('<html lang="en">', `<html lang="en"${attributes}>`);
        // Right after <meta charset> (which must stay first): applies the stored appearance
        // before any stylesheet paints. It is the only inline script (CSP hash, docs/security.md).
        const charset = '<meta charset="UTF-8" />';
        const withScript = withAttributes.replace(
          charset,
          `${charset}\n    <script>${data.headScript}</script>`,
        );
        if (withAttributes === html || withScript === withAttributes) {
          throw new Error(
            'orvix:theme: index.html must open with <html lang="en"> and <meta charset="UTF-8" />',
          );
        }
        const preloads = Object.values(ctx.bundle ?? {})
          .filter((output) => output.type === "asset")
          .map((asset) => asset.fileName)
          .filter((name) =>
            data.preloadFontStems.some((stem) => path.basename(name).startsWith(`${stem}-`)),
          )
          .map((name) => ({
            tag: "link",
            attrs: {
              rel: "preload",
              as: "font",
              type: "font/woff2",
              crossorigin: "",
              href: `/${name}`,
            },
            injectTo: "head" as const,
          }));
        return {
          html: withScript,
          tags: [
            {
              tag: "meta",
              attrs: { name: "theme-color", content: data.themeColor },
              injectTo: "head",
            },
            {
              tag: "link",
              attrs: { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
              injectTo: "head",
            },
            ...preloads,
          ],
        };
      },
    },
    generateBundle() {
      if (this.environment.name !== "client") return;
      this.emitFile({ type: "asset", fileName: "favicon.svg", source: data.favicon });
      for (const licence of data.licences) {
        this.emitFile({ type: "asset", fileName: licence.fileName, source: licence.source });
      }
    },
  };
}
