import { createHash } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { tanStackRouterCodeSplitter } from "@tanstack/router-plugin/vite";
import react from "@vitejs/plugin-react";
import { build, type Plugin } from "vite";
import { themeModules } from "./theme.ts";
import type { ThemeData } from "./theme-data.ts";

/**
 * Build-time prerender and route shells (ADR-0017 "Revision 1.7", D1 and D2).
 *
 * Once the client bundle is written, the app's own source is bundled for Node (the same router
 * code splitting and brand modules, React and the router kept external) and `/` is rendered with
 * `react-dom/static` into `#root` of `index.html`. The untouched SPA document, marked `noindex`,
 * is then written once per static route (`/app` → `app.html`, `/app/pipeline` →
 * `app/pipeline.html`) and as `404.html`, which `not_found_handling: "404-page"` serves for every
 * unknown path. Nothing here runs in dev, where Vite serves the SPA document itself.
 *
 * SEO (ADR-0017 "Revision 1.7" §5): `index.html` alone gets its title, description, canonical URL
 * and Open Graph / Twitter tags from the agency config; `og.png` (captured from `/__preview/og`
 * into `agency/assets/og.png`), `robots.txt` and `sitemap.xml` are written next to it.
 */

const ROOT_TAG = '<div id="root"></div>';
const NOINDEX = '<meta name="robots" content="noindex" />';

interface PrerenderModule {
  prerenderLanding(): Promise<{ html: string; shellPaths: string[] }>;
}

export interface PrerenderOutput {
  /** `index.html`: the prerendered landing page. */
  index: string;
  /** The SPA document every other path loads (also `404.html`). */
  shell: string;
  /** Output file (relative to the client folder) → document. */
  files: Record<string, string>;
}

export interface Seo {
  title: string;
  description: string;
  /** `https:` origin, no trailing slash. */
  siteUrl: string;
  siteName: string;
  /** Set when `og.png` ships. */
  image?: { width: number; height: number; alt: string };
}

const escapeHtml = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** The landing page's `<head>` tags (no script: one inline script, the CSP hash). */
export function seoTags(seo: Seo): string {
  const url = `${seo.siteUrl}/`;
  const tags: [string, Record<string, string>][] = [
    ["meta", { name: "description", content: seo.description }],
    ["link", { rel: "canonical", href: url }],
    ["meta", { property: "og:type", content: "website" }],
    ["meta", { property: "og:site_name", content: seo.siteName }],
    ["meta", { property: "og:title", content: seo.title }],
    ["meta", { property: "og:description", content: seo.description }],
    ["meta", { property: "og:url", content: url }],
    ["meta", { name: "twitter:card", content: seo.image ? "summary_large_image" : "summary" }],
    ["meta", { name: "twitter:title", content: seo.title }],
    ["meta", { name: "twitter:description", content: seo.description }],
  ];
  if (seo.image) {
    const image = `${seo.siteUrl}/og.png`;
    tags.push(
      ["meta", { property: "og:image", content: image }],
      ["meta", { property: "og:image:type", content: "image/png" }],
      ["meta", { property: "og:image:width", content: String(seo.image.width) }],
      ["meta", { property: "og:image:height", content: String(seo.image.height) }],
      ["meta", { property: "og:image:alt", content: seo.image.alt }],
      ["meta", { name: "twitter:image", content: image }],
      ["meta", { name: "twitter:image:alt", content: seo.image.alt }],
    );
  }
  return tags
    .map(([tag, attrs]) => {
      const list = Object.entries(attrs)
        .map(([k, v]) => `${k}="${escapeHtml(v)}"`)
        .join(" ");
      return `    <${tag} ${list} />`;
    })
    .join("\n");
}

export function robotsTxt(siteUrl: string): string {
  return `User-agent: *\nAllow: /\n\nSitemap: ${siteUrl}/sitemap.xml\n`;
}

export function sitemapXml(siteUrl: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${escapeHtml(siteUrl)}/</loc></url>\n</urlset>\n`;
}

/** Pure: the documents to write, from the built `index.html` and the render result. */
export function prerenderDocuments(
  built: string,
  render: { html: string; shellPaths: string[] },
  seo: Seo,
): PrerenderOutput {
  if (!built.includes(ROOT_TAG)) {
    throw new Error(`orvix:prerender: the built index.html has no empty ${ROOT_TAG}`);
  }
  if (!/<title>[^<]*<\/title>/.test(built)) {
    throw new Error("orvix:prerender: the built index.html has no <title>");
  }
  if (!render.html.trim()) throw new Error("orvix:prerender: `/` rendered no markup");
  const index = built
    .replace(/<title>[^<]*<\/title>/, `<title>${escapeHtml(seo.title)}</title>\n${seoTags(seo)}`)
    .replace(ROOT_TAG, `<div id="root">${render.html}</div>`);
  const shell = built.replace("</head>", `  ${NOINDEX}\n  </head>`);
  const files: Record<string, string> = { "index.html": index, "404.html": shell };
  for (const file of shellFiles(render.shellPaths)) files[file] = shell;
  return { index, shell, files };
}

/** `/app/pipeline` → `app/pipeline.html` (served at `/app/pipeline` by `auto-trailing-slash`). */
export function shellFiles(paths: readonly string[]): string[] {
  return paths.map((routePath) => {
    if (!/^\/[a-z0-9/_-]+$/.test(routePath) || routePath.endsWith("/")) {
      throw new Error(`orvix:prerender: unexpected static route path "${routePath}"`);
    }
    return `${routePath.slice(1)}.html`;
  });
}

export function orvixPrerender({
  data,
  preview,
  defines,
}: {
  data: ThemeData;
  preview: boolean;
  /** The app's build constants, so the prerendered markup matches the client's first render. */
  defines: Record<string, string>;
}): Plugin {
  const appRoot = fileURLToPath(new URL("..", import.meta.url));
  // Inside the app, so the bundle's bare imports (react, the router) resolve from its node_modules.
  const workDir = path.join(appRoot, "node_modules", ".orvix-prerender");
  let landingChunks:
    | {
        entry: string[];
        landing: string[];
        /** The chat's lazy chunks (ADR-0018 U6): loaded on intent, never on first load. */
        chat: string[];
        /** What the hero's chat adds on intent (the landing's own cost). */
        chatHero: string[];
        /** What the drawer's chat adds to the workspace when the assistant first opens. */
        chatDrawer: string[];
        /** Repo-relative modules with code in the landing's first load (U6: no chat, no Zod). */
        landingModules: string[];
        /** What the pipeline page adds to the workspace (ADR-0019 U4). */
        pipeline: string[];
        /** What the client drawer adds on intent, on top of the pipeline page. */
        pipelineDrawer: string[];
        /** Repo-relative modules with code in the pipeline page's chunks (dnd-kit must be here). */
        pipelineModules: string[];
        /** What the catalog page adds to the workspace (ADR-0020 U9). */
        catalog: string[];
        /** What the listing editor adds on intent, on top of the catalog page. */
        catalogEditor: string[];
        /** Repo-relative modules with code in the catalog page's and editor's chunks. */
        catalogModules: string[];
        /** Repo-relative modules with code in the workspace's first load (entry + `/app`). */
        workspaceModules: string[];
        /** The lazy catalog spec module (U1): its file and rendered bytes. */
        catalogSpec: { file: string; bytes: number } | null;
        /** What the knowledge page adds to the workspace (1.10b; ADR-0020 U9, A14). */
        knowledge: string[];
        /** What the document editor adds on intent, on top of the knowledge page. */
        knowledgeEditor: string[];
        /** Repo-relative modules with code in the knowledge page's and editor's chunks. */
        knowledgeModules: string[];
        /** What the Insights page adds to the workspace (1.12; ADR-0022 §23). */
        insights: string[];
        /** Repo-relative modules with code in the Insights page's chunks. */
        insightsModules: string[];
        /** What the calendar page adds to the workspace (1.11a; ADR-0021 §25). */
        calendar: string[];
        /** What the booking sheet adds on intent, on top of the calendar page. */
        calendarSheet: string[];
        /** What each 1.11b editor adds on intent, on top of the calendar page. */
        calendarHours: string[];
        calendarException: string[];
        /** Repo-relative modules with code in the calendar page's own chunks (never a sheet's). */
        calendarPageModules: string[];
        /** The same for the page and its sheets together. */
        calendarModules: string[];
        /** The lazy calendar spec module (§15): its file and rendered bytes. */
        calendarSpec: { file: string; bytes: number } | null;
      }
    | undefined;
  return {
    name: "orvix:prerender",
    apply: "build",
    // A report from an earlier build must never vouch for this one.
    buildStart() {
      if (this.environment.name !== "client") return;
      const stale = path.resolve(
        appRoot,
        this.environment.config.build.outDir,
        "..",
        "prerender.json",
      );
      if (existsSync(stale)) unlinkSync(stale);
    },
    // The landing's JS (ADR-0017 "Revision 1.7", U1): the entry and the `/` route chunk with their
    // static imports, recorded for `check:bundle` outside the deployed folder.
    generateBundle(_options, bundle) {
      if (this.environment.name !== "client") return;
      const chunks = Object.values(bundle).filter((o) => o.type === "chunk");
      const byFile = new Map(chunks.map((c) => [c.fileName, c]));
      const closure = (start: string[]) => {
        const seen = new Set<string>();
        const visit = (file: string) => {
          if (seen.has(file)) return;
          seen.add(file);
          for (const dep of byFile.get(file)?.imports ?? []) visit(dep);
        };
        for (const file of start) visit(file);
        return [...seen].sort();
      };
      const entry = chunks.filter((c) => c.isEntry).map((c) => c.fileName);
      const route = chunks
        .filter((c) => (c.facadeModuleId ?? "").includes("/src/client/routes/index.tsx"))
        .map((c) => c.fileName);
      if (entry.length === 0 || route.length === 0) {
        this.error(`orvix:prerender: entry or \`/\` route chunk not found (${entry} / ${route})`);
      }
      const landing = closure([...entry, ...route]);
      // The chat's entry chunks (the hero's and the drawer's), and what they add on top of the
      // landing's first load (ADR-0018 U6).
      const chatEntries = chunks
        .filter((c) =>
          /\/src\/client\/chat\/(hero-live|workspace-chat)\.tsx$/.test(c.facadeModuleId ?? ""),
        )
        .map((c) => c.fileName);
      if (chatEntries.length === 0)
        this.error("orvix:prerender: the chat's lazy chunks weren't found");
      const repo = path.resolve(appRoot, "..", "..");
      const modulesOf = (files: readonly string[]) =>
        files.flatMap((file) => {
          const chunk = byFile.get(file);
          return Object.entries(chunk?.modules ?? {})
            .filter(([, info]) => info.renderedLength > 0)
            .map(([id]) => path.relative(repo, id.replace(/^\0/, "")).split(path.sep).join("/"));
        });
      const landingModules = modulesOf(landing);
      const facade = (pattern: RegExp) =>
        chunks.filter((c) => pattern.test(c.facadeModuleId ?? "")).map((c) => c.fileName);
      const heroEntry = facade(/\/src\/client\/chat\/hero-live\.tsx$/);
      const workspace = closure([...entry, ...facade(/\/src\/client\/routes\/app\.tsx(\?|$)/)]);
      const drawer = closure(facade(/\/src\/client\/chat\/workspace-chat\.tsx$/));
      // The pipeline page and its client drawer (ADR-0019 U4): lazy, on top of the workspace.
      const pipelineRoute = facade(/\/src\/client\/routes\/app\/pipeline\.tsx\?/);
      const leadDrawer = facade(/\/src\/client\/pipeline\/lead-drawer\.tsx$/);
      if (pipelineRoute.length === 0 || leadDrawer.length === 0) {
        this.error(
          "orvix:prerender: the pipeline page's or the client drawer's chunk wasn't found",
        );
      }
      const pipeline = closure(pipelineRoute).filter((file) => !workspace.includes(file));
      // The catalog page and its listing editor (ADR-0020 U9): lazy, on top of the workspace.
      const catalogRoute = facade(/\/src\/client\/routes\/app\/catalog\.tsx\?/);
      const listingEditor = facade(/\/src\/client\/catalog\/editor\.tsx$/);
      if (catalogRoute.length === 0 || listingEditor.length === 0) {
        this.error(
          "orvix:prerender: the catalog page's or the listing editor's chunk wasn't found",
        );
      }
      const catalog = closure(catalogRoute).filter((file) => !workspace.includes(file));
      const catalogEditor = closure(listingEditor).filter(
        (file) => !workspace.includes(file) && !catalog.includes(file),
      );
      // The knowledge page and its document editor (1.10b; ADR-0020 U9, A14): lazy, on top of the
      // workspace.
      const knowledgeRoute = facade(/\/src\/client\/routes\/app\/knowledge\.tsx\?/);
      const documentEditor = facade(/\/src\/client\/knowledge\/editor\.tsx$/);
      if (knowledgeRoute.length === 0 || documentEditor.length === 0) {
        this.error(
          "orvix:prerender: the knowledge page's or the document editor's chunk wasn't found",
        );
      }
      const knowledge = closure(knowledgeRoute).filter((file) => !workspace.includes(file));
      const knowledgeEditor = closure(documentEditor).filter(
        (file) => !workspace.includes(file) && !knowledge.includes(file),
      );
      // The Insights page (1.12; ADR-0022 §23): lazy, on top of the workspace.
      const insightsRoute = facade(/\/src\/client\/routes\/app\/insights\.tsx\?/);
      if (insightsRoute.length === 0) {
        this.error("orvix:prerender: the Insights page's chunk wasn't found");
      }
      const insights = closure(insightsRoute).filter((file) => !workspace.includes(file));
      // The calendar page and its booking sheet (1.11a; ADR-0021 §25): lazy, on top of the workspace.
      const calendarRoute = facade(/\/src\/client\/routes\/app\/calendar\.tsx\?/);
      const bookingSheet = facade(/\/src\/client\/calendar\/booking-sheet\.tsx$/);
      // 1.11b's editors: an import that isn't lazy would leave them without a chunk of their own.
      const hoursEditor = facade(/\/src\/client\/calendar\/hours-editor\.tsx$/);
      const exceptionSheet = facade(/\/src\/client\/calendar\/exception-sheet\.tsx$/);
      if (hoursEditor.length === 0 || exceptionSheet.length === 0) {
        this.error(
          "orvix:prerender: the hours editor's or the exception sheet's chunk wasn't found",
        );
      }
      if (calendarRoute.length === 0 || bookingSheet.length === 0) {
        this.error(
          "orvix:prerender: the calendar page's or the booking sheet's chunk wasn't found",
        );
      }
      const calendar = closure(calendarRoute).filter((file) => !workspace.includes(file));
      const onCalendar = (sheet: readonly string[]) =>
        closure([...sheet]).filter((file) => !workspace.includes(file) && !calendar.includes(file));
      const calendarSheet = onCalendar(bookingSheet);
      const calendarHours = onCalendar(hoursEditor);
      const calendarException = onCalendar(exceptionSheet);
      let catalogSpec: { file: string; bytes: number } | null = null;
      let calendarSpec: { file: string; bytes: number } | null = null;
      for (const chunk of chunks) {
        const info = chunk.modules["\0virtual:orvix-catalog"];
        if (info && info.renderedLength > 0) {
          catalogSpec = { file: chunk.fileName, bytes: info.renderedLength };
        }
        const cal = chunk.modules["\0virtual:orvix-calendar"];
        if (cal && cal.renderedLength > 0) {
          calendarSpec = { file: chunk.fileName, bytes: cal.renderedLength };
        }
      }
      landingChunks = {
        entry: closure(entry),
        landing,
        chat: closure(chatEntries).filter((file) => !landing.includes(file)),
        chatHero: closure(heroEntry).filter((file) => !landing.includes(file)),
        chatDrawer: drawer.filter((file) => !workspace.includes(file)),
        landingModules: [...new Set(landingModules)].sort(),
        pipeline,
        pipelineDrawer: closure(leadDrawer).filter(
          (file) => !workspace.includes(file) && !pipeline.includes(file),
        ),
        pipelineModules: [...new Set(modulesOf(pipeline))].sort(),
        catalog,
        catalogEditor,
        catalogModules: [...new Set(modulesOf([...catalog, ...catalogEditor]))].sort(),
        workspaceModules: [...new Set(modulesOf(workspace))].sort(),
        catalogSpec,
        knowledge,
        knowledgeEditor,
        knowledgeModules: [...new Set(modulesOf([...knowledge, ...knowledgeEditor]))].sort(),
        insights,
        insightsModules: [...new Set(modulesOf(insights))].sort(),
        calendar,
        calendarSheet,
        calendarHours,
        calendarException,
        calendarPageModules: [...new Set(modulesOf(calendar))].sort(),
        calendarModules: [
          ...new Set(
            modulesOf([...calendar, ...calendarSheet, ...calendarHours, ...calendarException]),
          ),
        ].sort(),
        calendarSpec,
      };
    },
    async closeBundle() {
      if (this.environment.name !== "client") return;
      // `generateBundle` failed (a guard above refused the build): don't mask its message with a
      // missing-file error from here.
      if (landingChunks === undefined) return;
      const clientDir = path.resolve(appRoot, this.environment.config.build.outDir);
      await build({
        configFile: false,
        root: appRoot,
        logLevel: "warn",
        mode: "production",
        define: defines,
        plugins: [
          tanStackRouterCodeSplitter({
            target: "react",
            autoCodeSplitting: true,
            routesDirectory: path.join(appRoot, "src/client/routes"),
            generatedRouteTree: path.join(appRoot, "src/client/routeTree.gen.ts"),
          }),
          react(),
          themeModules(data),
        ],
        // Workspace packages export TypeScript, so they're bundled; npm packages stay external.
        ssr: { noExternal: [/^@orvix-ai-crm\//] },
        build: {
          ssr: path.join(appRoot, "src/client/prerender.tsx"),
          outDir: workDir,
          emptyOutDir: true,
          minify: false,
          sourcemap: true,
          copyPublicDir: false,
          rolldownOptions: { output: { entryFileNames: "prerender.mjs" } },
        },
      });
      const entry = pathToFileURL(path.join(workDir, "prerender.mjs")).href;
      // Stack traces map to the app's source, so a failure names the module that caused it (for
      // example one reading `window` at module scope or while rendering).
      process.setSourceMapsEnabled(true);
      let render: { html: string; shellPaths: string[] };
      try {
        const mod = (await import(`${entry}?t=${Date.now()}`)) as PrerenderModule;
        render = await mod.prerenderLanding();
      } catch (error) {
        const stack = error instanceof AggregateError ? error.errors[0] : error;
        const frame = String((stack as Error)?.stack ?? "")
          .split("\n")
          .find((line) => line.includes("/src/client/"));
        throw new Error(
          `orvix:prerender: rendering / failed: ${(error as Error).message}${frame ? `\n  at ${frame.trim().replace(/^at /, "")}` : ""}`,
        );
      }
      const built = readFileSync(path.join(clientDir, "index.html"), "utf8");
      const { seo } = data.landing.landing;
      const siteName = data.brands.find((b) => b.key === "agency")?.name ?? seo.title;
      // The Open Graph image ships when captured (`/__preview/og`); production builds require it.
      const require = createRequire(import.meta.url);
      let ogSource: string | undefined;
      try {
        ogSource = require.resolve("@orvix-ai-crm/agency/assets/og.png");
      } catch {
        ogSource = undefined;
      }
      if (ogSource === undefined || !existsSync(ogSource)) {
        if (!preview) {
          throw new Error(
            "orvix:prerender: agency/assets/og.png is missing (capture /__preview/og at 1200×630)",
          );
        }
        this.warn("agency/assets/og.png is missing: the preview build ships no og:image");
        ogSource = undefined;
      }
      const out = prerenderDocuments(built, render, {
        ...seo,
        siteName,
        ...(ogSource
          ? { image: { width: 1200, height: 630, alt: data.landing.copy.hero.headline } }
          : {}),
      });
      for (const [file, html] of Object.entries(out.files)) {
        const target = path.join(clientDir, file);
        mkdirSync(path.dirname(target), { recursive: true });
        writeFileSync(target, html);
      }
      if (ogSource) copyFileSync(ogSource, path.join(clientDir, "og.png"));
      writeFileSync(path.join(clientDir, "robots.txt"), robotsTxt(seo.siteUrl));
      writeFileSync(path.join(clientDir, "sitemap.xml"), sitemapXml(seo.siteUrl));
      // Next to dist/client (never uploaded): what `check:bundle` checks the landing against.
      const report = {
        // Ties the report to this build's index.html (`check:bundle` refuses a stale one).
        indexSha256: createHash("sha256").update(out.index).digest("hex"),
        shells: Object.keys(out.files).filter((f) => f !== "index.html"),
        og: ogSource !== undefined,
        chunks: landingChunks,
      };
      writeFileSync(
        path.join(clientDir, "..", "prerender.json"),
        `${JSON.stringify(report, null, 2)}\n`,
      );
    },
  };
}
