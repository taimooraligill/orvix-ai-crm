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
 * 64 MiB uncompressed and 1 s startup. Client JS is reported only; 1.15 enforces the landing budget.
 *
 * Usage (from apps/platform, after `vite build`; `turbo run check:bundle` builds first):
 *   tsx scripts/check-bundle-size.ts [--app <dir>] [--runs <n>] [--gzip-budget-kib <n>]
 *     [--startup-budget-ms <n>] [--top <n>]
 * `CHECK_BUNDLE_RUNS` overrides the default run count (CI). Artifacts go to
 * `<app>/.wrangler/check-bundle/` (report.json, worker.bundle, startup-*.cpuprofile).
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { gzipSync } from "node:zlib";

const KIB = 1024;
const MIB = 1024 * KIB;

const LIMITS = {
  platformRawBytes: 64 * MIB, // Workers limits: "Worker size (uncompressed) 64 MiB"
  platformStartupMs: 1000, // Workers limits: global scope within 1 second (error 10021)
  ownGzipBytes: 3 * MIB, // owner decision R3 (2026-12-06)
  ownStartupMs: 400, // owner decision 0.11 (2026-12-08), local profile median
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
  if (!existsSync(path.join(appDir, ".wrangler", "deploy", "config.json"))) {
    fail("no Vite build found (.wrangler/deploy/config.json is missing). Run `vite build` first.");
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

// ── 4. client JS (report only until 1.15) ─────────────────────────────────────

function clientJs(): { files: number; raw: number; gzip: number } {
  const dir = path.join(appDir, "dist", "client", "assets");
  if (!existsSync(dir)) return { files: 0, raw: 0, gzip: 0 };
  const files = readdirSync(dir).filter((f) => f.endsWith(".js"));
  let raw = 0;
  let gzip = 0;
  for (const f of files) {
    const content = readFileSync(path.join(dir, f));
    raw += content.length;
    gzip += gzipSync(content).length;
  }
  return { files: files.length, raw, gzip };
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
const client = clientJs();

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
  `  client JS (report only; 1.15 enforces the landing budget): ${client.files} file(s), ${kib(client.raw)} / gzip ${kib(client.gzip)}`,
);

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
  clientJs: client,
  checks,
};
writeFileSync(path.join(outDir, "report.json"), `${JSON.stringify(report, null, 2)}\n`);
console.log(`  report: ${path.relative(process.cwd(), path.join(outDir, "report.json"))}\n`);

if (checks.some((c) => !c.ok)) {
  console.error("check:bundle: FAILED");
  process.exit(1);
}
