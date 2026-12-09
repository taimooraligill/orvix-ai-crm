import { passthrough } from "msw";
import { HttpResponse, http } from "msw/http";

/**
 * Hotlinked Unsplash covers from a local cache (ADR-0018 D6; dev and `ORVIX_PREVIEW=1` builds
 * only, like every mock). A review build ships `/__unsplash/manifest.json` (the exact image URL →
 * a cached file) next to the cached files, copied in from `/tmp` after the build, so the gate and
 * the owner's live review make no external request. Without a manifest (plain dev), requests pass
 * through to the CDN. 1.14 reuses this for stable screenshots.
 *
 * A URL containing `WITHDRAWN_PHOTO` always answers 404, the way the CDN answers a withdrawn
 * photo, so the missing-photo fallback (PLAN 1.8 note) is reviewable without a network.
 */

export const UNSPLASH_ORIGIN = "https://images.unsplash.com";
export const WITHDRAWN_PHOTO = "photo-withdrawn-orvix-preview";
const CACHE_PATH = "/__unsplash";

let manifest: Promise<Record<string, string> | null> | undefined;

function loadManifest(): Promise<Record<string, string> | null> {
  manifest ??= fetch(`${CACHE_PATH}/manifest.json`)
    .then(async (response) =>
      response.ok && response.headers.get("content-type")?.includes("json")
        ? ((await response.json()) as Record<string, string>)
        : null,
    )
    .catch(() => null);
  return manifest;
}

export const imageCacheHandlers = [
  http.get(`${UNSPLASH_ORIGIN}/*`, async ({ request }) => {
    if (request.url.includes(WITHDRAWN_PHOTO)) return new HttpResponse(null, { status: 404 });
    const files = await loadManifest();
    if (files === null) return passthrough();
    const file = files[request.url];
    if (file === undefined) return new HttpResponse(null, { status: 404 });
    const cached = await fetch(`${CACHE_PATH}/${file}`);
    if (!cached.ok) return new HttpResponse(null, { status: 404 });
    return new HttpResponse(await cached.arrayBuffer(), {
      status: 200,
      headers: {
        "content-type": cached.headers.get("content-type") ?? "application/octet-stream",
        "cache-control": "no-store",
      },
    });
  }),
];
