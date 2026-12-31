import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { stripVTControlCharacters } from "node:util";
import { test as base, expect, type Page } from "@playwright/test";
import { accessibility } from "../src/accessibility";
import { TOUCH_BELOW } from "../src/browser";
import { Painter } from "../src/draw";
import { fileOf, type Picture } from "../src/pictures";
import { readPlan } from "../src/plan";
import { tapAreas } from "../src/tap-areas";
import type { Difference, Result } from "../src/verdict";

/**
 * Every picture of the new version against the approved one, by two rules together (ADR-0024 §6). A
 * picture that differs is drawn again in both versions and counts only if it differs again. What a
 * difference means is `verdict.ts`'s business: a test here fails only when nothing could be drawn.
 */

const plan = readPlan();
const inBoth = new Set(plan.inBoth);
const folder = (name: string) => {
  const path = join(plan.folder, name);
  mkdirSync(path, { recursive: true });
  return path;
};
const [before, after, again, results] = ["before", "after", "again", "results"].map(folder) as [
  string,
  string,
  string,
  string,
];

const test = base.extend<object, { painters: { now: Painter; before: Painter | null } }>({
  painters: [
    async ({ browser }, use) => {
      const now = new Painter(browser, plan.now, plan.standIns);
      const old = plan.before ? new Painter(browser, plan.before, plan.standIns) : null;
      await use({ now, before: old });
      await now.close();
      await old?.close();
    },
    { scope: "worker" },
  ],
});

/** In one go, so a run that's stopped halfway never leaves half a picture among the kept ones. */
function keep(file: string, png: Buffer): void {
  if (!plan.kept) return;
  const half = join(plan.kept, `.${process.pid}-${file}`);
  writeFileSync(half, png);
  renameSync(half, join(plan.kept, file));
}

/** How many pixels Playwright's own comparison counts; `-1` when the sizes differ. */
function count(png: Buffer, name: string, threshold: number, maxDiffPixels: number) {
  try {
    expect(png).toMatchSnapshot([name], { threshold, maxDiffPixels });
    return { pixels: 0, says: "" };
  } catch (error) {
    const says = stripVTControlCharacters(String((error as Error).message));
    const pixels = /([\d,]+) pixels \(/.exec(says)?.[1]?.replaceAll(",", "");
    const sizes = /Expected an image/.test(says);
    if (pixels === undefined && !sizes) throw new Error(`the comparison itself failed: ${says}`);
    return { pixels: pixels ? Number(pixels) : -1, says };
  }
}

/** The picture against the file of the same name in `before`, which `snapshotPathTemplate` finds. */
function differs(png: Buffer, name: string): Difference | null {
  if (readFileSync(join(before, name)).equals(png)) return null;
  const strong = count(png, name, 0.1, 0);
  const faint = count(png, name, 0.01, 40);
  if (strong.pixels === 0 && faint.pixels === 0) return null;
  const size = /Expected an image (\d+)px by (\d+)px, received (\d+)px by (\d+)px/.exec(
    strong.says,
  );
  return {
    strong: strong.pixels,
    faint: faint.pixels,
    ...(size ? { size: `${size[1]}×${size[2]} px became ${size[3]}×${size[4]}` } : {}),
  };
}

/** Our own design pages show every control at every size; nobody taps there. */
const isTapped = ({ page, width, theme }: Picture) =>
  page !== "design" && width < TOUCH_BELOW && theme === "dark";

/** The page's own checks, on the page the picture was taken of. */
const looks = (picture: Picture) => async (page: Page) => [
  ...(await accessibility(page, picture.theme)),
  ...(isTapped(picture) ? await tapAreas(page) : []),
];

for (const picture of plan.pictures) {
  test(picture.id, async ({ painters }) => {
    const start = Date.now();
    const file = fileOf(picture.id);
    const save = (result: Omit<Result, "id" | "ms">) => {
      const all: Result = { id: picture.id, ms: Date.now() - start, ...result };
      writeFileSync(join(results, `${file}.json`), JSON.stringify(all));
    };
    const stuck: string[] = [];
    try {
      const known = plan.kept ? join(plan.kept, file) : null;
      const has = painters.before !== null && inBoth.has(picture.id);
      if (has && known && existsSync(known)) copyFileSync(known, join(before, file));
      else if (has && painters.before) {
        const drawn = await painters.before.draw(picture);
        stuck.push(...drawn.stuck);
        writeFileSync(join(before, file), drawn.png);
        keep(file, drawn.png);
      }
      const then = plan.checks && picture.screen === 1 ? looks(picture) : undefined;
      const now = await painters.now.draw(picture, then);
      stuck.push(...now.stuck);
      writeFileSync(join(after, file), now.png);
      if (!has || !painters.before) {
        const status = painters.before ? "new" : "same";
        save({ status, difference: null, redrawn: null, stuck, problems: now.problems });
        return;
      }
      const first = differs(now.png, file);
      let difference: Difference | null = null;
      if (first) {
        // Both once more: the browser draws a rounded corner a little differently now and then.
        const old = await painters.before.draw(picture);
        const next = await painters.now.draw(picture);
        stuck.push(...old.stuck, ...next.stuck);
        copyFileSync(join(before, file), join(again, `first-before~${file}`));
        copyFileSync(join(after, file), join(again, `first-after~${file}`));
        writeFileSync(join(before, file), old.png);
        writeFileSync(join(after, file), next.png);
        difference = differs(next.png, file);
        // The kept one was the odd one out: otherwise every later run would draw it again.
        if (!difference) keep(file, old.png);
      }
      const status = difference ? "changed" : "same";
      save({ status, difference, redrawn: first, stuck, problems: now.problems });
    } catch (error) {
      const why = String(error instanceof Error ? error.message : error);
      const rest = { difference: null, redrawn: null, problems: [] };
      save({ status: "failed", stuck: [...stuck, why], ...rest });
      throw error;
    }
  });
}
