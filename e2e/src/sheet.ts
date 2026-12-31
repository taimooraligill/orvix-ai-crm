import {
  cpSync,
  existsSync,
  linkSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { TOUCH_BELOW } from "./browser";
import { fileOf, type Picture } from "./pictures";
import { inWords, type Report, type Result } from "./verdict";
import { CACHE, REPO } from "./versions";

/**
 * `pnpm preview:sheet`: the pictures of a run on one page, for the owner's eyes (ADR-0024 §9). It
 * stays on the laptop: `e2e/.sheet` is ignored by git, and the page asks for nothing from outside.
 *
 *   --run=<folder>   another run than the last one
 */

const { values: args } = parseArgs({ options: { run: { type: "string" } } });
const lastFile = join(CACHE, "runs/last.txt");
const run = args.run ?? (existsSync(lastFile) ? readFileSync(lastFile, "utf8").trim() : "");
if (!run || !existsSync(join(run, "verdict.json"))) {
  throw new Error("There is no run to show. Start with `pnpm e2e:visual`.");
}
const read = <T>(name: string) => JSON.parse(readFileSync(join(run, name), "utf8")) as T;
const { all, approved } = read<{ all: Picture[]; approved: string }>("list.json");
const verdict = read<Report>("verdict.json");
const results = new Map(verdict.results.map((result) => [result.id, result]));

const to = join(REPO, "e2e/.sheet");
rmSync(to, { recursive: true, force: true });
/** A second name for the same file; a copy where the disk is another one. */
const put = (from: string, name: string) => {
  try {
    linkSync(from, join(to, name));
  } catch {
    cpSync(from, join(to, name));
  }
};
for (const folder of ["now", "before"]) mkdirSync(join(to, folder), { recursive: true });

/** Why somebody should look at it. Everything else is as it was approved. */
function eyes(picture: Picture, result: Result): string | null {
  if (result.problems.length > 0) return result.problems.join("; ");
  if (result.status === "changed" && result.difference) {
    return `Changed: ${inWords(result.difference)}`;
  }
  if (result.status === "new") return "New: the approved version doesn't have it";
  if (result.status === "failed") return "Couldn't be drawn";
  return picture.main && picture.theme === "dark" ? "A main page" : null;
}

const pictures = all.flatMap((picture) => {
  const result = results.get(picture.id);
  if (!result) return [];
  const file = fileOf(picture.id);
  const has = (folder: string) => existsSync(join(run, folder, file));
  if (has("after")) put(join(run, "after", file), `now/${file}`);
  const changed = result.status === "changed" && has("before");
  if (changed) put(join(run, "before", file), `before/${file}`);
  const { id, name, page, title, main, address, width, theme } = picture;
  return [
    {
      id,
      name,
      page,
      title: picture.screen === 2 ? `${title}, second screen` : title,
      main,
      address,
      width,
      theme,
      file: has("after") ? encodeURIComponent(file) : null,
      changed,
      eyes: eyes(picture, result),
    },
  ];
});

/** What nobody has to look for by eye, and what only an eye can see. */
function covers() {
  const { same, changed, new: added, failed } = verdict.counts;
  const drawn = all.filter(({ id }) => results.has(id));
  const dark = drawn.filter(({ theme, screen }) => theme === "dark" && screen === 1);
  const touch = dark.filter(({ width, page }) => width < TOUCH_BELOW && page !== "design");
  const { checks, showings, text } = verdict.looked;
  const found = (kind: string) =>
    verdict.results.flatMap((one) => one.problems.filter((says) => says.startsWith(kind))).length;
  const yes = [
    `${drawn.length} pictures compared with ${approved.slice(0, 7)}: ${same} the same, ${changed} changed, ${added} new, ${failed} not drawn.`,
    `Accessibility (axe) on ${dark.length} pages, and colour contrast again in light: ${found("axe")} serious findings.`,
    `Room for a finger (44 px) around every control on ${touch.length} phone and tablet pages: ${found("tap area")} too small.`,
    ...(text
      ? [
          `Larger text on ${text} pages and sizes, for anything cut or overlapping: ${verdict.waiting.length} known and waiting for you; anything new is listed below.`,
        ]
      : []),
    ...(checks
      ? [
          `${checks} checks of malformed links, the notice about personal data, and ${showings} showings in the calendar.`,
        ]
      : []),
  ];
  const no = [
    "Whether it looks good. The checks only know whether it's the same.",
    "Movement, and Safari and Firefox: step 1.14c.",
    "How it feels to use. The full review is step 1.16.",
  ];
  return { yes, no };
}

const summary = readFileSync(join(run, "summary.txt"), "utf8");
const data = JSON.stringify({ run, pictures, summary, covers: covers() }).replaceAll(
  "<",
  "\\u003c",
);
const template = readFileSync(join(import.meta.dirname, "sheet.html"), "utf8");
writeFileSync(
  join(to, "index.html"),
  template.replace("/* data */ null", () => data),
);
const toLook = pictures.filter((one) => one.eyes !== null).length;
console.log(`${pictures.length} pictures, ${toLook} marked for you: ${join(to, "index.html")}`);
console.log(`${readdirSync(join(to, "before")).length} of them with a picture from before.`);
