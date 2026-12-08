import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { MediaImage, MediaVideo } from "@orvix-ai-crm/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { ValidationReport } from "./load";
import {
  ClipSource,
  checkMedia,
  clipOutputNames,
  isGeneratedFor,
  MEDIA_BUDGETS,
  type MediaListing,
} from "./media";

const TEMP_PREFIX = "orvix-media-test-";
const KEY = "fx-media";
const UTM = "utm_source=orvix_ai_crm&utm_medium=referral";
let root: string;
let n = 0;

beforeAll(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), TEMP_PREFIX));
});

afterAll(async () => {
  // Only ever removes the folder this suite created.
  if (path.basename(root).startsWith(TEMP_PREFIX)) await rm(root, { recursive: true, force: true });
});

const photo = (id: string): MediaImage => {
  const base = `https://images.unsplash.com/photo-${id}?ixid=abc123&ixlib=rb-4.1.0`;
  return {
    url: `${base}&w=1920&h=1280&fit=crop&fm=webp&q=70`,
    alt: "Front of a brick house with a porch",
    width: 1920,
    height: 1280,
    variants: [
      { url: `${base}&w=960&h=640&fit=crop&fm=avif&q=50`, width: 960, type: "image/avif" },
    ],
    credit: {
      authorName: "Jo Doe",
      authorUrl: `https://unsplash.com/@jodoe?${UTM}`,
      sourceName: "Unsplash",
      sourceUrl: `https://unsplash.com/?${UTM}`,
    },
  };
};

const clipVideo = (): MediaVideo => ({
  url: `/media/${KEY}/house-0123456789.mp4`,
  posterUrl: `/media/${KEY}/house-poster-abcdef0123.webp`,
  alt: "Walkthrough of a sunlit room",
  durationSec: 12,
  credit: {
    authorName: null,
    authorUrl: null,
    sourceName: "Coverr",
    sourceUrl: "https://coverr.co/videos/room",
  },
});

const clipEntry = () => ({
  listing: "house",
  source: {
    provider: "coverr",
    id: "abcDEF123",
    pageUrl: "https://coverr.co/videos/room",
    original: "coverr/abcDEF123.mp4",
    sha256: "0".repeat(64),
    downloadStatRecordedAt: "2026-12-08",
  },
  trim: { startSec: 0.5, durationSec: 12 },
  posterAtSec: 6,
  alt: "Walkthrough of a sunlit room",
  credit: clipVideo().credit,
  crf: 23,
});

const creditEntry = (listing: string, id: string) => ({
  listing,
  provider: "unsplash",
  id: `ID${id}xx`,
  imagePath: `/photo-${id}`,
  pageUrl: `https://unsplash.com/photos/ID${id}xx?${UTM}`,
  authorName: "Jo Doe",
  authorUrl: `https://unsplash.com/@jodoe?${UTM}`,
  downloadTrackedAt: "2026-12-08",
});

interface Setup {
  house: MediaListing;
  flat: MediaListing;
  /** The house's cover, the flat's cover and the house's clip, for one-rule mutations. */
  houseImage: MediaImage;
  flatImage: MediaImage;
  video: MediaVideo;
  files: Record<string, number>;
  clips: { clips: ReturnType<typeof clipEntry>[] };
  credits: { photos: ReturnType<typeof creditEntry>[] } | undefined;
}

const valid = (): Setup => {
  const houseImage = photo("1-a");
  const flatImage = photo("2-b");
  const video = clipVideo();
  return {
    house: { key: "house", featured: true, media: { images: [houseImage], video } },
    flat: { key: "flat", featured: false, media: { images: [flatImage], video: null } },
    houseImage,
    flatImage,
    video,
    files: {
      "house-0123456789.mp4": 1000,
      "house-poster-abcdef0123.webp": 500,
      "house-poster-abcdef0123.avif": 300,
    },
    clips: { clips: [clipEntry()] },
    credits: { photos: [creditEntry("house", "1-a"), creditEntry("flat", "2-b")] },
  };
};

async function check(setup: Setup): Promise<string[]> {
  const dir = path.join(root, `v${n++}`);
  await mkdir(path.join(dir, "media"), { recursive: true });
  for (const [file, bytes] of Object.entries(setup.files)) {
    await writeFile(path.join(dir, "media", file), Buffer.alloc(bytes));
  }
  await writeFile(path.join(dir, "media/clips.json"), JSON.stringify(setup.clips));
  if (setup.credits !== undefined) {
    await writeFile(path.join(dir, "media/credits.json"), JSON.stringify(setup.credits));
  }
  const report: ValidationReport = { target: KEY, errors: [], warnings: [] };
  await checkMedia(dir, KEY, [setup.house, setup.flat], report);
  return report.errors;
}

/** Each case breaks one rule of a valid setup and names the error it must produce. */
const CASES: [string, (s: Setup) => void, RegExp][] = [
  [
    "a host outside the allowlist",
    (s) => {
      s.houseImage.url = "https://example.com/photo-1-a.webp";
    },
    /example\.com is not an allowed image host/,
  ],
  [
    "an Unsplash URL without ixid",
    (s) => {
      s.houseImage.url = s.houseImage.url.replace("ixid=abc123&", "");
    },
    /must keep the API's ixid parameter/,
  ],
  [
    "an image without its size",
    (s) => {
      s.flatImage.width = null;
    },
    /needs its intrinsic size/,
  ],
  [
    "a hotlinked photo without credit",
    (s) => {
      s.flatImage.credit = null;
    },
    /hotlinked photos need a credit/,
  ],
  [
    "a variant of a different photo",
    (s) => {
      s.houseImage.variants = [
        {
          url: "https://images.unsplash.com/photo-9-z?ixid=abc&w=960",
          width: 960,
          type: "image/avif",
        },
      ];
    },
    /rendition of the same photo/,
  ],
  [
    "the same photo in two listings",
    (s) => {
      s.flat.media.images.push(photo("1-a"));
    },
    /already used by "house"/,
  ],
  [
    "a clip on a listing that isn't featured",
    (s) => {
      s.house.featured = false;
    },
    /only featured listings carry a walkthrough clip/,
  ],
  [
    "a clip over the byte budget",
    (s) => {
      s.files["house-0123456789.mp4"] = MEDIA_BUDGETS.clipMaxBytes + 1;
    },
    /house-0123456789\.mp4 is \d+ bytes; the budget is/,
  ],
  [
    "a poster over the byte budget",
    (s) => {
      s.files["house-poster-abcdef0123.avif"] = MEDIA_BUDGETS.posterMaxBytes + 1;
    },
    /house-poster-abcdef0123\.avif is \d+ bytes/,
  ],
  [
    "a missing clip file",
    (s) => {
      delete s.files["house-0123456789.mp4"];
    },
    /media\/house-0123456789\.mp4 not found/,
  ],
  [
    "a local file outside /media/<key>/",
    (s) => {
      s.video.posterUrl = "/media/other/poster.webp";
    },
    /local media must be a file served at \/media\/fx-media\//,
  ],
  [
    "a clip longer than 12 s",
    (s) => {
      s.video.durationSec = 13;
    },
    /durationSec: must be 10–12 s/,
  ],
  [
    "an orphaned media file",
    (s) => {
      s.files["old-0123456789.mp4"] = 10;
    },
    /media\/old-0123456789\.mp4: not referenced by the catalog/,
  ],
  [
    "a clip manifest that disagrees with the catalog",
    (s) => {
      s.clips = { clips: [{ ...clipEntry(), alt: "Something else entirely" }] };
    },
    /alt differs from the catalog/,
  ],
  [
    "a clip with no manifest entry",
    (s) => {
      s.clips = { clips: [] };
    },
    /house has a clip with no manifest entry/,
  ],
  [
    "a photo missing from the credit manifest",
    (s) => {
      s.credits?.photos.pop();
    },
    /\/photo-2-b \(flat\): no manifest entry/,
  ],
  [
    "a credit manifest entry no listing uses",
    (s) => {
      s.credits?.photos.push(creditEntry("flat", "3-c"));
    },
    /\/photo-3-c is not used by any listing/,
  ],
  [
    "a catalog credit that differs from the manifest",
    (s) => {
      s.flatImage.credit = {
        ...photo("2-b").credit,
        authorName: "Someone Else",
      } as MediaImage["credit"];
    },
    /catalog credit differs from the manifest/,
  ],
  [
    "no credit manifest for hotlinked photos",
    (s) => {
      s.credits = undefined;
    },
    /credits\.json: missing/,
  ],
];

describe("checkMedia", () => {
  it("accepts a valid setup", async () => {
    expect(await check(valid())).toEqual([]);
  });

  it.each(CASES)("rejects %s", async (_name, mutate, expected) => {
    const setup = valid();
    mutate(setup);
    const errors = await check(setup);
    expect(
      errors.some((e) => expected.test(e)),
      errors.join("\n"),
    ).toBe(true);
  });

  it("accepts a featured listing without a clip (photo-only flagships are allowed)", async () => {
    const setup = valid();
    setup.house.media.video = null;
    setup.files = {};
    setup.clips = { clips: [] };
    expect(await check(setup)).toEqual([]);
  });
});

describe("ClipSource", () => {
  it("accepts a 12 s clip with a mid-clip poster", () => {
    expect(ClipSource.safeParse(clipEntry()).success).toBe(true);
  });

  it.each([
    ["a 9 s trim", { trim: { startSec: 0, durationSec: 9 } }, "trim.durationSec"],
    ["a 13 s trim", { trim: { startSec: 0, durationSec: 13 } }, "trim.durationSec"],
    ["a first-frame poster", { posterAtSec: 0 }, "posterAtSec"],
    ["a last-quarter poster", { posterAtSec: 10 }, "posterAtSec"],
    [
      "a non-hex digest",
      { source: { ...clipEntry().source, sha256: "x".repeat(64) } },
      "source.sha256",
    ],
  ])("rejects %s", (_name, patch, at) => {
    const result = ClipSource.safeParse({ ...clipEntry(), ...patch });
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((i) => i.path.join("."))).toContain(at);
  });
});

describe("output names", () => {
  it("hash the MP4 and the poster separately", () => {
    expect(clipOutputNames("house", "a".repeat(64), "b".repeat(64))).toEqual({
      video: "house-aaaaaaaaaa.mp4",
      posterWebp: "house-poster-bbbbbbbbbb.webp",
      posterAvif: "house-poster-bbbbbbbbbb.avif",
    });
  });

  it("match only the listing's own generated files", () => {
    expect(isGeneratedFor("house", "house-aaaaaaaaaa.mp4")).toBe(true);
    expect(isGeneratedFor("house", "house-poster-bbbbbbbbbb.avif")).toBe(true);
    // A listing whose key extends another's is never swept up with it.
    expect(isGeneratedFor("house", "house-big-aaaaaaaaaa.mp4")).toBe(false);
    expect(isGeneratedFor("house", "house-aaaaaaaaaa.mov")).toBe(false);
    expect(isGeneratedFor("house", "clips.json")).toBe(false);
  });
});
