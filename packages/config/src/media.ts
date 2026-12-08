import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import {
  type CatalogMedia,
  HttpsUrl,
  MediaCredit,
  type MediaImage,
  type MediaVideo,
  Slug,
  singleLine,
} from "@orvix-ai-crm/contracts";
import * as z from "zod";
import type { ValidationReport } from "./load";

/**
 * Listing media (PLAN 1.4b, ADR-0015): budgets, the clip manifest that `pnpm media:build` reads,
 * the photo credit manifest, and the file checks `pnpm fixtures:validate` runs. Node-only.
 *
 * - **Photos are hotlinked** from an allow-listed CDN (`MEDIA_IMAGE_HOSTS`, mirrored by the CSP
 *   `img-src` in docs/security.md). Unsplash URLs keep the API's `ixid` parameter.
 * - **Clips are self-hosted**: `verticals/<key>/media/<file>` is served at `/media/<key>/<file>`
 *   (the same mapping as resource avatars). Only featured listings carry one.
 */

export const MEDIA_BUDGETS = {
  /** Per clip: 10–12 s, 1080p, muted H.264 (owner, 1.4b). */
  clipMaxBytes: 4 * 1024 * 1024,
  clipMinSec: 10,
  clipMaxSec: 12,
  /** Per poster file (WebP or AVIF), 1920 px wide. */
  posterMaxBytes: 300 * 1024,
  /** Mean 8-bit luma (0–255) of the poster frame, so a card never opens on a dark frame. */
  posterMinLuma: 80,
} as const;

/** Hosts listing photos may be hotlinked from (keep in step with the CSP `img-src`). */
export const MEDIA_IMAGE_HOSTS: readonly string[] = ["images.unsplash.com"];

export const MEDIA_DIR = "media";
export const CLIP_MANIFEST_FILE = "media/clips.json";
export const CREDIT_MANIFEST_FILE = "media/credits.json";

/** Files `pnpm media:build` writes: `<listing>-<hash>.mp4` and `<listing>-poster-<hash>.{webp,avif}`. */
export function isGeneratedFor(listing: string, file: string): boolean {
  return new RegExp(`^${listing}-(?:poster-)?[0-9a-f]{10}\\.(?:mp4|webp|avif)$`).test(file);
}

const Sha256 = z.string().regex(/^[0-9a-f]{64}$/, "must be a lowercase SHA-256 hex digest");
const Seconds = z.number().min(0).max(600);
const IsoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "must be a YYYY-MM-DD date");

/** One walkthrough clip in `media/clips.json`: where it came from and how to cut it. */
export const ClipSource = z
  .strictObject({
    listing: Slug,
    source: z.strictObject({
      provider: z.literal("coverr"),
      id: z.string().regex(/^[A-Za-z0-9_-]{6,32}$/),
      pageUrl: HttpsUrl,
      /** Path under the originals folder (`$ORVIX_MEDIA_ORIGINALS`), never in git. */
      original: z.string().regex(/^[a-z]+\/[A-Za-z0-9_-]+\.mp4$/),
      sha256: Sha256,
      /** The day the provider's download stat was recorded (Coverr API terms). */
      downloadStatRecordedAt: IsoDate,
    }),
    trim: z.strictObject({ startSec: Seconds, durationSec: Seconds }),
    /** Poster frame, in seconds from the start of the trimmed clip. */
    posterAtSec: Seconds,
    alt: singleLine(160),
    credit: MediaCredit,
    /** x264 constant rate factor to start from; the build raises it until the clip fits. */
    crf: z.int().min(16).max(32),
  })
  .superRefine((clip, ctx) => {
    const { durationSec } = clip.trim;
    if (durationSec < MEDIA_BUDGETS.clipMinSec || durationSec > MEDIA_BUDGETS.clipMaxSec) {
      ctx.addIssue({
        code: "custom",
        path: ["trim", "durationSec"],
        message: `must be ${MEDIA_BUDGETS.clipMinSec}–${MEDIA_BUDGETS.clipMaxSec} s`,
      });
    }
    // A mid-clip poster (owner, 1.4b): never the first or last quarter, where fades and cuts sit.
    if (clip.posterAtSec < durationSec * 0.25 || clip.posterAtSec > durationSec * 0.75) {
      ctx.addIssue({
        code: "custom",
        path: ["posterAtSec"],
        message: "must fall in the middle half of the trimmed clip",
      });
    }
  });
export type ClipSource = z.infer<typeof ClipSource>;

export const ClipManifest = z.strictObject({ clips: z.array(ClipSource).max(10) });
export type ClipManifest = z.infer<typeof ClipManifest>;

/** One hotlinked photo in `media/credits.json`: provenance for attribution and withdrawals. */
export const PhotoCredit = z.strictObject({
  listing: Slug,
  provider: z.literal("unsplash"),
  /** The provider's photo ID. */
  id: z.string().regex(/^[A-Za-z0-9_-]{6,32}$/),
  /** The CDN path the listing hotlinks, e.g. `/photo-1771366260867-7e07094579d7`. */
  imagePath: z.string().regex(/^\/[A-Za-z0-9._-]+$/),
  pageUrl: HttpsUrl,
  authorName: singleLine(80),
  authorUrl: HttpsUrl,
  /** The day the photo's `download_location` was triggered (Unsplash API guidelines). */
  downloadTrackedAt: IsoDate,
});
export type PhotoCredit = z.infer<typeof PhotoCredit>;

export const CreditManifest = z.strictObject({ photos: z.array(PhotoCredit).max(500) });
export type CreditManifest = z.infer<typeof CreditManifest>;

/** What the checks need from a catalog fixture. */
export interface MediaListing {
  key: string;
  featured: boolean;
  media: CatalogMedia;
}

type Ref = { kind: "local"; file: string } | { kind: "remote"; host: string; pathname: string };

async function fileBytes(file: string): Promise<number | undefined> {
  try {
    const info = await stat(file);
    return info.isFile() ? info.size : undefined;
  } catch {
    return undefined;
  }
}

async function readJsonFile(file: string): Promise<unknown | undefined> {
  try {
    return JSON.parse(await readFile(file, "utf8")) as unknown;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
}

/**
 * Check every listing's media against the files on disk and the manifests: hosts, `ixid`,
 * sizes, credits, featured-only clips, budgets, duplicates and orphaned files.
 * `avatars` are other `media/` files the config references (resource photos).
 */
export async function checkMedia(
  dir: string,
  key: string,
  listings: readonly MediaListing[],
  report: ValidationReport,
  avatars: readonly string[] = [],
): Promise<void> {
  const prefix = `/media/${key}/`;
  const mediaDir = path.join(dir, MEDIA_DIR);
  const referenced = new Set<string>(avatars.map((a) => a.slice(`${MEDIA_DIR}/`.length)));
  const photoOwner = new Map<string, string>();
  const err = (message: string) => report.errors.push(message);

  const parseRef = (url: string, at: string): Ref | undefined => {
    if (url.startsWith("/")) {
      const file = url.slice(prefix.length);
      if (!url.startsWith(prefix) || file.includes("/")) {
        err(`${at}: local media must be a file served at ${prefix}<file>`);
        return undefined;
      }
      return { kind: "local", file };
    }
    const parsed = new URL(url);
    if (!MEDIA_IMAGE_HOSTS.includes(parsed.host)) {
      err(`${at}: ${parsed.host} is not an allowed image host (${MEDIA_IMAGE_HOSTS.join(", ")})`);
      return undefined;
    }
    if (parsed.host === "images.unsplash.com" && !parsed.searchParams.get("ixid")) {
      err(`${at}: hotlinked Unsplash URLs must keep the API's ixid parameter`);
    }
    return { kind: "remote", host: parsed.host, pathname: parsed.pathname };
  };

  const checkLocal = async (ref: Ref | undefined, at: string, maxBytes?: number) => {
    if (ref?.kind !== "local") return;
    referenced.add(ref.file);
    const bytes = await fileBytes(path.join(mediaDir, ref.file));
    if (bytes === undefined) err(`${at}: ${MEDIA_DIR}/${ref.file} not found`);
    else if (maxBytes !== undefined && bytes > maxBytes) {
      err(`${at}: ${ref.file} is ${bytes} bytes; the budget is ${maxBytes}`);
    }
  };

  const checkImage = async (image: MediaImage, at: string, listing: string) => {
    if (image.width === null || image.height === null) err(`${at}: needs its intrinsic size`);
    const ref = parseRef(image.url, `${at}.url`);
    if (ref?.kind === "remote" && image.credit === null)
      err(`${at}.credit: hotlinked photos need a credit`);
    await checkLocal(ref, `${at}.url`);
    for (const [v, variant] of image.variants.entries()) {
      const variantRef = parseRef(variant.url, `${at}.variants[${v}]`);
      await checkLocal(variantRef, `${at}.variants[${v}]`);
      const same =
        ref?.kind === "remote" && variantRef?.kind === "remote"
          ? ref.pathname === variantRef.pathname
          : ref?.kind === "local" && variantRef?.kind === "local";
      if (!same) err(`${at}.variants[${v}]: must be a rendition of the same photo as url`);
    }
    const identity =
      ref === undefined
        ? undefined
        : ref.kind === "local"
          ? ref.file
          : `${ref.host}${ref.pathname}`;
    if (identity !== undefined) {
      const owner = photoOwner.get(identity);
      if (owner !== undefined) err(`${at}: the same photo is already used by "${owner}"`);
      else photoOwner.set(identity, listing);
    }
  };

  const checkVideo = async (video: MediaVideo, at: string, featured: boolean) => {
    if (!featured) err(`${at}: only featured listings carry a walkthrough clip`);
    if (!video.url.endsWith(".mp4")) err(`${at}.url: clips are MP4 files`);
    await checkLocal(parseRef(video.url, `${at}.url`), `${at}.url`, MEDIA_BUDGETS.clipMaxBytes);
    const poster = parseRef(video.posterUrl, `${at}.posterUrl`);
    await checkLocal(poster, `${at}.posterUrl`, MEDIA_BUDGETS.posterMaxBytes);
    if (poster?.kind === "local") {
      // The AVIF sibling (same stem) is optional, for <picture> overlays before play.
      const avif = poster.file.replace(/\.webp$/, ".avif");
      if (avif !== poster.file) {
        const bytes = await fileBytes(path.join(mediaDir, avif));
        if (bytes !== undefined) {
          referenced.add(avif);
          if (bytes > MEDIA_BUDGETS.posterMaxBytes) {
            err(
              `${at}.posterUrl: ${avif} is ${bytes} bytes; the budget is ${MEDIA_BUDGETS.posterMaxBytes}`,
            );
          }
        }
      }
    }
    const { durationSec } = video;
    if (
      durationSec === null ||
      durationSec < MEDIA_BUDGETS.clipMinSec ||
      durationSec > MEDIA_BUDGETS.clipMaxSec
    ) {
      err(`${at}.durationSec: must be ${MEDIA_BUDGETS.clipMinSec}–${MEDIA_BUDGETS.clipMaxSec} s`);
    }
    if (video.credit === null) err(`${at}.credit: third-party clips need a credit`);
  };

  for (const [i, listing] of listings.entries()) {
    const at = `catalog items[${i}] (${listing.key}).media`;
    for (const [n, image] of listing.media.images.entries()) {
      await checkImage(image, `${at}.images[${n}]`, listing.key);
    }
    if (listing.media.video !== null)
      await checkVideo(listing.media.video, `${at}.video`, listing.featured);
  }

  await checkClipManifest(dir, listings, report);
  await checkCreditManifest(dir, listings, report);

  let files: string[] = [];
  try {
    files = await readdir(mediaDir);
  } catch {
    return; // No media folder: every image is hotlinked and there are no clips.
  }
  for (const file of files.sort()) {
    if (/\.(?:mp4|webm|webp|avif|jpe?g|png)$/.test(file) && !referenced.has(file)) {
      err(
        `${MEDIA_DIR}/${file}: not referenced by the catalog (rerun pnpm media:build or delete it)`,
      );
    }
  }
}

async function checkClipManifest(
  dir: string,
  listings: readonly MediaListing[],
  report: ValidationReport,
): Promise<void> {
  const raw = await readJsonFile(path.join(dir, CLIP_MANIFEST_FILE));
  if (raw === undefined) return;
  const parsed = ClipManifest.safeParse(raw);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      report.errors.push(`${CLIP_MANIFEST_FILE}: ${issue.path.join(".")}: ${issue.message}`);
    }
    return;
  }
  const byKey = new Map(listings.map((l) => [l.key, l]));
  const seen = new Set<string>();
  for (const [c, clip] of parsed.data.clips.entries()) {
    const at = `${CLIP_MANIFEST_FILE}: clips[${c}] (${clip.listing})`;
    if (seen.has(clip.listing)) report.errors.push(`${at}: one clip per listing`);
    seen.add(clip.listing);
    const listing = byKey.get(clip.listing);
    if (listing === undefined) {
      report.errors.push(`${at}: no catalog item has this key`);
      continue;
    }
    const video = listing.media.video;
    if (video === null) {
      report.errors.push(`${at}: the listing has no media.video (run pnpm media:build)`);
      continue;
    }
    if (video.alt !== clip.alt)
      report.errors.push(`${at}: alt differs from the catalog (run pnpm media:build)`);
    if (JSON.stringify(video.credit) !== JSON.stringify(clip.credit)) {
      report.errors.push(`${at}: credit differs from the catalog (run pnpm media:build)`);
    }
  }
  for (const listing of listings) {
    if (listing.media.video !== null && !seen.has(listing.key)) {
      report.errors.push(`${CLIP_MANIFEST_FILE}: ${listing.key} has a clip with no manifest entry`);
    }
  }
}

async function checkCreditManifest(
  dir: string,
  listings: readonly MediaListing[],
  report: ValidationReport,
): Promise<void> {
  const raw = await readJsonFile(path.join(dir, CREDIT_MANIFEST_FILE));
  const hotlinked = listings.flatMap((l) =>
    l.media.images
      .filter((image) => image.url.startsWith("https://"))
      .map((image) => ({ listing: l.key, image })),
  );
  if (raw === undefined) {
    if (hotlinked.length > 0)
      report.errors.push(`${CREDIT_MANIFEST_FILE}: missing (hotlinked photos need provenance)`);
    return;
  }
  const parsed = CreditManifest.safeParse(raw);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      report.errors.push(`${CREDIT_MANIFEST_FILE}: ${issue.path.join(".")}: ${issue.message}`);
    }
    return;
  }
  const byPath = new Map(parsed.data.photos.map((p) => [p.imagePath, p]));
  const used = new Set<string>();
  for (const { listing, image } of hotlinked) {
    const pathname = new URL(image.url).pathname;
    const entry = byPath.get(pathname);
    const at = `${CREDIT_MANIFEST_FILE}: ${pathname} (${listing})`;
    if (entry === undefined) {
      report.errors.push(`${at}: no manifest entry`);
      continue;
    }
    used.add(pathname);
    if (entry.listing !== listing)
      report.errors.push(`${at}: the manifest lists it under ${entry.listing}`);
    if (
      image.credit === null ||
      image.credit.authorName !== entry.authorName ||
      image.credit.authorUrl !== entry.authorUrl
    ) {
      report.errors.push(`${at}: the catalog credit differs from the manifest`);
    }
  }
  for (const photo of parsed.data.photos) {
    if (!used.has(photo.imagePath)) {
      report.errors.push(`${CREDIT_MANIFEST_FILE}: ${photo.imagePath} is not used by any listing`);
    }
  }
}

/** Output file names for one clip, from the content hashes of the MP4 and the WebP poster. */
export function clipOutputNames(listing: string, mp4Sha256: string, posterSha256: string) {
  const video = `${listing}-${mp4Sha256.slice(0, 10)}.mp4`;
  const poster = `${listing}-poster-${posterSha256.slice(0, 10)}`;
  return { video, posterWebp: `${poster}.webp`, posterAvif: `${poster}.avif` };
}
