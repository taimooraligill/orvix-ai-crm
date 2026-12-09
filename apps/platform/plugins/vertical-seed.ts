import { readdir, readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import type { Plugin } from "vite";

/**
 * `virtual:orvix-seed`: each vertical's raw seed files (JSON and Markdown) for the browser mocks
 * (ADR-0015). It reads the standard layout below; the mocks check the vertical's `seed` paths
 * match it. Nothing in production code imports the module, so it never reaches a production
 * bundle (MSW boots only in dev and preview, step 1.6).
 */
export const SEED_LAYOUT = {
  catalogFile: "seed/catalog.json",
  leadsFile: "seed/leads.json",
  bookingsFile: "seed/bookings.json",
  docsDir: "seed/docs",
} as const;

/**
 * The verticals the app serves: their seed files to the dev and preview mocks (this plugin) and
 * their media at `/media/<key>/` in every build (`vertical-media.ts`). A new vertical adds itself
 * here and to `THEMED_BRANDS` (theme-data.ts).
 */
export const VERTICAL_PACKAGES = ["@orvix-ai-crm/vertical-real-estate"] as const;

const ID = "virtual:orvix-seed";
const RESOLVED = `\0${ID}`;
export const VERTICAL_PREFIX = "@orvix-ai-crm/vertical-";

/** `packages`: vertical workspace packages, e.g. `@orvix-ai-crm/vertical-real-estate`. */
export function verticalSeed(packages: readonly string[]): Plugin {
  const require = createRequire(import.meta.url);
  const verticals = packages.map((name) => {
    if (!name.startsWith(VERTICAL_PREFIX)) throw new Error(`${name} is not a vertical package`);
    return {
      key: name.slice(VERTICAL_PREFIX.length),
      dir: path.dirname(require.resolve(`${name}/package.json`)),
    };
  });
  return {
    name: "orvix:vertical-seed",
    resolveId(id) {
      return id === ID ? RESOLVED : undefined;
    },
    async load(id) {
      if (id !== RESOLVED) return undefined;
      const seeds: Record<string, unknown> = {};
      for (const { key, dir } of verticals) {
        const read = async (relative: string) => {
          const file = path.join(dir, relative);
          this.addWatchFile(file);
          return readFile(file, "utf8");
        };
        const docsDir = path.join(dir, SEED_LAYOUT.docsDir);
        // `read` watches each file; the folder itself isn't watched: Vite 8's dev import analysis
        // resolves every watched path as a module, and a directory fails it (found in 1.6, when MSW
        // first booted in the browser). A new doc file needs a dev-server restart.
        const names = (await readdir(docsDir)).filter((name) => name.endsWith(".md")).sort();
        seeds[key] = {
          catalog: JSON.parse(await read(SEED_LAYOUT.catalogFile)),
          leads: JSON.parse(await read(SEED_LAYOUT.leadsFile)),
          bookings: JSON.parse(await read(SEED_LAYOUT.bookingsFile)),
          docs: await Promise.all(
            names.map(async (file) => ({
              file,
              content: await read(`${SEED_LAYOUT.docsDir}/${file}`),
            })),
          ),
        };
      }
      return `export default ${JSON.stringify(seeds)};`;
    },
  };
}
