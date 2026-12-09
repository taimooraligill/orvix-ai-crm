import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  FIXTURE_ANCHORS,
  isVerticalKey,
  listVerticals,
  loadSeedSource,
  VERTICALS_DIR,
} from "./load";
import { checkMedia } from "./media";
import { VerticalConfigSchema } from "./schema";
import { materializeSeed } from "./seed";
import { CatalogFixtureFile } from "./seed-files";
import { showcaseProblems } from "./showcase";

/**
 * `pnpm fixtures:validate [key…]` (PLAN 1.4, ADR-0015): every vertical's seed files (or the named
 * ones) parse, cross-reference, survive every anchor date, and produce rows that pass their
 * contract schemas. Exit codes: 0 valid, 1 invalid fixtures, 2 usage error.
 */

export const USAGE = "Usage: pnpm fixtures:validate [vertical-key …]   (default: all verticals)";

export interface CliIO {
  out: (line: string) => void;
  err: (line: string) => void;
}

export async function run(
  argv: readonly string[],
  verticalsDir: string = VERTICALS_DIR,
  io: CliIO = { out: console.log, err: console.error },
  now: number = Date.now(),
): Promise<number> {
  if (argv.includes("--help") || argv.includes("-h")) {
    io.out(USAGE);
    return 0;
  }
  for (const key of argv) {
    if (!isVerticalKey(key)) {
      io.err(`"${key}" is not a vertical key (a lowercase slug such as real-estate).`);
      io.err(USAGE);
      return 2;
    }
  }
  const available = await listVerticals(verticalsDir);
  const keys = argv.length > 0 ? [...argv] : available;
  for (const key of keys) {
    if (!available.includes(key)) {
      io.err(`No vertical "${key}" in verticals/. Available: ${available.join(", ") || "(none)"}`);
      return 2;
    }
  }

  let failed = 0;
  for (const key of keys) {
    const dir = path.join(verticalsDir, key);
    const report = { target: `verticals/${key}`, errors: [] as string[], warnings: [] as string[] };
    const module = (await import(pathToFileURL(path.join(dir, "index.ts")).href)) as {
      default?: unknown;
    };
    const parsed = VerticalConfigSchema.safeParse(module.default);
    if (!parsed.success) {
      io.err(`✖ ${report.target}: the config is invalid; run pnpm white-label:validate ${key}`);
      failed++;
      continue;
    }
    const config = parsed.data;
    const source = await loadSeedSource(dir, config, report);
    let summary = "";
    if (source !== undefined) {
      const seen = new Set<string>();
      for (const anchor of [{ label: "now", ms: now }, ...FIXTURE_ANCHORS]) {
        const result = materializeSeed(config, source, anchor.ms);
        if (!result.ok) {
          for (const error of result.errors) {
            if (seen.has(error)) continue;
            seen.add(error);
            report.errors.push(anchor.label === "now" ? error : `${error} [at ${anchor.label}]`);
          }
        } else if (anchor.label === "now") {
          summary = describe(result.seed);
        }
      }
      // The landing showcase (1.7): its leads, conversations and listings must exist in the seed.
      if (seen.size === 0) report.errors.push(...showcaseProblems(config, source));
      const catalogFile = CatalogFixtureFile.safeParse(source.catalog);
      if (catalogFile.success) {
        const avatars = config.booking.resources.flatMap((r) => r.avatar ?? []);
        await checkMedia(dir, key, catalogFile.data.items, report, avatars);
      }
    }
    if (report.errors.length > 0) {
      for (const error of report.errors) io.err(`  error    ${error}`);
      io.err(`✖ ${report.target}: ${report.errors.length} fixture error(s)`);
      failed++;
    } else {
      io.out(
        `✔ ${report.target}: fixtures valid at now + ${FIXTURE_ANCHORS.length} anchor dates (${summary})`,
      );
    }
  }
  return failed > 0 ? 1 : 0;
}

function describe(seed: import("./seed").MaterializedSeed): string {
  const sale = seed.catalog.filter((c) => c.priceInterval === "one_time").length;
  const rent = seed.catalog.length - sale;
  const inactive = seed.catalog.filter((c) => !c.active).length;
  const chunks = seed.documents.reduce((n, d) => n + d.chunks.length, 0);
  const photos = seed.catalog.reduce((n, c) => n + c.media.images.length, 0);
  const clips = seed.catalog.filter((c) => c.media.video !== null).length;
  const stages = new Map<string, number>();
  for (const lead of seed.leads) stages.set(lead.stage, (stages.get(lead.stage) ?? 0) + 1);
  const stageText = [...stages].map(([stage, n]) => `${stage} ${n}`).join(", ");
  return [
    `${seed.catalog.length} listings: ${sale} for sale, ${rent} for rent, ${inactive} inactive, ${seed.featured.length} featured`,
    `${photos} photos, ${clips} clips`,
    `${seed.leads.length} leads (${stageText})`,
    `${seed.conversations.length} transcripts`,
    `${seed.bookings.length} bookings`,
    `${seed.exceptions.length} exceptions`,
    `${seed.documents.length} docs / ${chunks} sections`,
  ].join("; ");
}

const invokedPath = process.argv[1];
if (invokedPath !== undefined && import.meta.url === pathToFileURL(invokedPath).href) {
  process.exitCode = await run(process.argv.slice(2));
}
