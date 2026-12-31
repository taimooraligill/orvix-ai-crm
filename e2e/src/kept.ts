import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { CACHE } from "./versions";

/**
 * The approved pictures the laptop keeps (ADR-0024). Their folder is named after everything that
 * decides what a picture looks like, so a change of any of it starts an empty one.
 */

/** The files that decide how a picture is drawn. */
export const DRAWING = ["browser.ts", "draw.ts", "pictures.ts", "server.ts"] as const;
const KEPT = join(CACHE, "approved");

export interface DrawnWith {
  readonly commit: string;
  /** Name and version, as the browser itself says, and Playwright's. */
  readonly browser: string;
  readonly fonts: string;
  /** `stand-ins`, or the list of local photos. */
  readonly photos: string;
  readonly drawing: readonly string[];
}

export function nameOf(drawn: DrawnWith): string {
  const hash = createHash("sha256");
  for (const part of [drawn.commit, drawn.browser, drawn.fonts, drawn.photos, ...drawn.drawing]) {
    hash.update(`${part.length}:${part}`);
  }
  return `${drawn.commit.slice(0, 12)}-${hash.digest("hex").slice(0, 12)}`;
}

export const drawingFiles = (): string[] =>
  DRAWING.map((file) => readFileSync(join(import.meta.dirname, file), "utf8"));

/** The folder for these pictures, and how many it has already. Keeps the last two sets. */
export function keptSet(drawn: DrawnWith): { folder: string; pictures: number } {
  const name = nameOf(drawn);
  const folder = join(KEPT, name);
  mkdirSync(folder, { recursive: true });
  const others = readdirSync(KEPT)
    .filter((other) => /^[0-9a-f]{12}-[0-9a-f]{12}$/.test(other) && other !== name)
    .map((other) => join(KEPT, other))
    .sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs);
  for (const old of others.slice(1)) if (existsSync(old)) rmSync(old, { recursive: true });
  return { folder, pictures: readdirSync(folder).length };
}
