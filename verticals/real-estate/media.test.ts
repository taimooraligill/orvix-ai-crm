import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { type CatalogFixture, CatalogFixtureFile } from "@orvix-ai-crm/config";
import {
  CLIP_MANIFEST_FILE,
  ClipManifest,
  CREDIT_MANIFEST_FILE,
  CreditManifest,
  checkMedia,
  MEDIA_BUDGETS,
  MEDIA_DIR,
  type ValidationReport,
} from "@orvix-ai-crm/config/node";
import { beforeAll, describe, expect, it } from "vitest";
import vertical from "./index";

/**
 * Portfolio media (PLAN 1.4b, owner decisions 2026-12-08): 74 hotlinked Unsplash photos in a
 * 5/3/1 layout, two self-hosted Coverr clips, credits for every item.
 */
const here = path.dirname(fileURLToPath(import.meta.url));
const UTM = "utm_source=orvix_ai_crm&utm_medium=referral";

let items: CatalogFixture[];
const readJson = async (relative: string) =>
  JSON.parse(await readFile(path.join(here, relative), "utf8")) as unknown;

beforeAll(async () => {
  items = CatalogFixtureFile.parse(await readJson(vertical.seed.catalogFile)).items;
});

describe("listing media (1.4b)", () => {
  it("passes the shared media checks (hosts, ixid, files, budgets, manifests, no orphans)", async () => {
    const report: ValidationReport = { target: "real-estate", errors: [], warnings: [] };
    await checkMedia(here, vertical.key, items, report);
    expect(report.errors).toEqual([]);
  });

  it("features the farmhouse, the corner condo and the 2-bed apartment (layout B)", () => {
    expect(items.filter((i) => i.featured).map((i) => i.key)).toEqual([
      "decatur-modern-farmhouse",
      "midtown-corner-condo",
      "midtown-two-bedroom-apartment",
    ]);
  });

  it("gives 5 photos to featured, 3 to other active and 1 cover to inactive listings (74)", () => {
    for (const item of items) {
      const expected = item.featured ? 5 : item.active ? 3 : 1;
      expect(item.media.images, item.key).toHaveLength(expected);
    }
    expect(items.reduce((n, i) => n + i.media.images.length, 0)).toBe(74);
  });

  it("has two clips, both on featured listings; the corner condo is photo-only (owner)", () => {
    const withClips = items.filter((i) => i.media.video !== null).map((i) => i.key);
    expect(withClips).toEqual(["decatur-modern-farmhouse", "midtown-two-bedroom-apartment"]);
  });

  it("hotlinks each photo as a 3:2 1920 px WebP with AVIF and WebP 960/1920 variants", () => {
    for (const item of items) {
      for (const image of item.media.images) {
        const url = new URL(image.url);
        expect(url.host).toBe("images.unsplash.com");
        expect(url.pathname).toMatch(/^\/photo-/);
        expect(url.searchParams.get("ixid")).toBeTruthy();
        expect(url.searchParams.get("fm")).toBe("webp");
        expect([image.width, image.height]).toEqual([1920, 1280]);
        expect(image.variants.map((v) => `${v.type} ${v.width}`)).toEqual([
          "image/avif 960",
          "image/avif 1920",
          "image/webp 960",
          "image/webp 1920",
        ]);
        for (const variant of image.variants) {
          const v = new URL(variant.url);
          expect(v.pathname).toBe(url.pathname);
          expect(v.searchParams.get("ixid")).toBe(url.searchParams.get("ixid"));
          expect(v.searchParams.get("fm")).toBe(variant.type.slice("image/".length));
          expect(Number(v.searchParams.get("w")) * 2).toBe(Number(v.searchParams.get("h")) * 3);
        }
      }
    }
  });

  it("credits every photo to its photographer on Unsplash, with the referral parameters", () => {
    for (const item of items) {
      for (const image of item.media.images) {
        expect(image.credit?.sourceName).toBe("Unsplash");
        expect(image.credit?.sourceUrl).toBe(`https://unsplash.com/?${UTM}`);
        expect(image.credit?.authorName).toBeTruthy();
        expect(image.credit?.authorUrl).toMatch(
          new RegExp(`^https://unsplash\\.com/@[A-Za-z0-9_.-]+\\?${UTM}$`),
        );
        expect(image.alt.length).toBeGreaterThan(20);
      }
    }
  });

  it("keeps clips and posters within budget and credits Coverr", async () => {
    for (const item of items) {
      const video = item.media.video;
      if (video === null) continue;
      const file = (url: string) => path.join(here, MEDIA_DIR, url.split("/").at(-1) ?? "");
      expect((await stat(file(video.url))).size).toBeLessThanOrEqual(MEDIA_BUDGETS.clipMaxBytes);
      expect((await stat(file(video.posterUrl))).size).toBeLessThanOrEqual(
        MEDIA_BUDGETS.posterMaxBytes,
      );
      const avif = file(video.posterUrl).replace(/\.webp$/, ".avif");
      expect((await stat(avif)).size).toBeLessThanOrEqual(MEDIA_BUDGETS.posterMaxBytes);
      expect(video.durationSec).toBeGreaterThanOrEqual(MEDIA_BUDGETS.clipMinSec);
      expect(video.durationSec).toBeLessThanOrEqual(MEDIA_BUDGETS.clipMaxSec);
      expect(video.credit?.sourceName).toBe("Coverr");
      expect(video.credit?.sourceUrl).toMatch(/^https:\/\/coverr\.co\/videos\/[a-z0-9-]+$/);
    }
  });

  it("records provenance: a clip manifest entry per clip and a credit entry per photo", async () => {
    const clips = ClipManifest.parse(await readJson(CLIP_MANIFEST_FILE)).clips;
    expect(clips.map((c) => c.listing).sort()).toEqual([
      "decatur-modern-farmhouse",
      "midtown-two-bedroom-apartment",
    ]);
    expect(clips.every((c) => c.source.provider === "coverr")).toBe(true);
    const photos = CreditManifest.parse(await readJson(CREDIT_MANIFEST_FILE)).photos;
    expect(photos).toHaveLength(74);
    expect(new Set(photos.map((p) => p.id)).size).toBe(74);
  });
});
