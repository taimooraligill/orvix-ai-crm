import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CACHE, REPO } from "./versions";

/**
 * `pnpm --filter @orvix-ai-crm/e2e run photos`: fetches the listings' photos once, for the contact
 * sheet on this laptop. They're never committed or uploaded, since Unsplash asks for its own
 * addresses (ADR-0024). `mocks/image-cache.ts` reads the list. Files that are here already stay.
 */

interface Catalog {
  readonly items: readonly {
    readonly media?: {
      readonly images?: readonly {
        readonly variants?: readonly { readonly url: string; readonly type: string }[];
      }[];
    };
  }[];
}

const to = join(CACHE, "photos");
mkdirSync(to, { recursive: true });
// Every browser we draw with takes the AVIF.
const urls = new Set(
  readdirSync(join(REPO, "verticals")).flatMap((vertical) => {
    const file = join(REPO, "verticals", vertical, "seed/catalog.json");
    if (!existsSync(file)) return [];
    const { items } = JSON.parse(readFileSync(file, "utf8")) as Catalog;
    return items
      .flatMap((item) => item.media?.images ?? [])
      .flatMap((image) => image.variants ?? [])
      .filter(({ type, url }) => type === "image/avif" && url.startsWith("https://images.unsplash"))
      .map(({ url }) => url);
  }),
);
const isAvif = (file: Buffer) => file.subarray(4, 12).toString("latin1") === "ftypavif";

const list: Record<string, string> = {};
let fetched = 0;
for (const url of urls) {
  const name = `${createHash("sha1").update(url).digest("hex")}.avif`;
  const file = join(to, name);
  if (!existsSync(file) || !isAvif(readFileSync(file))) {
    const response = await fetch(url, { signal: AbortSignal.timeout(20_000) });
    const photo = Buffer.from(await response.arrayBuffer());
    if (!response.ok || !isAvif(photo)) {
      console.error(`Not fetched (${response.status}): ${url}`);
      process.exitCode = 1;
      continue;
    }
    writeFileSync(file, photo);
    fetched++;
  }
  list[url] = name;
}
writeFileSync(join(to, "manifest.json"), JSON.stringify(list));
console.log(`${urls.size} photos, ${fetched} fetched now: ${to}`);
