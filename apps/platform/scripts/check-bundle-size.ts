/**
 * `pnpm check:bundle` — the Worker bundle-size and startup gate (PLAN 0.11, ADR-0001).
 *
 * Measures the exact upload Wrangler would send, from the Vite build output:
 *   1. `wrangler deploy --dry-run --outfile` (through the redirected config the Cloudflare
 *      Vite plugin writes), parsed with Node's built-in multipart parser.
 *   2. Sizes computed with Wrangler 4.171.0's own algorithm (`bundle-reporter.ts`): every
 *      non-source-map module joined (extra modules first, main module last), raw bytes and
 *      `gzipSync`; cross-checked against Wrangler's printed "Total Upload" line.
 *   3. Startup from `wrangler check startup --worker <upload>` (local workerd + V8 profiler),
 *      read from the `.cpuprofile` JSON ("Active" = sampled time − idle, like Wrangler).
 *   4. Per-package output bytes and duplicate package versions, decoded from the uploaded
 *      source maps (no dependencies).
 *
 * Budgets (ledger, owner decisions): own 3 MiB gzip (R3) and 400 ms startup (0.11); platform
 * 64 MiB uncompressed and 1 s startup. Client (1.5a, ADR-0016 U6/U7): CSS ≤ 32 KiB gzip and initial
 * JS (the entry and its modulepreloads) ≤ 250 KiB gzip; no `/__preview` code in a production build;
 * exactly one inline script, matching the CSP hash in docs/security.md; preloaded (first-load) fonts
 * ≤ 170 KiB (owner, 1.5a gate: Inter weight-only + Source Serif 4 optical size = 166.62 KiB).
 * 1.6 (ADR-0017 U3): no mock code in a production build: no `mockServiceWorker.js`, no MSW code
 * and no seed fixture data; JS chunks are reported by size (route-level code splitting).
 * 1.7 (ADR-0017 "Revision 1.7", U1): the landing's JS (the entry and the `/` route chunk with their
 * static imports, from `dist/prerender.json`) ≤ 250 KiB gzip; `index.html` is prerendered (one
 * `<h1>`); every route shell and `404.html` exists, is `noindex`, loads the same assets and has the
 * one hashed inline script; `og.png` (1200×630, ≤ 200 KiB), `favicon.svg`, `robots.txt` and
 * `sitemap.xml` ship. Seed markers skip the listings a vertical showcases on the landing page.
 * 1.8b (ADR-0018 U6): the chat's lazy chunks exist and stay off the landing's first load (no chat
 * logic or thread module in it; only the light frame, composer and copy), no Zod reaches that
 * first load, the chat chunk's size is reported, and the production `/` has no composer (D4: 1.7's
 * samples until 3.6). 1.9a (ADR-0019 U4): the pipeline page and its client drawer are lazy chunks,
 * dnd-kit is in them, and none of it (bar the route tree's search-param parser) reaches a first load;
 * both chunks' sizes are reported. 1.10a (ADR-0020 U9): the catalog page and its listing editor are
 * lazy chunks holding the lazy catalog spec module, and no catalog code (bar the route tree's
 * search-param parser) reaches the landing's or the workspace's first load; sizes are reported.
 * 1.10b (ADR-0020 U9, A14): the knowledge page and its document editor are lazy chunks, and no
 * knowledge code (bar the route tree's `?doc=` parser), the upload capsule or the text rules shared
 * with the catalog reach either first load; sizes are reported. 1.11a (ADR-0021 §25): the calendar
 * page and its booking sheet are lazy chunks holding the lazy calendar spec module, and no calendar
 * code (bar the route tree's search-param parser) reaches either first load; sizes are reported.
 * 1.11b (B11): the same holds for the hours editor, the exception sheet, the time picker and Base
 * UI's combobox under it, and none of the page's sheets has code in the page's own chunks.
 * 1.12 (ADR-0022 §23): the Insights page is one lazy chunk, at most 20 KiB gzip over the workspace's
 * first load, and none of it (bar the route tree's `?window=` parser) reaches either first load.
 * 1.14a: the two shell modules only the workspace's pages use (`shell/flip.ts`, the glide of cards and
 * rows, and `shell/editor-footer.tsx`, the editors' notices and buttons) stay off both first loads.
 * 1.13 (ADR-0023): the preview pages' ready mark (`data-preview-ready`) is preview code too: live
 * pages of a preview build carry it, production must not.
 * 1.15 adds Lighthouse.
 *
 * Usage (from apps/platform, after `vite build`; `turbo run check:bundle` builds first):
 *   tsx scripts/check-bundle-size.ts [--app <dir>] [--runs <n>] [--gzip-budget-kib <n>]
 *     [--startup-budget-ms <n>] [--top <n>]
 * `CHECK_BUNDLE_RUNS` overrides the default run count (CI). Artifacts go to
 * `<app>/.wrangler/check-bundle/` (report.json, worker.bundle, startup-*.cpuprofile).
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { parseArgs } from "node:util";
import { gzipSync } from "node:zlib";
import { APPEARANCE_SCRIPT_CSP_HASH } from "@orvix-ai-crm/ui/build";

const KIB = 1024;
const MIB = 1024 * KIB;

const LIMITS = {
  platformRawBytes: 64 * MIB, // Workers limits: "Worker size (uncompressed) 64 MiB"
  platformStartupMs: 1000, // Workers limits: global scope within 1 second (error 10021)
  ownGzipBytes: 3 * MIB, // owner decision R3 (2026-12-06)
  ownStartupMs: 400, // owner decision 0.11 (2026-12-08), local profile median
  clientCssGzipBytes: 32 * KIB, // owner decision 1.5 U7 (2026-12-08)
  initialJsGzipBytes: 250 * KIB, // owner decision 1.5 U7 (2026-12-08); PLAN 1.15's landing figure
  firstLoadFontBytes: 170 * KIB, // owner, 1.5a gate (2026-12-09): optical-size serif, 166.62 KiB + ~2%
  landingJsGzipBytes: 250 * KIB, // owner, 1.7 U1 (2026-12-09): PLAN 1.15's landing figure, moved forward
  insightsGzipBytes: 20 * KIB, // owner, 1.12 (2026-12-29): what the Insights page adds
  ogImageBytes: 200 * KIB, // 1.7: the 1200×630 Open Graph image (captured from /__preview/og)
} as const;

type Module = { name: string; type: string; content: Buffer };
type Upload = { mainModule: string; modules: Module[]; sourceMaps: Module[] };
type StartupRun = {
  activeMs: number;
  idleMs: number;
  gcMs: number;
  windowMs: number;
  samples: number;
};
type Check = { name: string; value: string; limit: string; ok: boolean; kind: "own" | "platform" };

const { values: args } = parseArgs({
  options: {
    app: { type: "string" },
    runs: { type: "string" },
    "gzip-budget-kib": { type: "string" },
    "startup-budget-ms": { type: "string" },
    top: { type: "string" },
  },
});

const appDir = path.resolve(args.app ?? process.cwd());
const runs = toPositiveInt(args.runs ?? process.env.CHECK_BUNDLE_RUNS ?? "5", "--runs");
const ownGzipBytes = args["gzip-budget-kib"]
  ? toPositiveInt(args["gzip-budget-kib"], "--gzip-budget-kib") * KIB
  : LIMITS.ownGzipBytes;
const ownStartupMs = args["startup-budget-ms"]
  ? toPositiveInt(args["startup-budget-ms"], "--startup-budget-ms")
  : LIMITS.ownStartupMs;
const topN = toPositiveInt(args.top ?? "10", "--top");
const outDir = path.join(appDir, ".wrangler", "check-bundle");
const wranglerBin = path.join(appDir, "node_modules", ".bin", "wrangler");

function toPositiveInt(raw: string, flag: string): number {
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1) fail(`${flag} must be a positive integer, got "${raw}"`);
  return n;
}

function fail(message: string): never {
  console.error(`check:bundle: ${message}`);
  process.exit(2);
}

function wrangler(argv: string[]): string {
  const res = spawnSync(wranglerBin, argv, {
    cwd: appDir,
    encoding: "utf8",
    env: { ...process.env, WRANGLER_SEND_METRICS: "false", FORCE_COLOR: "0", NO_COLOR: "1" },
    maxBuffer: 64 * MIB,
  });
  const output = `${res.stdout ?? ""}${res.stderr ?? ""}`;
  if (res.error) fail(`could not run wrangler (${res.error.message})`);
  if (res.status !== 0) fail(`wrangler ${argv.join(" ")} exited ${res.status}\n${output}`);
  return stripAnsi(output);
}

function stripAnsi(s: string): string {
  // biome-ignore lint/suspicious/noControlCharactersInRegex: matching ANSI escape sequences
  return s.replace(/\u001b\[[0-9;]*m/g, "");
}

// ── 1. the exact upload ────────────────────────────────────────────────────────

async function buildUpload(): Promise<{ upload: Upload; wranglerLine: string }> {
  const redirect = path.join(appDir, ".wrangler", "deploy", "config.json");
  if (!existsSync(redirect)) {
    fail("no Vite build found (.wrangler/deploy/config.json is missing). Run `vite build` first.");
  }
  // A preview build with --outDir (1.5a gate) repoints the redirect outside the app; never measure
  // (or deploy) that by mistake.
  const { configPath } = JSON.parse(readFileSync(redirect, "utf8")) as { configPath: string };
  const target = path.resolve(path.dirname(redirect), configPath);
  if (target !== path.join(appDir, "dist", "worker", "wrangler.json")) {
    fail(
      `.wrangler/deploy/config.json points at ${target}, not this app's dist/worker. Run \`vite build\`.`,
    );
  }
  const bundlePath = path.join(outDir, "worker.bundle");
  const out = wrangler(["deploy", "--dry-run", "--outfile", bundlePath]);
  // Without the redirect, Wrangler would silently bundle the sources with esbuild instead.
  if (!out.includes("Using redirected Wrangler configuration")) {
    fail(`wrangler didn't use the Vite build output (no redirected configuration)\n${out}`);
  }
  const line = out.match(/Total Upload: ([\d.]+) KiB \/ gzip: ([\d.]+) KiB/);
  if (!line) fail(`couldn't find Wrangler's "Total Upload" line\n${out}`);
  return { upload: await parseUpload(readFileSync(bundlePath)), wranglerLine: line[0] };
}

async function parseUpload(buf: Buffer): Promise<Upload> {
  const firstLine = buf.subarray(0, buf.indexOf("\r\n")).toString("latin1");
  if (!firstLine.startsWith("--")) fail("the upload file isn't multipart/form-data");
  const boundary = firstLine.slice(2);
  const form = await new Response(new Uint8Array(buf), {
    headers: { "content-type": `multipart/form-data; boundary=${boundary}` },
  }).formData();
  const metadata = form.get("metadata");
  if (typeof metadata !== "string") fail("the upload has no metadata part");
  const mainModule: unknown = JSON.parse(metadata).main_module;
  if (typeof mainModule !== "string") fail("the upload metadata has no main_module");
  const modules: Module[] = [];
  const sourceMaps: Module[] = [];
  for (const [name, value] of form) {
    if (typeof value === "string") continue;
    const part = { name, type: value.type, content: Buffer.from(await value.arrayBuffer()) };
    (value.type === "application/source-map" ? sourceMaps : modules).push(part);
  }
  if (!modules.some((m) => m.name === mainModule)) fail(`main module ${mainModule} isn't uploaded`);
  return { mainModule, modules, sourceMaps };
}

/** Wrangler's getSize(): `[...modules, { content: main }]` joined into one blob. */
function uploadSize(upload: Upload): { raw: number; gzip: number } {
  const ordered = [
    ...upload.modules.filter((m) => m.name !== upload.mainModule),
    ...upload.modules.filter((m) => m.name === upload.mainModule),
  ];
  const joined = Buffer.concat(ordered.map((m) => m.content));
  return { raw: joined.length, gzip: gzipSync(joined).length };
}

// ── 2. startup ────────────────────────────────────────────────────────────────

type CpuProfile = {
  nodes: { id: number; callFrame: { functionName: string } }[];
  samples?: number[];
  timeDeltas?: number[];
  startTime: number;
  endTime: number;
};

/** Mirrors Wrangler's summarizeStartupProfile() (times in microseconds). */
function summarize(profile: CpuProfile): StartupRun {
  const names = new Map(profile.nodes.map((n) => [n.id, n.callFrame.functionName]));
  const samples = profile.samples ?? [];
  let sampled = 0;
  let idle = 0;
  let gc = 0;
  for (const [i, delta] of (profile.timeDeltas ?? []).entries()) {
    sampled += delta;
    const fn = names.get(samples[i] ?? 0);
    if (fn === "(idle)") idle += delta;
    else if (fn === "(garbage collector)") gc += delta;
  }
  return {
    activeMs: (sampled - idle) / 1000,
    idleMs: idle / 1000,
    gcMs: gc / 1000,
    windowMs: (profile.endTime - profile.startTime) / 1000,
    samples: samples.length,
  };
}

function measureStartup(): StartupRun[] {
  const bundlePath = path.join(outDir, "worker.bundle");
  const results: StartupRun[] = [];
  for (let i = 1; i <= runs; i++) {
    const profilePath = path.join(outDir, `startup-${i}.cpuprofile`);
    wrangler(["check", "startup", "--worker", bundlePath, "--outfile", profilePath]);
    results.push(summarize(JSON.parse(readFileSync(profilePath, "utf8")) as CpuProfile));
  }
  return results;
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? (s[mid] ?? 0) : ((s[mid - 1] ?? 0) + (s[mid] ?? 0)) / 2;
}

// ── 3. attribution from source maps ───────────────────────────────────────────

const B64 = new Map(
  [..."ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"].map((c, i) => [c, i]),
);

/** Decodes one VLQ-encoded mappings segment into its numeric fields. */
function decodeSegment(segment: string): number[] {
  const fields: number[] = [];
  let value = 0;
  let shift = 0;
  for (const ch of segment) {
    const digit = B64.get(ch);
    if (digit === undefined) throw new Error(`bad base64 VLQ digit "${ch}"`);
    value += (digit & 31) << shift;
    if (digit & 32) {
      shift += 5;
    } else {
      fields.push(value & 1 ? -(value >>> 1) : value >>> 1);
      value = 0;
      shift = 0;
    }
  }
  return fields;
}

/** Output bytes per source file: each mapped segment owns the text up to the next segment. */
function bytesPerSource(
  code: string,
  map: { sources: string[]; mappings: string },
): Map<string, number> {
  const totals = new Map<string, number>();
  const add = (key: string, text: string) =>
    totals.set(key, (totals.get(key) ?? 0) + Buffer.byteLength(text));
  const lines = code.split("\n");
  const mapLines = map.mappings.split(";");
  let source = 0;
  for (const [lineNo, line] of lines.entries()) {
    const segments = (mapLines[lineNo] ?? "").split(",").filter(Boolean);
    let col = 0;
    let prevCol = 0;
    let prevKey = "(unmapped)";
    for (const seg of segments) {
      const f = decodeSegment(seg);
      col += f[0] ?? 0;
      add(prevKey, line.slice(prevCol, col));
      if (f.length >= 4) {
        source += f[1] ?? 0;
        prevKey = map.sources[source] ?? "(unmapped)";
      } else {
        prevKey = "(unmapped)";
      }
      prevCol = col;
    }
    add(prevKey, `${line.slice(prevCol)}\n`);
  }
  return totals;
}

/** `…/node_modules/.pnpm/<name>@<version>_<peers>/node_modules/<name>/…` → name, version. */
function packageOf(source: string): { name: string; version: string } {
  const normalized = source.replaceAll("\\", "/");
  const at = normalized.lastIndexOf("/node_modules/");
  if (at === -1) return { name: "(app)", version: "" };
  const rest = normalized.slice(at + "/node_modules/".length).split("/");
  const name = rest[0]?.startsWith("@") ? `${rest[0]}/${rest[1] ?? ""}` : (rest[0] ?? "?");
  const pnpm = normalized.match(/\/\.pnpm\/((?:@[^/+]+\+)?[^/@]+)@([^/_]+)/);
  const version = pnpm && pnpm[1]?.replace("+", "/") === name ? (pnpm[2] ?? "") : "";
  return { name, version };
}

function attribute(upload: Upload) {
  const perPackage = new Map<string, { bytes: number; versions: Set<string> }>();
  let mappedModules = 0;
  for (const mod of upload.modules) {
    const map = upload.sourceMaps.find((m) => m.name === `${mod.name}.map`);
    if (!map) continue;
    mappedModules++;
    const parsed = JSON.parse(map.content.toString("utf8")) as {
      sources: string[];
      mappings: string;
    };
    for (const [source, bytes] of bytesPerSource(mod.content.toString("utf8"), parsed)) {
      const pkg = source === "(unmapped)" ? { name: "(unmapped)", version: "" } : packageOf(source);
      const entry = perPackage.get(pkg.name) ?? { bytes: 0, versions: new Set<string>() };
      entry.bytes += bytes;
      if (pkg.version) entry.versions.add(pkg.version);
      perPackage.set(pkg.name, entry);
    }
  }
  const ranked = [...perPackage.entries()]
    .map(([name, e]) => ({ name, bytes: e.bytes, versions: [...e.versions].sort() }))
    .sort((a, b) => b.bytes - a.bytes);
  const duplicates = ranked.filter((p) => p.versions.length > 1);
  return { mappedModules, ranked, duplicates };
}

// ── 4. client (1.5a: CSS, initial JS, fonts, preview exclusion, inline script) ───

const clientDir = path.join(appDir, "dist", "client");

function clientAssets(ext: string): { files: number; raw: number; gzip: number } {
  const dir = path.join(clientDir, "assets");
  if (!existsSync(dir)) return { files: 0, raw: 0, gzip: 0 };
  const files = readdirSync(dir).filter((f) => f.endsWith(ext));
  let raw = 0;
  let gzip = 0;
  for (const f of files) {
    const content = readFileSync(path.join(dir, f));
    raw += content.length;
    gzip += gzipSync(content).length;
  }
  return { files: files.length, raw, gzip };
}

function clientShell() {
  const htmlPath = path.join(clientDir, "index.html");
  if (!existsSync(htmlPath)) fail("dist/client/index.html is missing. Run `vite build` first.");
  const html = readFileSync(htmlPath, "utf8");
  const attr = (tag: string, name: string) => new RegExp(`${name}="([^"]+)"`).exec(tag)?.[1];
  const tags = [...html.matchAll(/<(script|link)\b[^>]*>/g)].map((m) => m[0]);
  const initial = tags
    .filter((t) =>
      /^<script\b/.test(t)
        ? /type="module"/.test(t) && attr(t, "src")
        : /rel="modulepreload"/.test(t),
    )
    .map((t) => (attr(t, "src") ?? attr(t, "href")) as string);
  let initialGzip = 0;
  for (const href of initial)
    initialGzip += gzipSync(readFileSync(path.join(clientDir, href))).length;
  const preloads = tags
    .filter((t) => /rel="preload"/.test(t) && /as="font"/.test(t))
    .map((t) => attr(t, "href") as string);
  const preloadBytes = preloads.reduce(
    (n, href) => n + readFileSync(path.join(clientDir, href)).length,
    0,
  );
  const inline = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(
    (m) => m[1] ?? "",
  );
  const hashes = inline.map(
    (code) => `sha256-${createHash("sha256").update(code, "utf8").digest("base64")}`,
  );
  return { initial, initialGzip, preloads, preloadBytes, hashes };
}

/** Only preview builds may hold these: a preview page's root, its address, the ready mark (1.13). */
const PREVIEW_MARKS = ["data-orvix-preview", "/__preview", "data-preview-ready"];

/** Files in the production client build that contain preview-only code. */
function previewLeaks(): string[] {
  const leaks: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(file);
      else if (/\.(js|css|html)$/.test(entry.name)) {
        const text = readFileSync(file, "utf8");
        if (PREVIEW_MARKS.some((mark) => text.includes(mark))) {
          leaks.push(path.relative(clientDir, file));
        }
      }
    }
  };
  if (existsSync(clientDir)) walk(clientDir);
  return leaks;
}

/**
 * The realtime client in the production client build (1.9b, ADR-0011 "Client (1.9b)"): until 2.13
 * adds `/api/realtime`, production must not open (and retry) a socket, so no client file may name
 * the route or construct a `WebSocket`.
 */
function realtimeLeaks(): string[] {
  const leaks: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(file);
      else if (/\.(js|html)$/.test(entry.name)) {
        const text = readFileSync(file, "utf8");
        const found = ["/api/realtime", "WebSocket("].filter((marker) => text.includes(marker));
        if (found.length) leaks.push(`${path.relative(clientDir, file)} (${found.join(", ")})`);
      }
    }
  };
  if (existsSync(clientDir)) walk(clientDir);
  return leaks;
}

/**
 * Mock code in the production client build (1.6, ADR-0017 U3): MSW's service worker file, MSW's
 * runtime (its `[MSW]` log prefix) and seed fixture data (the first listing titles and lead emails
 * of each vertical, read from the seed files the mocks bundle; no production code shows them), and
 * the synthetic people of the `?live=` calendar scenarios (1.11b, ADR-0015).
 */
async function mockLeaks(): Promise<string[]> {
  if (!existsSync(clientDir)) return [];
  const require = createRequire(path.join(appDir, "package.json"));
  const pkg = JSON.parse(readFileSync(path.join(appDir, "package.json"), "utf8")) as {
    dependencies?: Record<string, string>;
  };
  const seedIds: string[] = [];
  for (const name of Object.keys(pkg.dependencies ?? {})) {
    if (!name.startsWith("@orvix-ai-crm/vertical-")) continue;
    const dir = path.dirname(require.resolve(`${name}/package.json`));
    const read = <T>(file: string): T | undefined => {
      const full = path.join(dir, file);
      return existsSync(full) ? (JSON.parse(readFileSync(full, "utf8")) as T) : undefined;
    };
    const catalog = read<{ items?: { key?: string; title?: string }[] }>("seed/catalog.json");
    const leads = read<{ leads?: { email?: string }[] }>("seed/leads.json");
    // Showcased listings ship on purpose (the landing's display projection, D5); the rest mustn't.
    const vertical = (await import(name)) as { default?: { showcase?: { listings?: string[] } } };
    const showcased = new Set(vertical.default?.showcase?.listings ?? []);
    const others = (catalog?.items ?? []).filter((item) => !showcased.has(item.key ?? ""));
    for (const item of others.slice(0, 3)) if (item.title) seedIds.push(item.title);
    for (const lead of leads?.leads?.slice(0, 3) ?? []) if (lead.email) seedIds.push(lead.email);
  }
  if (seedIds.length === 0) fail("mock check: no seed markers found to look for");
  const live = readFileSync(path.join(appDir, "src/client/mocks/calendar-live.ts"), "utf8");
  const people = [...live.matchAll(/\bname: "([^"]+)"/g)].map((match) => match[1] as string);
  if (people.length < 2) fail("mock check: the `?live=` scenarios' people weren't found");
  seedIds.push(...people);
  const leaks: string[] = [];
  if (existsSync(path.join(clientDir, "mockServiceWorker.js"))) leaks.push("mockServiceWorker.js");
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(file);
      else if (/\.(js|html)$/.test(entry.name)) {
        const text = readFileSync(file, "utf8");
        const found = ["[MSW]", ...seedIds].filter((marker) => text.includes(marker));
        if (found.length)
          leaks.push(`${path.relative(clientDir, file)} (${found.length} marker(s))`);
      }
    }
  };
  walk(clientDir);
  return leaks;
}

/** Client JS chunks by gzip size (route-level splitting, ADR-0017 U1). */
function chunkSizes(): { file: string; gzip: number }[] {
  const dir = path.join(clientDir, "assets");
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith(".js"))
    .map((file) => ({ file, gzip: gzipSync(readFileSync(path.join(dir, file))).length }))
    .sort((a, b) => b.gzip - a.gzip);
}

// ── 5. landing (1.7, ADR-0017 "Revision 1.7", U1) ───────────────────────────────

/** `<script src>` and `<link href>` asset references of a document, in order. */
function assetRefs(html: string): string[] {
  return [...html.matchAll(/<(?:script|link)\b[^>]*\b(?:src|href)="(\/[^"]+)"/g)].map(
    (m) => m[1] as string,
  );
}

function inlineHashes(html: string): string[] {
  return [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(
    (m) =>
      `sha256-${createHash("sha256")
        .update(m[1] ?? "", "utf8")
        .digest("base64")}`,
  );
}

function pngSize(file: string): { width: number; height: number } | undefined {
  const head = readFileSync(file).subarray(0, 24);
  if (head.subarray(1, 4).toString("latin1") !== "PNG") return undefined;
  return { width: head.readUInt32BE(16), height: head.readUInt32BE(20) };
}

/**
 * Chat code that must load only on intent (U6): the platform's chat logic (but its copy helper,
 * which the hero's composer label uses) and the widget's display parts (but the light frame and
 * composer the hero renders on first load).
 */
const CHAT_ONLY = [
  /^apps\/platform\/src\/client\/chat\/(?!copy\.ts$)/,
  /^packages\/ui\/src\/chat\/(?!(frame|composer|types)\.tsx?$)/,
];
const ZOD = /(^|\/)node_modules\/(?:\.pnpm\/[^/]+\/node_modules\/)?zod\//;
/**
 * Pipeline code that must load with the pipeline page only (ADR-0019 U4): dnd-kit, the board
 * primitives and table, and the pipeline modules, except the search-param parser the route tree
 * keeps (`validateSearch` isn't split out by the router).
 */
const DND_KIT = /(^|\/)node_modules\/(?:\.pnpm\/[^/]+\/node_modules\/)?@dnd-kit\//;
const PIPELINE_ONLY = [
  DND_KIT,
  /^packages\/ui\/src\/pipeline\//,
  /^packages\/ui\/src\/components\/table\.tsx$/,
  /^apps\/platform\/src\/client\/pipeline\/(?!search\.ts$)/,
];

/**
 * Catalog code that must load with the catalog page only (ADR-0020 U9): the catalog modules (but
 * the search-param parser the route tree keeps), hold-to-confirm, the stepper and the lazy spec
 * module. Checked against the landing's and the workspace's first loads.
 */
const CATALOG_ONLY = [
  /^apps\/platform\/src\/client\/catalog\/(?!search\.ts$)/,
  /^packages\/ui\/src\/components\/(hold-to-confirm|stepper)\.tsx$/,
  /virtual:orvix-catalog$/,
];

/**
 * Knowledge code that must load with the knowledge page only (1.10b; ADR-0020 U9, A14): the
 * knowledge modules (but the `?doc=` parser the route tree keeps), the upload capsule, and the text
 * rules the catalog and the knowledge base share (moved out of `catalog/` in 1.10b, so the catalog
 * check no longer covers them).
 */
const KNOWLEDGE_ONLY = [
  /^apps\/platform\/src\/client\/knowledge\/(?!search\.ts$)/,
  /^apps\/platform\/src\/client\/shell\/text-rules\.ts$/,
  /^packages\/ui\/src\/components\/upload-capsule\.tsx$/,
];
/** Shell modules that only lazy pages use (1.14a): the glide, and the editors' notices and buttons. */
const SHARED_LAZY = [
  /^apps\/platform\/src\/client\/shell\/flip\.ts$/,
  /^apps\/platform\/src\/client\/shell\/editor-footer\.tsx$/,
];

/**
 * Insights code that must load with its page only (1.12; ADR-0022 §23): all of it but the `?window=`
 * parser the route tree keeps. Its size is part of the same check.
 */
const INSIGHTS_ONLY = /^apps\/platform\/src\/client\/insights\/(?!search\.ts$)/;

/**
 * Calendar code that must load with the calendar page only (1.11a; ADR-0021 §25): the calendar
 * modules (but the search-param parser the route tree keeps), the booking sheet, and the lazy
 * calendar spec module. 1.11b's hours editor and exception sheet live in `calendar/` too; their
 * time picker is a `packages/ui` primitive on Base UI's combobox.
 */
const CALENDAR_ONLY = [
  /^apps\/platform\/src\/client\/calendar\/(?!search\.ts$)/,
  /virtual:orvix-calendar$/,
  /^packages\/ui\/src\/(?:components\/time-picker|lib\/time-match)\.tsx?$/,
  /\/@base-ui\/react\/combobox\//,
];
/** What the calendar opens on intent: never in the page's own chunks (1.11b, B11). */
const CALENDAR_ON_INTENT =
  /^(?:apps\/platform\/src\/client\/calendar\/(?:booking-sheet|hours-editor|exception-sheet|time-field)|packages\/ui\/src\/components\/time-picker)\.tsx$/;

function landingReport() {
  const reportPath = path.join(appDir, "dist", "prerender.json");
  if (!existsSync(reportPath)) fail("dist/prerender.json is missing: the prerender didn't run");
  const report = JSON.parse(readFileSync(reportPath, "utf8")) as {
    indexSha256?: string;
    shells: string[];
    chunks?: {
      entry: string[];
      landing: string[];
      chat?: string[];
      chatHero?: string[];
      chatDrawer?: string[];
      landingModules?: string[];
      pipeline?: string[];
      pipelineDrawer?: string[];
      pipelineModules?: string[];
      catalog?: string[];
      catalogEditor?: string[];
      catalogModules?: string[];
      workspaceModules?: string[];
      catalogSpec?: { file: string; bytes: number } | null;
      knowledge?: string[];
      knowledgeEditor?: string[];
      knowledgeModules?: string[];
      insights?: string[];
      insightsModules?: string[];
      calendar?: string[];
      calendarSheet?: string[];
      calendarHours?: string[];
      calendarException?: string[];
      calendarPageModules?: string[];
      calendarModules?: string[];
      calendarSpec?: { file: string; bytes: number } | null;
    };
  };
  if (!report.chunks) fail("dist/prerender.json has no landing chunk list");
  const indexSha = createHash("sha256")
    .update(readFileSync(path.join(clientDir, "index.html")))
    .digest("hex");
  if (report.indexSha256 !== indexSha) {
    fail("dist/prerender.json is stale: it doesn't describe this build's index.html");
  }
  const gzipOf = (files: readonly string[]) =>
    files.reduce((n, file) => n + gzipSync(readFileSync(path.join(clientDir, file))).length, 0);
  const jsGzip = gzipOf(report.chunks.landing);
  // U6 (ADR-0018): the chat stays a lazy chunk, and Zod stays out of the landing's first load.
  if (!report.chunks.chat || !report.chunks.landingModules) {
    fail("dist/prerender.json has no chat chunk or landing module list (1.8b prerender)");
  }
  const chat = report.chunks.chat;
  const modules = report.chunks.landingModules;
  const chatInFirstLoad = [
    ...chat.filter((file) => report.chunks?.landing.includes(file)),
    ...modules.filter((m) => CHAT_ONLY.some((pattern) => pattern.test(m))),
  ];
  const zodInFirstLoad = modules.filter((m) => ZOD.test(m));
  // U4 (ADR-0019): the pipeline (dnd-kit included) stays a lazy chunk, off every first load.
  if (!report.chunks.pipeline || !report.chunks.pipelineDrawer || !report.chunks.pipelineModules) {
    fail("dist/prerender.json has no pipeline chunk lists (1.9a prerender)");
  }
  const pipelineInFirstLoad = modules.filter((m) => PIPELINE_ONLY.some((p) => p.test(m)));
  const dndInPipeline = report.chunks.pipelineModules.some((m) => DND_KIT.test(m));
  // U9 (ADR-0020): the catalog stays a lazy chunk, off the landing's and the workspace's first load.
  const { catalog, catalogEditor, catalogModules, workspaceModules, catalogSpec } = report.chunks;
  if (!catalog || !catalogEditor || !catalogModules || !workspaceModules) {
    fail("dist/prerender.json has no catalog chunk lists (1.10a prerender)");
  }
  const catalogInFirstLoad = [...new Set([...modules, ...workspaceModules])].filter((m) =>
    CATALOG_ONLY.some((p) => p.test(m)),
  );
  const specInCatalog =
    catalogSpec != null && [...catalog, ...catalogEditor].includes(catalogSpec.file);
  // 1.10b (ADR-0020 U9, A14): the knowledge base stays lazy too, the shared text rules included.
  const { knowledge, knowledgeEditor, knowledgeModules } = report.chunks;
  if (!knowledge || !knowledgeEditor || !knowledgeModules) {
    fail("dist/prerender.json has no knowledge chunk lists (1.10b prerender)");
  }
  const knowledgeInFirstLoad = [...new Set([...modules, ...workspaceModules])].filter((m) =>
    KNOWLEDGE_ONLY.some((p) => p.test(m)),
  );
  const rulesLazy = [...catalogModules, ...knowledgeModules].some((m) =>
    /^apps\/platform\/src\/client\/shell\/text-rules\.ts$/.test(m),
  );
  // 1.14a: the shell modules several lazy pages share are lazy too: they lived in a page's folder,
  // where that page's own rule covered them.
  const sharedInFirstLoad = [...new Set([...modules, ...workspaceModules])].filter((m) =>
    SHARED_LAZY.some((p) => p.test(m)),
  );
  const sharedLazy = SHARED_LAZY.every((p) =>
    [...catalogModules, ...knowledgeModules].some((m) => p.test(m)),
  );
  // 1.12 (ADR-0022 §23): so does Insights, and it stays small: its charts are our own.
  const { insights, insightsModules } = report.chunks;
  if (!insights || !insightsModules) {
    fail("dist/prerender.json has no Insights chunk lists (1.12 prerender)");
  }
  const insightsInFirstLoad = [...new Set([...modules, ...workspaceModules])].filter((m) =>
    INSIGHTS_ONLY.test(m),
  );
  const insightsLazy = insightsModules.some((m) => INSIGHTS_ONLY.test(m));
  // 1.11a (ADR-0021 §25): the calendar stays lazy, its spec module included.
  const { calendar, calendarSheet, calendarModules, calendarSpec } = report.chunks;
  // 1.11b (B11): so do its two editors, with the time picker inside them.
  const { calendarHours, calendarException, calendarPageModules } = report.chunks;
  if (
    !calendar ||
    !calendarSheet ||
    !calendarModules ||
    !calendarHours ||
    !calendarException ||
    !calendarPageModules
  ) {
    fail("dist/prerender.json has no calendar chunk lists (1.11b prerender)");
  }
  // By where the code is, not by counting files: an import that isn't lazy still leaves a file that
  // re-exports the editor, beside the page that now holds it.
  const calendarSheetsOnPage = calendarPageModules.filter((m) => CALENDAR_ON_INTENT.test(m));
  const pickerLazy = calendarModules.some((m) => /components\/time-picker\.tsx$/.test(m));
  const calendarInFirstLoad = [...new Set([...modules, ...workspaceModules])].filter((m) =>
    CALENDAR_ONLY.some((p) => p.test(m)),
  );
  const calendarSpecLazy =
    calendarSpec != null && [...calendar, ...calendarSheet].includes(calendarSpec.file);
  const html = readFileSync(path.join(clientDir, "index.html"), "utf8");
  const root = /<div id="root">([\s\S]*)<\/div>\s*<\/body>/.exec(html)?.[1] ?? "";
  const h1 = (root.match(/<h1\b/g) ?? []).length;
  // D4 (ADR-0018): production keeps 1.7's samples without a composer until 3.6 wires the chat API.
  const composers = (root.match(/<textarea\b/g) ?? []).length;
  const inlineStyles = (root.match(/\sstyle="/g) ?? []).length;

  const expectedRefs = assetRefs(html).filter((ref) => !ref.startsWith("/favicon"));
  const shellProblems: string[] = [];
  for (const required of ["404.html", "app.html"]) {
    if (!report.shells.includes(required)) shellProblems.push(`${required} missing`);
  }
  for (const file of report.shells) {
    const full = path.join(clientDir, file);
    if (!existsSync(full)) {
      shellProblems.push(`${file} missing`);
      continue;
    }
    const shellHtml = readFileSync(full, "utf8");
    if (!shellHtml.includes('<meta name="robots" content="noindex" />'))
      shellProblems.push(`${file} not noindex`);
    if (!shellHtml.includes('<div id="root"></div>')) shellProblems.push(`${file} not empty`);
    const refs = assetRefs(shellHtml).filter((ref) => !ref.startsWith("/favicon"));
    if (refs.join(" ") !== expectedRefs.join(" ")) shellProblems.push(`${file} assets differ`);
    const hashes = inlineHashes(shellHtml);
    if (hashes.length !== 1 || hashes[0] !== APPEARANCE_SCRIPT_CSP_HASH)
      shellProblems.push(`${file} inline scripts`);
  }

  const seoProblems: string[] = [];
  const og = path.join(clientDir, "og.png");
  if (!existsSync(og)) seoProblems.push("og.png missing");
  else {
    const size = pngSize(og);
    if (size?.width !== 1200 || size.height !== 630) seoProblems.push("og.png not 1200×630");
    if (readFileSync(og).length > LIMITS.ogImageBytes) seoProblems.push("og.png too large");
  }
  for (const file of ["favicon.svg", "robots.txt", "sitemap.xml"]) {
    if (!existsSync(path.join(clientDir, file))) seoProblems.push(`${file} missing`);
  }
  for (const tag of ['rel="canonical"', 'property="og:image"', 'name="description"']) {
    if (!html.includes(tag)) seoProblems.push(`no ${tag}`);
  }
  return {
    jsFiles: report.chunks.landing,
    jsGzip,
    composers,
    chatFiles: chat,
    chatGzip: chat.length > 0 ? gzipOf(chat) : 0,
    chatHeroFiles: report.chunks.chatHero ?? [],
    chatHeroGzip: gzipOf(report.chunks.chatHero ?? []),
    chatDrawerFiles: report.chunks.chatDrawer ?? [],
    chatDrawerGzip: gzipOf(report.chunks.chatDrawer ?? []),
    chatInFirstLoad,
    zodInFirstLoad,
    pipelineFiles: report.chunks.pipeline,
    pipelineGzip: gzipOf(report.chunks.pipeline),
    pipelineDrawerFiles: report.chunks.pipelineDrawer,
    pipelineDrawerGzip: gzipOf(report.chunks.pipelineDrawer),
    pipelineInFirstLoad,
    dndInPipeline,
    catalogFiles: catalog,
    catalogGzip: gzipOf(catalog),
    catalogEditorFiles: catalogEditor,
    catalogEditorGzip: gzipOf(catalogEditor),
    catalogInFirstLoad,
    catalogSpec: catalogSpec ?? null,
    specInCatalog,
    knowledgeFiles: knowledge,
    knowledgeGzip: gzipOf(knowledge),
    knowledgeEditorFiles: knowledgeEditor,
    knowledgeEditorGzip: gzipOf(knowledgeEditor),
    knowledgeInFirstLoad,
    insightsFiles: insights,
    insightsGzip: gzipOf(insights),
    insightsInFirstLoad,
    insightsLazy,
    calendarFiles: calendar,
    calendarGzip: gzipOf(calendar),
    calendarSheetFiles: calendarSheet,
    calendarSheetGzip: gzipOf(calendarSheet),
    calendarHoursFiles: calendarHours,
    calendarHoursGzip: gzipOf(calendarHours),
    calendarExceptionFiles: calendarException,
    calendarExceptionGzip: gzipOf(calendarException),
    calendarFilesAll: new Set([
      ...calendar,
      ...calendarSheet,
      ...calendarHours,
      ...calendarException,
    ]).size,
    pickerLazy,
    calendarSheetsOnPage,
    calendarInFirstLoad,
    calendarSpec: calendarSpec ?? null,
    calendarSpecLazy,
    rulesLazy,
    sharedInFirstLoad,
    sharedLazy,
    landingModules: modules.length,
    htmlGzip: gzipSync(html).length,
    h1,
    prerendered: root.length > 0,
    inlineStyles,
    shells: report.shells,
    shellProblems,
    seoProblems,
  };
}

// ── main ──────────────────────────────────────────────────────────────────────

const kib = (bytes: number) =>
  bytes >= MIB ? `${(bytes / MIB).toFixed(2)} MiB` : `${(bytes / KIB).toFixed(2)} KiB`;
const ms = (n: number) => `${n.toFixed(1)} ms`;

mkdirSync(outDir, { recursive: true });
const { upload, wranglerLine } = await buildUpload();
const size = uploadSize(upload);
const ours = `Total Upload: ${(size.raw / KIB).toFixed(2)} KiB / gzip: ${(size.gzip / KIB).toFixed(2)} KiB`;
if (ours !== wranglerLine) {
  fail(`size cross-check failed: Wrangler printed "${wranglerLine}", measured "${ours}"`);
}
const startup = measureStartup();
const activeMedian = median(startup.map((r) => r.activeMs));
const activeMax = Math.max(...startup.map((r) => r.activeMs));
const lowSamples = startup.filter((r) => r.samples < 5).length;
const attribution = attribute(upload);
const clientJs = clientAssets(".js");
const clientCss = clientAssets(".css");
const fonts = clientAssets(".woff2");
const shell = clientShell();
const leaks = previewLeaks();
const mocks = await mockLeaks();
const realtime = realtimeLeaks();
const landing = landingReport();
const chunks = chunkSizes();

const checks: Check[] = [
  {
    name: "uncompressed size",
    value: kib(size.raw),
    limit: kib(LIMITS.platformRawBytes),
    ok: size.raw <= LIMITS.platformRawBytes,
    kind: "platform",
  },
  {
    name: "gzip size",
    value: kib(size.gzip),
    limit: kib(ownGzipBytes),
    ok: size.gzip <= ownGzipBytes,
    kind: "own",
  },
  {
    name: `startup median (${runs} runs, local)`,
    value: ms(activeMedian),
    limit: ms(ownStartupMs),
    ok: activeMedian <= ownStartupMs,
    kind: "own",
  },
  {
    name: `startup max (${runs} runs, local)`,
    value: ms(activeMax),
    limit: ms(LIMITS.platformStartupMs),
    ok: activeMax <= LIMITS.platformStartupMs,
    kind: "platform",
  },
  {
    name: "client CSS gzip",
    value: kib(clientCss.gzip),
    limit: kib(LIMITS.clientCssGzipBytes),
    ok: clientCss.gzip <= LIMITS.clientCssGzipBytes,
    kind: "own",
  },
  {
    name: "client initial JS gzip",
    value: kib(shell.initialGzip),
    limit: kib(LIMITS.initialJsGzipBytes),
    ok: shell.initialGzip <= LIMITS.initialJsGzipBytes,
    kind: "own",
  },
  {
    name: "first-load fonts (preloaded)",
    value: `${shell.preloads.length} · ${kib(shell.preloadBytes)}`,
    limit: kib(LIMITS.firstLoadFontBytes),
    ok: shell.preloadBytes <= LIMITS.firstLoadFontBytes,
    kind: "own",
  },
  {
    name: "preview code in the build",
    value: leaks.length ? leaks.join(", ") : "none",
    limit: "none",
    ok: leaks.length === 0,
    kind: "own",
  },
  {
    name: "mock code in the build",
    value: mocks.length ? mocks.join(", ") : "none",
    limit: "none",
    ok: mocks.length === 0,
    kind: "own",
  },
  {
    name: "no realtime socket in production (until 2.13)",
    value: realtime.length ? realtime.join(", ") : "none",
    limit: "none",
    ok: realtime.length === 0,
    kind: "own",
  },
  {
    name: "landing JS gzip (entry + /)",
    value: kib(landing.jsGzip),
    limit: kib(LIMITS.landingJsGzipBytes),
    ok: landing.jsGzip <= LIMITS.landingJsGzipBytes,
    kind: "own",
  },
  {
    name: "chat off the landing's first load",
    value:
      landing.chatFiles.length === 0
        ? "no chat chunk"
        : landing.chatInFirstLoad.length
          ? landing.chatInFirstLoad.slice(0, 3).join(", ")
          : `${landing.chatFiles.length} lazy file(s)`,
    limit: "lazy only",
    ok: landing.chatFiles.length > 0 && landing.chatInFirstLoad.length === 0,
    kind: "own",
  },
  {
    name: "no Zod on the landing's first load",
    value: landing.zodInFirstLoad.length
      ? `${landing.zodInFirstLoad.length} module(s)`
      : `0 of ${landing.landingModules}`,
    limit: "0",
    ok: landing.zodInFirstLoad.length === 0,
    kind: "own",
  },
  {
    name: "pipeline off the first load (U4)",
    value: landing.pipelineInFirstLoad.length
      ? landing.pipelineInFirstLoad.slice(0, 3).join(", ")
      : !landing.dndInPipeline
        ? "dnd-kit not in the pipeline chunk"
        : `${landing.pipelineFiles.length + landing.pipelineDrawerFiles.length} lazy file(s)`,
    limit: "lazy only",
    ok:
      landing.pipelineInFirstLoad.length === 0 &&
      landing.dndInPipeline &&
      landing.pipelineFiles.length > 0 &&
      landing.pipelineDrawerFiles.length > 0,
    kind: "own",
  },
  {
    name: "catalog off the first load (U9)",
    value: landing.catalogInFirstLoad.length
      ? landing.catalogInFirstLoad.slice(0, 3).join(", ")
      : !landing.specInCatalog
        ? "catalog spec not in the catalog chunks"
        : `${landing.catalogFiles.length + landing.catalogEditorFiles.length} lazy file(s)`,
    limit: "lazy only",
    ok:
      landing.catalogInFirstLoad.length === 0 &&
      landing.specInCatalog &&
      landing.catalogFiles.length > 0 &&
      landing.catalogEditorFiles.length > 0,
    kind: "own",
  },
  {
    name: "knowledge off the first load (U9)",
    value: landing.knowledgeInFirstLoad.length
      ? landing.knowledgeInFirstLoad.slice(0, 3).join(", ")
      : !landing.rulesLazy
        ? "shared text rules not in the lazy chunks"
        : `${landing.knowledgeFiles.length + landing.knowledgeEditorFiles.length} lazy file(s)`,
    limit: "lazy only",
    ok:
      landing.knowledgeInFirstLoad.length === 0 &&
      landing.rulesLazy &&
      landing.knowledgeFiles.length > 0 &&
      landing.knowledgeEditorFiles.length > 0,
    kind: "own",
  },
  {
    name: "shared page parts off the first load",
    value: landing.sharedInFirstLoad.length
      ? landing.sharedInFirstLoad.join(", ")
      : landing.sharedLazy
        ? `${SHARED_LAZY.length} lazy module(s)`
        : "not in the lazy chunks",
    limit: "lazy only",
    ok: landing.sharedInFirstLoad.length === 0 && landing.sharedLazy,
    kind: "own",
  },
  {
    name: "insights off the first load, gzip",
    value: landing.insightsInFirstLoad.length
      ? landing.insightsInFirstLoad.slice(0, 3).join(", ")
      : !landing.insightsLazy
        ? "its code isn't in its own chunks"
        : kib(landing.insightsGzip),
    limit: `lazy, ${kib(LIMITS.insightsGzipBytes)}`,
    ok:
      landing.insightsInFirstLoad.length === 0 &&
      landing.insightsLazy &&
      landing.insightsGzip <= LIMITS.insightsGzipBytes,
    kind: "own",
  },
  {
    name: "calendar off the first load (ADR-0021)",
    value: landing.calendarInFirstLoad.length
      ? landing.calendarInFirstLoad.slice(0, 3).join(", ")
      : !landing.calendarSpecLazy
        ? "calendar spec not in the calendar chunks"
        : !landing.pickerLazy
          ? "time picker not in the calendar chunks"
          : landing.calendarSheetsOnPage.length
            ? `in the page's own chunks: ${landing.calendarSheetsOnPage.join(", ")}`
            : `${landing.calendarFilesAll} lazy file(s)`,
    limit: "lazy only",
    ok:
      landing.calendarInFirstLoad.length === 0 &&
      landing.calendarSpecLazy &&
      landing.calendarFiles.length > 0 &&
      landing.calendarSheetFiles.length > 0 &&
      landing.calendarHoursFiles.length > 0 &&
      landing.calendarExceptionFiles.length > 0 &&
      landing.calendarSheetsOnPage.length === 0 &&
      landing.pickerLazy,
    kind: "own",
  },
  {
    name: "no chat composer on / (D4)",
    value: `${landing.composers}`,
    limit: "0 until 3.6",
    ok: landing.composers === 0,
    kind: "own",
  },
  {
    name: "landing prerendered (<h1>)",
    value: landing.prerendered ? `${landing.h1}` : "empty #root",
    limit: "1",
    ok: landing.prerendered && landing.h1 === 1,
    kind: "own",
  },
  {
    name: "route shells (noindex)",
    value: landing.shellProblems.length
      ? landing.shellProblems.join(", ")
      : `${landing.shells.length} ok`,
    limit: "all ok",
    ok: landing.shellProblems.length === 0,
    kind: "own",
  },
  {
    name: "SEO files and tags",
    value: landing.seoProblems.length ? landing.seoProblems.join(", ") : "ok",
    limit: "ok",
    ok: landing.seoProblems.length === 0,
    kind: "own",
  },
  {
    name: "inline scripts = CSP hash",
    value:
      shell.hashes.length === 1
        ? shell.hashes[0] === APPEARANCE_SCRIPT_CSP_HASH
          ? "1, matches"
          : "1, MISMATCH"
        : `${shell.hashes.length}`,
    limit: "1, matches",
    ok: shell.hashes.length === 1 && shell.hashes[0] === APPEARANCE_SCRIPT_CSP_HASH,
    kind: "own",
  },
];

console.log(`\ncheck:bundle — ${path.relative(process.cwd(), appDir) || "."}`);
console.log(`  ${wranglerLine}  (matches Wrangler)`);
console.log(
  `  modules: ${upload.modules.length} (main ${upload.mainModule}), source maps: ${upload.sourceMaps.length}`,
);
for (const c of checks) {
  console.log(
    `  ${c.ok ? "PASS" : "FAIL"}  ${c.name.padEnd(30)} ${c.value.padStart(14)}  ≤ ${c.limit} (${c.kind})`,
  );
}
console.log(
  `  startup runs (Active ms): ${startup.map((r) => r.activeMs.toFixed(1)).join(", ")}` +
    (lowSamples ? `  [${lowSamples} run(s) with < 5 samples: below profiler resolution]` : ""),
);
console.log("  note: local workerd profile; Cloudflare's `startup_time_ms` is printed on deploy.");
if (attribution.mappedModules > 0) {
  console.log(`  top ${topN} packages by output bytes (from source maps):`);
  for (const p of attribution.ranked.slice(0, topN)) {
    const share = ((p.bytes / size.raw) * 100).toFixed(1);
    console.log(
      `    ${kib(p.bytes).padStart(12)}  ${share.padStart(5)}%  ${p.name}${p.versions.length ? `@${p.versions.join(",")}` : ""}`,
    );
  }
  console.log(
    attribution.duplicates.length
      ? `  WARN duplicate package versions: ${attribution.duplicates.map((p) => `${p.name}@${p.versions.join("+")}`).join(", ")}`
      : "  duplicate package versions: none",
  );
} else {
  console.log("  (no source maps in the upload, so no package attribution)");
}
console.log(
  `  client JS: ${clientJs.files} file(s), ${kib(clientJs.raw)} / gzip ${kib(clientJs.gzip)}; initial ${shell.initial.length} file(s), gzip ${kib(shell.initialGzip)}`,
);
console.log(
  `  client CSS: ${clientCss.files} file(s), ${kib(clientCss.raw)} / gzip ${kib(clientCss.gzip)}`,
);
console.log(
  `  fonts: ${fonts.files} file(s), ${kib(fonts.raw)}; preloaded on first load: ${shell.preloads.length} file(s), ${kib(shell.preloadBytes)}`,
);
console.log(
  `  landing: ${landing.jsFiles.length} JS file(s) gzip ${kib(landing.jsGzip)}; index.html gzip ${kib(landing.htmlGzip)}; inline style attributes in the prerendered markup: ${landing.inlineStyles} (CSP note for 4.3)`,
);
console.log(
  `  chat (on intent, U6): the hero adds ${landing.chatHeroFiles.length} file(s), gzip ${kib(landing.chatHeroGzip)} to the landing; the drawer adds ${landing.chatDrawerFiles.length} file(s), gzip ${kib(landing.chatDrawerGzip)} to the workspace`,
);
console.log(
  `  pipeline (lazy, U4): the page adds ${landing.pipelineFiles.length} file(s), gzip ${kib(landing.pipelineGzip)} to the workspace; the client drawer adds ${landing.pipelineDrawerFiles.length} file(s), gzip ${kib(landing.pipelineDrawerGzip)} on intent`,
);
console.log(
  `  catalog (lazy, U9): the page adds ${landing.catalogFiles.length} file(s), gzip ${kib(landing.catalogGzip)} to the workspace; the listing editor adds ${landing.catalogEditorFiles.length} file(s), gzip ${kib(landing.catalogEditorGzip)} on intent; the catalog spec module (U1) ${landing.catalogSpec ? `${landing.catalogSpec.bytes} B raw in ${landing.catalogSpec.file}` : "not found"}`,
);
console.log(
  `  knowledge (lazy, U9): the page adds ${landing.knowledgeFiles.length} file(s), gzip ${kib(landing.knowledgeGzip)} to the workspace; the document editor adds ${landing.knowledgeEditorFiles.length} file(s), gzip ${kib(landing.knowledgeEditorGzip)} on intent`,
);
console.log(
  `  insights (lazy, ADR-0022): the page adds ${landing.insightsFiles.length} file(s), gzip ${kib(landing.insightsGzip)} to the workspace`,
);
console.log(
  `  calendar (lazy, ADR-0021): the page adds ${landing.calendarFiles.length} file(s), gzip ${kib(landing.calendarGzip)} to the workspace; the booking sheet adds ${landing.calendarSheetFiles.length} file(s), gzip ${kib(landing.calendarSheetGzip)}, the hours editor ${landing.calendarHoursFiles.length} file(s), gzip ${kib(landing.calendarHoursGzip)}, and the exception sheet ${landing.calendarExceptionFiles.length} file(s), gzip ${kib(landing.calendarExceptionGzip)}, each on intent; the calendar spec module ${landing.calendarSpec ? `${landing.calendarSpec.bytes} B raw in ${landing.calendarSpec.file}` : "not found"}`,
);
console.log(`  largest JS chunks (gzip; the first load is the entry and its preloads):`);
for (const c of chunks.slice(0, topN)) {
  const initial = shell.initial.some((href) => href.endsWith(`/${c.file}`)) ? "  (initial)" : "";
  console.log(`    ${kib(c.gzip).padStart(12)}  ${c.file}${initial}`);
}

const report = {
  checkedAt: new Date().toISOString(),
  app: appDir,
  upload: {
    rawBytes: size.raw,
    gzipBytes: size.gzip,
    wranglerLine,
    mainModule: upload.mainModule,
    modules: upload.modules.map((m) => ({ name: m.name, type: m.type, bytes: m.content.length })),
    sourceMapBytes: upload.sourceMaps.reduce((n, m) => n + m.content.length, 0),
  },
  startup: { runs: startup, activeMedianMs: activeMedian, activeMaxMs: activeMax },
  packages: attribution.ranked,
  duplicates: attribution.duplicates,
  clientJs,
  clientCss,
  initialJs: { files: shell.initial, gzipBytes: shell.initialGzip },
  fonts: { ...fonts, preloaded: shell.preloads, preloadedBytes: shell.preloadBytes },
  previewLeaks: leaks,
  mockLeaks: mocks,
  chunks,
  inlineScriptHashes: shell.hashes,
  landing,
  checks,
};
writeFileSync(path.join(outDir, "report.json"), `${JSON.stringify(report, null, 2)}\n`);
console.log(`  report: ${path.relative(process.cwd(), path.join(outDir, "report.json"))}\n`);

if (checks.some((c) => !c.ok)) {
  console.error("check:bundle: FAILED");
  process.exit(1);
}
