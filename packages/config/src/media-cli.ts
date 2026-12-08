import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copyFile,
  mkdtemp,
  readdir,
  readFile,
  rmdir,
  stat,
  unlink,
  writeFile,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import type { MediaVideo } from "@orvix-ai-crm/contracts";
import { isVerticalKey, listVerticals, REPO_ROOT, VERTICALS_DIR } from "./load";
import {
  CLIP_MANIFEST_FILE,
  ClipManifest,
  type ClipSource,
  clipOutputNames,
  isGeneratedFor,
  MEDIA_BUDGETS,
  MEDIA_DIR,
} from "./media";

/**
 * `pnpm media:build [vertical-key …]` (PLAN 1.4b, ADR-0015). For each clip in
 * `verticals/<key>/media/clips.json`: verify the archived original's SHA-256, trim and re-encode
 * it with the system ffmpeg (muted 1080p H.264, `+faststart`, metadata stripped), raise the CRF
 * until it fits the budget, cut a bright mid-clip poster as WebP and AVIF, write content-hashed
 * files to `verticals/<key>/media/`, delete that listing's stale outputs, and point its
 * `media.video` in the catalog fixture at the new files.
 *
 * Originals never enter git: `$ORVIX_MEDIA_ORIGINALS`, default `~/orvix-archive/media-originals`.
 * Exit codes: 0 built, 1 build or budget failure, 2 usage error or missing ffmpeg.
 */

export const USAGE =
  "Usage: pnpm media:build [vertical-key …]   (default: every vertical with media/clips.json)";

const originalsDir = () =>
  process.env.ORVIX_MEDIA_ORIGINALS ?? path.join(os.homedir(), "orvix-archive", "media-originals");

class BuildError extends Error {}

function run(bin: string, args: readonly string[]): string {
  const result = spawnSync(bin, args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  if (result.error !== undefined) throw new BuildError(`${bin}: ${result.error.message}`);
  if (result.status !== 0) {
    throw new BuildError(`${bin} exited ${result.status}: ${result.stderr.trim().slice(-600)}`);
  }
  return `${result.stdout}${result.stderr}`;
}

const ffmpeg = (args: readonly string[]) => run("ffmpeg", ["-hide_banner", "-nostdin", ...args]);

function probeSeconds(file: string): number {
  const out = run("ffprobe", [
    "-v",
    "error",
    "-show_entries",
    "format=duration",
    "-of",
    "csv=p=0",
    file,
  ]);
  const seconds = Number.parseFloat(out.trim());
  if (!Number.isFinite(seconds)) throw new BuildError(`ffprobe: no duration for ${file}`);
  return seconds;
}

/** Mean 8-bit luma of a still image (ffmpeg `signalstats` YAVG). */
function meanLuma(file: string): number {
  const out = ffmpeg([
    "-i",
    file,
    "-vf",
    "signalstats,metadata=print:key=lavfi.signalstats.YAVG",
    "-f",
    "null",
    "-",
  ]);
  const match = /YAVG=([\d.]+)/.exec(out);
  if (match?.[1] === undefined) throw new BuildError(`signalstats: no YAVG for ${file}`);
  return Number.parseFloat(match[1]);
}

const sha256 = async (file: string) =>
  createHash("sha256")
    .update(await readFile(file))
    .digest("hex");
const bytesOf = async (file: string) => (await stat(file)).size;

interface Built {
  listing: string;
  video: MediaVideo;
  files: string[];
  log: string;
}

async function buildClip(
  clip: ClipSource,
  key: string,
  mediaDir: string,
  tmp: string,
): Promise<Built> {
  const original = path.join(originalsDir(), clip.source.original);
  const digest = await sha256(original).catch(() => {
    throw new BuildError(`${clip.listing}: original not found at ${original}`);
  });
  if (digest !== clip.source.sha256) {
    throw new BuildError(
      `${clip.listing}: ${original} has SHA-256 ${digest}, expected ${clip.source.sha256}`,
    );
  }
  const { startSec, durationSec } = clip.trim;
  if (startSec + durationSec > probeSeconds(original) + 0.01) {
    throw new BuildError(`${clip.listing}: the trim ends after the original does`);
  }

  // 1. The clip: raise the CRF in steps of 2 until it fits the byte budget.
  const mp4 = path.join(tmp, `${clip.listing}.mp4`);
  let crf = clip.crf;
  for (;;) {
    ffmpeg([
      "-v",
      "error",
      "-y",
      "-ss",
      String(startSec),
      "-i",
      original,
      "-t",
      String(durationSec),
      "-map",
      "0:v:0",
      "-an",
      "-sn",
      "-dn",
      "-vf",
      "scale=-2:1080:flags=lanczos,format=yuv420p",
      "-c:v",
      "libx264",
      "-preset",
      "slow",
      "-crf",
      String(crf),
      "-profile:v",
      "high",
      "-level:v",
      "4.1",
      "-maxrate",
      "3M",
      "-bufsize",
      "6M",
      "-movflags",
      "+faststart",
      "-map_metadata",
      "-1",
      "-fflags",
      "+bitexact",
      "-flags:v",
      "+bitexact",
      mp4,
    ]);
    if ((await bytesOf(mp4)) <= MEDIA_BUDGETS.clipMaxBytes) break;
    crf += 2;
    if (crf > 32)
      throw new BuildError(
        `${clip.listing}: cannot fit ${MEDIA_BUDGETS.clipMaxBytes} bytes even at CRF 32`,
      );
  }
  const seconds = probeSeconds(mp4);
  const durationRounded = Math.round(seconds);
  if (durationRounded < MEDIA_BUDGETS.clipMinSec || durationRounded > MEDIA_BUDGETS.clipMaxSec) {
    throw new BuildError(`${clip.listing}: encoded clip is ${seconds.toFixed(2)} s`);
  }

  // 2. The poster: one mid-clip frame, checked for brightness, as WebP and AVIF.
  const png = path.join(tmp, `${clip.listing}-poster.png`);
  ffmpeg([
    "-v",
    "error",
    "-y",
    "-ss",
    String(startSec + clip.posterAtSec),
    "-i",
    original,
    "-frames:v",
    "1",
    "-vf",
    "scale=1920:-2:flags=lanczos",
    png,
  ]);
  const luma = meanLuma(png);
  if (luma < MEDIA_BUDGETS.posterMinLuma) {
    throw new BuildError(
      `${clip.listing}: poster frame luma ${luma.toFixed(0)} < ${MEDIA_BUDGETS.posterMinLuma}; pick a brighter posterAtSec`,
    );
  }
  const webp = path.join(tmp, `${clip.listing}-poster.webp`);
  const avif = path.join(tmp, `${clip.listing}-poster.avif`);
  ffmpeg([
    "-v",
    "error",
    "-y",
    "-i",
    png,
    "-c:v",
    "libwebp",
    "-quality",
    "78",
    "-compression_level",
    "6",
    "-map_metadata",
    "-1",
    webp,
  ]);
  ffmpeg([
    "-v",
    "error",
    "-y",
    "-i",
    png,
    "-c:v",
    "libaom-av1",
    "-still-picture",
    "1",
    "-crf",
    "30",
    "-b:v",
    "0",
    "-cpu-used",
    "4",
    "-pix_fmt",
    "yuv420p",
    "-map_metadata",
    "-1",
    avif,
  ]);
  for (const poster of [webp, avif]) {
    const bytes = await bytesOf(poster);
    if (bytes > MEDIA_BUDGETS.posterMaxBytes) {
      throw new BuildError(
        `${clip.listing}: ${path.basename(poster)} is ${bytes} bytes; the budget is ${MEDIA_BUDGETS.posterMaxBytes}`,
      );
    }
  }

  // 3. Content-hashed names, copied into the vertical's media folder.
  const names = clipOutputNames(clip.listing, await sha256(mp4), await sha256(webp));
  await copyFile(mp4, path.join(mediaDir, names.video));
  await copyFile(webp, path.join(mediaDir, names.posterWebp));
  await copyFile(avif, path.join(mediaDir, names.posterAvif));
  for (const file of [mp4, png, webp, avif]) await unlink(file);

  const video: MediaVideo = {
    url: `/media/${key}/${names.video}`,
    posterUrl: `/media/${key}/${names.posterWebp}`,
    alt: clip.alt,
    durationSec: durationRounded,
    credit: clip.credit,
  };
  const sizes = await Promise.all(
    [names.video, names.posterWebp, names.posterAvif].map(
      async (f) => `${f} ${(await bytesOf(path.join(mediaDir, f))) >> 10} KiB`,
    ),
  );
  return {
    listing: clip.listing,
    video,
    files: [names.video, names.posterWebp, names.posterAvif],
    log: `${clip.listing}: ${seconds.toFixed(2)} s at CRF ${crf}; poster luma ${luma.toFixed(0)}; ${sizes.join(", ")}`,
  };
}

interface CatalogFile {
  items: { key: string; featured: boolean; media: { video: MediaVideo | null } }[];
}

export async function buildVertical(
  key: string,
  verticalsDir: string,
  out: (line: string) => void,
): Promise<void> {
  const dir = path.join(verticalsDir, key);
  const manifest = ClipManifest.parse(
    JSON.parse(await readFile(path.join(dir, CLIP_MANIFEST_FILE), "utf8")),
  );
  const module = (await import(pathToFileURL(path.join(dir, "index.ts")).href)) as {
    default: { seed: { catalogFile: string } };
  };
  const catalogPath = path.join(dir, module.default.seed.catalogFile);
  const catalog = JSON.parse(await readFile(catalogPath, "utf8")) as CatalogFile;
  const mediaDir = path.join(dir, MEDIA_DIR);
  const tmp = await mkdtemp(path.join(os.tmpdir(), "orvix-media-"));
  // Build every clip first. The catalog and stale files change only after all clips succeed, so
  // a failed run leaves the fixture pointing at files that still exist.
  const built: Built[] = [];
  try {
    for (const clip of manifest.clips) {
      const item = catalog.items.find((i) => i.key === clip.listing);
      if (item === undefined)
        throw new BuildError(`${clip.listing}: not in ${module.default.seed.catalogFile}`);
      if (!item.featured)
        throw new BuildError(`${clip.listing}: only featured listings carry a clip`);
      const result = await buildClip(clip, key, mediaDir, tmp);
      built.push(result);
      out(`✔ ${result.log}`);
    }
  } finally {
    await rmdir(tmp).catch(() => undefined);
  }
  for (const result of built) {
    const item = catalog.items.find((i) => i.key === result.listing);
    if (item !== undefined) item.media.video = result.video;
  }
  await writeFile(catalogPath, `${JSON.stringify(catalog, null, 2)}\n`);
  // Keep the fixture in the repo's JSON style (scripts skip the editor's format hook).
  const biome = path.join(REPO_ROOT, "node_modules", ".bin", "biome");
  spawnSync(biome, ["format", "--write", catalogPath], { stdio: "ignore" });
  for (const result of built) {
    for (const file of await readdir(mediaDir)) {
      if (isGeneratedFor(result.listing, file) && !result.files.includes(file)) {
        await unlink(path.join(mediaDir, file));
        out(`  removed stale ${MEDIA_DIR}/${file}`);
      }
    }
  }
}

export async function main(
  argv: readonly string[],
  verticalsDir: string = VERTICALS_DIR,
): Promise<number> {
  if (argv.includes("--help") || argv.includes("-h")) {
    console.log(USAGE);
    return 0;
  }
  for (const bin of ["ffmpeg", "ffprobe"]) {
    if (spawnSync(bin, ["-version"], { stdio: "ignore" }).status !== 0) {
      console.error(
        `${bin} not found: media:build needs the system ffmpeg (with libx264, libwebp, libaom).`,
      );
      return 2;
    }
  }
  const available = await listVerticals(verticalsDir);
  const withClips: string[] = [];
  for (const key of available) {
    if (
      await stat(path.join(verticalsDir, key, CLIP_MANIFEST_FILE)).then(
        () => true,
        () => false,
      )
    )
      withClips.push(key);
  }
  const keys = argv.length > 0 ? [...argv] : withClips;
  for (const key of keys) {
    if (!isVerticalKey(key) || !withClips.includes(key)) {
      console.error(
        `"${key}" is not a vertical with ${CLIP_MANIFEST_FILE}. Available: ${withClips.join(", ") || "(none)"}`,
      );
      return 2;
    }
  }
  try {
    for (const key of keys) {
      console.log(`verticals/${key}:`);
      await buildVertical(key, verticalsDir, (line) => console.log(line));
    }
  } catch (error) {
    if (error instanceof BuildError) {
      console.error(`✖ ${error.message}`);
      return 1;
    }
    throw error;
  }
  return 0;
}

const invokedPath = process.argv[1];
if (invokedPath !== undefined && import.meta.url === pathToFileURL(invokedPath).href) {
  process.exitCode = await main(process.argv.slice(2));
}
