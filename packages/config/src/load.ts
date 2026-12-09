import { readdir, readFile, realpath, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import type * as z from "zod";
import { brandContrastProblems } from "./brand-theme";
import { checkMedia } from "./media";
import { Slug } from "./primitives";
import { renderSystemPrompt } from "./prompt";
import {
  AgencyConfigSchema,
  type Brand,
  copyEntries,
  landingEntries,
  type VerticalConfig,
  VerticalConfigSchema,
} from "./schema";
import { materializeSeed } from "./seed";
import { CatalogFixtureFile, type SeedSource } from "./seed-files";
import { showcaseProblems } from "./showcase";
import { svgProblems } from "./svg";
import { copyVoiceWarnings, countGraphemes } from "./text";

/**
 * Node-only loading and file checks for `white-label:validate` (ADR-0013).
 * Validation runs in tests and the CLI, never in a request path.
 */

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
export const VERTICALS_DIR = path.join(REPO_ROOT, "verticals");
export const AGENCY_DIR = path.join(REPO_ROOT, "agency");

/** Rendered `system.md` budget: Groq's 8K tokens/minute allowed only 2–3 RAG requests a minute (0.8). */
export const SYSTEM_PROMPT_MAX_CHARS = 6000;
export const SVG_MAX_BYTES = 8192;

export interface ValidationReport {
  target: string;
  errors: string[];
  warnings: string[];
}

export const isVerticalKey = (key: string): boolean => Slug.safeParse(key).success;

/** Vertical folders (by key) under `root`, sorted. */
export async function listVerticals(root: string = VERTICALS_DIR): Promise<string[]> {
  try {
    const entries = await readdir(root, { withFileTypes: true });
    return entries
      .filter((entry) => entry.isDirectory() && isVerticalKey(entry.name))
      .map((entry) => entry.name)
      .sort();
  } catch {
    return [];
  }
}

/**
 * Validate one vertical folder: package name, schema, key = folder name, logo SVGs and the
 * system prompt. Pass `loaded` (the folder's default export) to skip importing `index.ts`.
 */
export async function validateVertical(dir: string, loaded?: unknown): Promise<ValidationReport> {
  const key = path.basename(dir);
  const report: ValidationReport = { target: `verticals/${key}`, errors: [], warnings: [] };
  await checkPackageName(dir, `@orvix-ai-crm/vertical-${key}`, report);
  const source = loaded ?? (await importDefault(dir, report));
  if (source === undefined) return report;

  const parsed = VerticalConfigSchema.safeParse(source);
  if (!parsed.success) {
    report.errors.push(...formatIssues(parsed.error));
    return report;
  }
  const config = parsed.data;
  if (config.key !== key) {
    report.errors.push(`key: must match the folder name "${key}" (got "${config.key}")`);
  }
  await checkBrandFiles(dir, config.brand, report);
  report.errors.push(...brandContrastProblems(config.brand.tokens));
  await checkResourceAvatars(dir, config, report);
  await checkSystemPrompt(dir, config, report);
  await checkSeed(dir, config, report);
  for (const entry of copyEntries(config.copy)) {
    for (const warning of copyVoiceWarnings(entry.text)) {
      report.warnings.push(`${formatPath(["copy", ...entry.path])}: ${warning}`);
    }
  }
  return report;
}

/**
 * Validate the agency folder: package name, schema, logo SVGs, the brand contrast gate, the featured
 * verticals (each must be a folder in `verticalsDir`) and copy voice warnings.
 */
export async function validateAgency(
  dir: string = AGENCY_DIR,
  loaded?: unknown,
  verticalsDir: string = path.join(path.dirname(dir), "verticals"),
): Promise<ValidationReport> {
  const report: ValidationReport = { target: "agency", errors: [], warnings: [] };
  await checkPackageName(dir, "@orvix-ai-crm/agency", report);
  const source = loaded ?? (await importDefault(dir, report));
  if (source === undefined) return report;

  const parsed = AgencyConfigSchema.safeParse(source);
  if (!parsed.success) {
    report.errors.push(...formatIssues(parsed.error));
    return report;
  }
  const agency = parsed.data;
  await checkBrandFiles(dir, agency.brand, report);
  report.errors.push(...brandContrastProblems(agency.brand.tokens));
  const verticals = await listVerticals(verticalsDir);
  agency.landing.verticals.forEach((key, i) => {
    if (!verticals.includes(key)) {
      report.errors.push(`landing.verticals[${i}]: no vertical "${key}" in verticals/`);
    }
  });
  const voice = [
    ...copyEntries(agency.copy).map((e) => ({ path: ["copy", ...e.path], text: e.text })),
    ...landingEntries(agency.landing).map((e) => ({ path: ["landing", ...e.path], text: e.text })),
  ];
  for (const entry of voice) {
    for (const warning of copyVoiceWarnings(entry.text)) {
      report.warnings.push(`${formatPath(entry.path)}: ${warning}`);
    }
  }
  return report;
}

/** `copy.valueProps[1].title`-style paths. */
export function formatPath(segments: readonly PropertyKey[]): string {
  let out = "";
  for (const segment of segments) {
    out +=
      typeof segment === "number" ? `[${segment}]` : `${out === "" ? "" : "."}${String(segment)}`;
  }
  return out === "" ? "(root)" : out;
}

export function formatIssues(error: z.ZodError): string[] {
  return error.issues.map((issue) => `${formatPath(issue.path)}: ${issue.message}`);
}

async function checkPackageName(dir: string, expected: string, report: ValidationReport) {
  try {
    const pkg = JSON.parse(await readFile(path.join(dir, "package.json"), "utf8")) as {
      name?: unknown;
    };
    if (pkg.name !== expected) {
      report.errors.push(
        `package.json: name must be "${expected}" (got ${JSON.stringify(pkg.name)})`,
      );
    }
  } catch (error) {
    report.errors.push(`package.json: missing or unreadable (${messageOf(error)})`);
  }
}

async function importDefault(dir: string, report: ValidationReport): Promise<unknown> {
  try {
    const module = (await import(pathToFileURL(path.join(dir, "index.ts")).href)) as {
      default?: unknown;
    };
    if (module.default === undefined) {
      report.errors.push("index.ts: must `export default` the config");
    }
    return module.default;
  } catch (error) {
    report.errors.push(`index.ts: could not be loaded (${messageOf(error)})`);
    return undefined;
  }
}

/** Read a config-relative file, refusing anything whose real path leaves the folder. */
async function readInside(
  dir: string,
  relative: string,
  label: string,
  report: ValidationReport,
): Promise<{ text: string; bytes: number } | undefined> {
  let root: string;
  let file: string;
  try {
    root = await realpath(dir);
    file = await realpath(path.join(dir, relative));
  } catch {
    report.errors.push(`${label}: "${relative}" not found`);
    return undefined;
  }
  if (!file.startsWith(root + path.sep)) {
    report.errors.push(`${label}: "${relative}" resolves outside the folder`);
    return undefined;
  }
  const info = await stat(file);
  if (!info.isFile()) {
    report.errors.push(`${label}: "${relative}" is not a file`);
    return undefined;
  }
  return { text: await readFile(file, "utf8"), bytes: info.size };
}

async function checkBrandFiles(dir: string, brand: Brand, report: ValidationReport) {
  const assets: [string, string | undefined][] = [
    ["brand.logo.mark", brand.logo.mark],
    ["brand.logo.tile", brand.logo.tile],
  ];
  for (const [label, relative] of assets) {
    if (relative === undefined) continue;
    const file = await readInside(dir, relative, label, report);
    if (file === undefined) continue;
    if (file.bytes > SVG_MAX_BYTES) {
      report.errors.push(
        `${label}: ${relative} is ${file.bytes} bytes; the limit is ${SVG_MAX_BYTES}`,
      );
    }
    for (const problem of svgProblems(file.text))
      report.errors.push(`${label}: ${relative} ${problem}`);
    if (file.text.includes(brand.name)) {
      report.warnings.push(
        `${label}: ${relative} contains the brand name; keep names in config so a rename is one edit`,
      );
    }
  }
}

async function checkSystemPrompt(dir: string, config: VerticalConfig, report: ValidationReport) {
  const label = "agent.systemPromptPath";
  const relative = config.agent.systemPromptPath;
  const file = await readInside(dir, relative, label, report);
  if (file === undefined) return;
  const rendered = renderSystemPrompt(file.text, config);
  for (const name of new Set(rendered.unknown)) {
    report.errors.push(`${label}: ${relative} uses unknown placeholder {{${name}}}`);
  }
  if (rendered.malformed) {
    report.errors.push(`${label}: ${relative} has a stray "{{" or "}}"`);
  }
  const length = countGraphemes(rendered.text);
  if (length > SYSTEM_PROMPT_MAX_CHARS) {
    report.errors.push(
      `${label}: ${relative} renders to ${length} characters; the limit is ${SYSTEM_PROMPT_MAX_CHARS}`,
    );
  }
  if (file.text.includes(config.brand.name)) {
    report.warnings.push(
      `${label}: ${relative} contains the brand name; write {{brand.name}} so copies need no prompt edits`,
    );
  }
}

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/** Avatar photos stay small: they render at 40–96 px (2x for retina). */
export const AVATAR_MAX_BYTES = 64 * 1024;

async function checkResourceAvatars(dir: string, config: VerticalConfig, report: ValidationReport) {
  for (const [r, resource] of config.booking.resources.entries()) {
    if (resource.avatar === undefined) continue;
    const label = `booking.resources[${r}].avatar`;
    const file = await readInside(dir, resource.avatar, label, report);
    if (file !== undefined && file.bytes > AVATAR_MAX_BYTES) {
      report.errors.push(
        `${label}: ${resource.avatar} is ${file.bytes} bytes; the limit is ${AVATAR_MAX_BYTES}`,
      );
    }
  }
}

/**
 * Fixed "now" values the fixtures must survive (ADR-0015, U6): both US DST switches, Sundays,
 * holiday eves and a Saturday evening, plus the real now. Relative dates roll differently at each.
 */
export const FIXTURE_ANCHORS: readonly { label: string; ms: number }[] = [
  { label: "fall-back Sunday 2026-11-01 08:00 EST", ms: Date.parse("2026-11-01T13:00:00Z") },
  { label: "Saturday 2027-03-13 17:00 EST", ms: Date.parse("2027-03-13T22:00:00Z") },
  { label: "spring-forward Sunday 2027-03-14 12:00 EDT", ms: Date.parse("2027-03-14T16:00:00Z") },
  { label: "Christmas Eve 2026-12-24 15:00 EST", ms: Date.parse("2026-12-24T20:00:00Z") },
  { label: "New Year's Eve 2026-12-31 18:30 EST", ms: Date.parse("2026-12-31T23:30:00Z") },
  { label: "Saturday 2027-07-03 11:00 EDT", ms: Date.parse("2027-07-03T15:00:00Z") },
];

/** Read a vertical's seed files (`config.seed`) as raw JSON and Markdown. */
export async function loadSeedSource(
  dir: string,
  config: VerticalConfig,
  report: ValidationReport,
): Promise<SeedSource | undefined> {
  const readJson = async (relative: string, label: string) => {
    const file = await readInside(dir, relative, label, report);
    if (file === undefined) return undefined;
    try {
      return JSON.parse(file.text) as unknown;
    } catch (error) {
      report.errors.push(`${label}: ${relative} is not valid JSON (${messageOf(error)})`);
      return undefined;
    }
  };
  const catalog = await readJson(config.seed.catalogFile, "seed.catalogFile");
  const leads = await readJson(config.seed.leadsFile, "seed.leadsFile");
  const bookings = await readJson(config.seed.bookingsFile, "seed.bookingsFile");

  const docs: { file: string; content: string }[] = [];
  let names: string[] = [];
  try {
    names = (await readdir(path.join(dir, config.seed.docsDir))).filter((n) => n.endsWith(".md"));
  } catch {
    report.errors.push(`seed.docsDir: "${config.seed.docsDir}" not found`);
  }
  for (const name of names.sort()) {
    const file = await readInside(dir, `${config.seed.docsDir}/${name}`, "seed.docsDir", report);
    if (file !== undefined) docs.push({ file: name, content: file.text });
  }
  if (docs.length === 0 && names.length === 0) {
    report.errors.push(`seed.docsDir: "${config.seed.docsDir}" has no .md documents`);
  }
  if (catalog === undefined || leads === undefined || bookings === undefined) return undefined;
  return { catalog, leads, bookings, docs };
}

/** Materialize the fixtures at every anchor and at `now`; report each distinct problem once. */
export async function checkSeed(
  dir: string,
  config: VerticalConfig,
  report: ValidationReport,
  now: number = Date.now(),
): Promise<void> {
  const source = await loadSeedSource(dir, config, report);
  if (source === undefined) return;
  const seen = new Set<string>();
  for (const anchor of [{ label: "now", ms: now }, ...FIXTURE_ANCHORS]) {
    const result = materializeSeed(config, source, anchor.ms);
    if (result.ok) continue;
    for (const error of result.errors) {
      if (seen.has(error)) continue;
      seen.add(error);
      report.errors.push(anchor.label === "now" ? error : `${error} [at ${anchor.label}]`);
    }
  }
  if (seen.size === 0) report.errors.push(...showcaseProblems(config, source));
  const catalogFile = CatalogFixtureFile.safeParse(source.catalog);
  if (catalogFile.success) {
    const avatars = config.booking.resources.flatMap((r) => r.avatar ?? []);
    await checkMedia(dir, config.key, catalogFile.data.items, report, avatars);
  }
}
