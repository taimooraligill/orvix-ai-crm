import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  isVerticalKey,
  listVerticals,
  VERTICALS_DIR,
  validateAgency,
  validateVertical,
} from "./load";

/**
 * `pnpm white-label:validate <key>` (PLAN 1.2, ADR-0013); `agency` validates the agency folder (its
 * landing copy and featured verticals, 1.7), which sits next to `verticals/`.
 * Exit codes: 0 valid (warnings allowed), 1 invalid config, 2 usage error.
 */

export const USAGE =
  "Usage: pnpm white-label:validate <vertical-key | agency>   (for example: real-estate)";

export interface CliIO {
  out: (line: string) => void;
  err: (line: string) => void;
}

export async function run(
  argv: readonly string[],
  verticalsDir: string = VERTICALS_DIR,
  io: CliIO = { out: console.log, err: console.error },
): Promise<number> {
  const [key, ...extra] = argv;
  if (key === undefined || extra.length > 0 || key === "--help" || key === "-h") {
    io.err(USAGE);
    return 2;
  }
  // Checked before the key becomes a path, so `../..` can never be read.
  if (!isVerticalKey(key)) {
    io.err(`"${key}" is not a vertical key (a lowercase slug such as real-estate).`);
    io.err(USAGE);
    return 2;
  }
  const available = await listVerticals(verticalsDir);
  if (key !== "agency" && !available.includes(key)) {
    io.err(`No vertical "${key}" in verticals/. Available: ${available.join(", ") || "(none)"}`);
    return 2;
  }

  const report =
    key === "agency"
      ? await validateAgency(
          path.join(path.dirname(verticalsDir), "agency"),
          undefined,
          verticalsDir,
        )
      : await validateVertical(path.join(verticalsDir, key));
  for (const warning of report.warnings) io.out(`  warning  ${warning}`);
  if (report.errors.length > 0) {
    for (const error of report.errors) io.err(`  error    ${error}`);
    io.err(
      `✖ ${report.target}: ${report.errors.length} error(s), ${report.warnings.length} warning(s)`,
    );
    return 1;
  }
  io.out(`✔ ${report.target}: valid (${report.warnings.length} warning(s))`);
  return 0;
}

const invokedPath = process.argv[1];
if (invokedPath !== undefined && import.meta.url === pathToFileURL(invokedPath).href) {
  process.exitCode = await run(process.argv.slice(2));
}
