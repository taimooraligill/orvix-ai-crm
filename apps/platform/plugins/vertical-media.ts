import { createReadStream, readdirSync, readFileSync, statSync } from "node:fs";
import type { ServerResponse } from "node:http";
import { createRequire } from "node:module";
import path from "node:path";
import type { Connect, Plugin } from "vite";
import { VERTICAL_PREFIX } from "./vertical-seed.ts";

/**
 * Vertical media at `/media/<key>/<file>` (PLAN 1.6, ADR-0017 U4): served from
 * `verticals/<key>/media/` in dev, and emitted into the client build (preview and production) for
 * Workers Static Assets. `public/_headers` caches `/media/*` as immutable for a year, which is only
 * safe because every name carries a content hash (`pnpm media:build`), so this plugin **fails the
 * build on an unhashed name** (owner condition). The JSON manifests stay out of the build.
 */

export const HASHED_MEDIA =
  /^[a-z0-9]+(?:-[a-z0-9]+)*-[0-9a-f]{10}\.(?:mp4|webm|webp|avif|jpg|png)$/;

const TYPES: Record<string, string> = {
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".jpg": "image/jpeg",
  ".png": "image/png",
};

export interface MediaSet {
  key: string;
  dir: string;
  /** Servable files (hashed names). */
  files: string[];
  /** Files that would be cached as immutable without a content hash. */
  problems: string[];
}

/** Splits a media folder into servable (hashed) files and unhashed ones; JSON manifests are skipped. */
export function scanMediaDir(dir: string): { files: string[]; problems: string[] } {
  let entries: string[];
  try {
    entries = readdirSync(dir).sort();
  } catch {
    return { files: [], problems: [] };
  }
  const files: string[] = [];
  const problems: string[] = [];
  for (const file of entries) {
    if (file.endsWith(".json")) continue; // manifests (credits, clips) are build inputs only
    (HASHED_MEDIA.test(file) ? files : problems).push(file);
  }
  return { files, problems };
}

/** Each vertical's media folder (absent folders give an empty set). */
export function mediaSets(packages: readonly string[]): MediaSet[] {
  const require = createRequire(import.meta.url);
  return packages.map((name) => {
    if (!name.startsWith(VERTICAL_PREFIX)) throw new Error(`${name} is not a vertical package`);
    const key = name.slice(VERTICAL_PREFIX.length);
    const dir = path.join(path.dirname(require.resolve(`${name}/package.json`)), "media");
    return { key, dir, ...scanMediaDir(dir) };
  });
}

/** The build error for unhashed media, or `undefined` when every name is hashed. */
export function mediaProblems(sets: readonly MediaSet[]): string | undefined {
  const problems = sets.flatMap((s) => s.problems.map((f) => `verticals/${s.key}/media/${f}`));
  if (problems.length === 0) return undefined;
  return `Media must have content-hashed names, because /media/* is cached as immutable (ADR-0017 U4; run \`pnpm media:build\`):\n  ${problems.join("\n  ")}`;
}

/** Sends `file`, honouring a single `Range: bytes=a-b` (video seeking in dev). */
function send(req: Connect.IncomingMessage, res: ServerResponse, file: string): void {
  const size = statSync(file).size;
  const type = TYPES[path.extname(file)] ?? "application/octet-stream";
  res.setHeader("Content-Type", type);
  res.setHeader("Accept-Ranges", "bytes");
  res.setHeader("Cache-Control", "no-cache");
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? "");
  if (range && (range[1] || range[2])) {
    const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
    const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
    if (start > end || start >= size) {
      res.statusCode = 416;
      res.setHeader("Content-Range", `bytes */${size}`);
      res.end();
      return;
    }
    res.statusCode = 206;
    res.setHeader("Content-Range", `bytes ${start}-${end}/${size}`);
    res.setHeader("Content-Length", String(end - start + 1));
    if (req.method === "HEAD") return void res.end();
    createReadStream(file, { start, end }).pipe(res);
    return;
  }
  res.setHeader("Content-Length", String(size));
  if (req.method === "HEAD") return void res.end();
  createReadStream(file).pipe(res);
}

export function verticalMedia(packages: readonly string[]): Plugin {
  const sets = mediaSets(packages);
  const problem = mediaProblems(sets);
  return {
    name: "orvix:vertical-media",
    buildStart() {
      if (problem) this.error(problem);
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const match = /^\/media\/([a-z0-9-]+)\/([^/?#]+)(?:[?#].*)?$/.exec(req.url ?? "");
        const set = match ? sets.find((s) => s.key === match[1]) : undefined;
        const file = match?.[2];
        if (!set || !file || !set.files.includes(file)) return next();
        send(req, res, path.join(set.dir, file));
      });
    },
    generateBundle() {
      if (this.environment.name !== "client") return;
      for (const set of sets) {
        for (const file of set.files) {
          this.emitFile({
            type: "asset",
            fileName: `media/${set.key}/${file}`,
            source: readFileSync(path.join(set.dir, file)),
          });
        }
      }
    },
  };
}
