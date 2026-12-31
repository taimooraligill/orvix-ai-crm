import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { loadavg, networkInterfaces } from "node:os";
import { join } from "node:path";
import { parseArgs, stripVTControlCharacters } from "node:util";
import { chromium } from "@playwright/test";
import { checkApproved, readApproved } from "./approved";
import { CHROMIUM } from "./browser";
import { drawingFiles, keptSet } from "./kept";
import { fileOf, picturesOf } from "./pictures";
import type { RunPlan } from "./plan";
import { serve } from "./server";
import { judge, matches, type Report, type Result, type Verdict } from "./verdict";
import { CACHE, clearOld, commitOf, fontsHere, prepare, REPO } from "./versions";

/**
 * `pnpm e2e:visual`: builds the approved version and the new one, draws both, compares them, and runs
 * the checks that look at pages (ADR-0024). Nothing in `pnpm verify` starts this.
 *
 *   --only="catalog/*"     only these pictures, and no other checks; more patterns after a comma
 *   --share=2/4            one machine's part of the pictures
 *   --parts=pictures,text  only these parts; all of them otherwise
 *   --sweep                also the showings at every eighth width
 *   --approved=, --new=    other commits than `approved.json`'s and the working tree
 */

const PARTS = ["pictures", "checks", "text"] as const;
const { values: args } = parseArgs({
  options: {
    only: { type: "string" },
    share: { type: "string" },
    parts: { type: "string" },
    sweep: { type: "boolean", default: false },
    approved: { type: "string" },
    new: { type: "string" },
  },
});
const CI = Boolean(process.env.CI);
/** The laptop's copies of the listings' photos; without them, and in CI, plain stand-ins. */
const PHOTOS = join(CACHE, "photos");
/** Whole runs, and parts of one, whose pictures stay. The results and logs of every run do. */
const RUNS_WITH_PICTURES = 3;
const RUNS = join(CACHE, "runs");

const start = Date.now();
const clock = (ms: number) =>
  `${Math.floor(ms / 60_000)}:${String(Math.round((ms % 60_000) / 1000)).padStart(2, "0")} min`;
const partly = args.only !== undefined || args.share !== undefined || args.parts !== undefined;
const folder = join(
  RUNS,
  new Date(start).toISOString().slice(0, 19).replaceAll(":", "-") + (partly ? "-part" : ""),
);
mkdirSync(folder, { recursive: true });
const said: string[] = [];
const say = (line: string) => {
  said.push(line);
  console.log(line);
};

/** A slow or a lost network has spoilt runs before: each part says how the machine was. */
const machine = () => {
  const online = Object.values(networkInterfaces())
    .flat()
    .some((net) => net && !net.internal);
  return `load ${loadavg()[0]?.toFixed(1)}, network ${online ? "up" : "down"}`;
};

const share = args.share ? /^(\d+)\/(\d+)$/.exec(args.share) : null;
if (args.share && !share) throw new Error("--share looks like 2/4.");
const [part, of] = share ? [Number(share[1]), Number(share[2])] : [1, 1];
const wanted = args.parts?.split(",") ?? (args.only ? ["pictures"] : [...PARTS]);
const unknown = wanted.find((name) => !PARTS.some((known) => known === name));
if (unknown) throw new Error(`There is no part called ${unknown}: ${PARTS.join(", ")}.`);

const problems: string[] = [];
const file = readApproved();
const approvedCommit = commitOf(args.approved ?? file.commit);
const answer = args.approved ? null : await checkApproved(approvedCommit);
if (answer?.is === "refused") problems.push(`The approved commit is refused: ${answer.why}.`);
if (answer?.is === "not checked")
  say(`The approved commit's own job: not checked (${answer.why}).`);
if (answer?.is === "not checked" && CI) problems.push("The approved commit wasn't checked.");
if (answer?.is === "green") say("The approved commit's own job was green.");
if (answer?.is === "first")
  say("The approved commit is the first: approved by hand, without a job.");

const drawing = wanted.includes("pictures");
const [before, now] = await Promise.all([
  drawing ? prepare(approvedCommit, say) : null,
  prepare(args.new ? commitOf(args.new) : null, say),
]);
clearOld([before?.id ?? "", now.id]);

const photos = !CI && existsSync(join(PHOTOS, "manifest.json")) ? PHOTOS : null;
const [siteBefore, siteNow] = await Promise.all([
  before ? serve(before.client, photos) : null,
  serve(now.client, photos),
]);

const browser = await chromium.launch(CHROMIUM);
// Playwright takes the pictures, so its own version counts too.
const { version: playwright } = createRequire(import.meta.url)("@playwright/test/package.json");
const browserName = `chromium ${browser.version()} with Playwright ${playwright}`;
await browser.close();

const all = picturesOf(now.entries);
const allBefore = before ? picturesOf(before.entries) : [];
const ids = { before: allBefore.map(({ id }) => id), after: all.map(({ id }) => id) };
const only = args.only?.split(",");
const chosen = all.filter(
  ({ id }, i) =>
    (only === undefined || only.some((pattern) => matches(pattern, id))) && i % of === part - 1,
);
const kept =
  before && !CI
    ? keptSet({
        commit: before.id,
        browser: browserName,
        fonts: await fontsHere(),
        photos: photos ? readFileSync(join(photos, "manifest.json"), "utf8") : "stand-ins",
        drawing: drawingFiles(),
      })
    : null;
if (kept) say(`${kept.pictures} approved pictures are kept from before (${kept.folder}).`);
say(
  `${browserName}, ${photos ? "local photos" : "stand-ins for photos"}, ${machine()}; ready after ${clock(Date.now() - start)}`,
);

const inBoth = new Set(ids.before);
const plan: RunPlan = {
  folder,
  now: siteNow.origin,
  before: siteBefore?.origin ?? null,
  standIns: photos === null,
  kept: kept?.folder ?? null,
  pictures: drawing ? chosen : [],
  inBoth: ids.after.filter((id) => inBoth.has(id)),
  checks: true,
};
writeFileSync(join(folder, "plan.json"), JSON.stringify(plan));
writeFileSync(
  join(folder, "list.json"),
  JSON.stringify({ all, approved: approvedCommit, new: now.id }),
);

interface Suite {
  readonly suites?: readonly Suite[];
  readonly specs?: readonly {
    readonly title: string;
    /** One for each project: those that share a file and a title are one entry in the report. */
    readonly tests: readonly {
      readonly projectName: string;
      readonly status: "expected" | "unexpected" | "flaky" | "skipped";
      readonly annotations: readonly { type: string; description?: string }[];
      readonly results: readonly { readonly errors?: readonly { message?: string }[] }[];
    }[];
  }[];
}
const specsOf = (suite: Suite): NonNullable<Suite["specs"]>[number][] => [
  ...(suite.specs ?? []),
  ...(suite.suites ?? []).flatMap(specsOf),
];

/**
 * Runs some of Playwright's projects; gives back the tests that failed, in one line each. `against` is
 * the run's folder that pictures are looked up in.
 */
async function play(name: string, projects: readonly string[], against = "before") {
  const from = Date.now();
  const report = join(folder, `${name}.json`);
  const child = spawn(
    process.execPath,
    [
      join(REPO, "e2e/node_modules/@playwright/test/cli.js"),
      "test",
      ...projects.map((project) => `--project=${project}`),
    ],
    {
      cwd: join(REPO, "e2e"),
      env: {
        ...process.env,
        ORVIX_RUN: join(folder, "plan.json"),
        ORVIX_BEFORE: join(folder, against),
        ORVIX_OUT: join(folder, "output", name),
        ORVIX_REPORT: report,
      },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  const log: Buffer[] = [];
  child.stdout.on("data", (chunk) => log.push(chunk));
  child.stderr.on("data", (chunk) => log.push(chunk));
  const code = await new Promise((done) => child.on("close", done));
  writeFileSync(join(folder, `${name}.log`), Buffer.concat(log));
  if (!existsSync(report)) {
    throw new Error(`${name} never ran (${code}):\n${Buffer.concat(log).toString().slice(-2000)}`);
  }
  const { suites, errors } = JSON.parse(readFileSync(report, "utf8")) as Suite & {
    errors: { message: string }[];
  };
  const specs = specsOf({ suites: suites ?? [] });
  const tests = specs.flatMap(({ title, tests }) => tests.map((test) => ({ title, ...test })));
  // `spec.ok` is the first project's only.
  const failed = tests.flatMap(({ title, projectName, status, results }) => {
    if (status === "expected") return [];
    const message = results.at(-1)?.errors?.[0]?.message ?? status;
    const what = stripVTControlCharacters(message).replace(/\s+/g, " ").slice(0, 400);
    return [`${title}${projects.length > 1 ? ` (${projectName})` : ""}: ${what}`];
  });
  failed.push(...errors.map(({ message }) => stripVTControlCharacters(message).slice(0, 400)));
  // Silence isn't success: a part that never ran, or ended badly without naming a test, is a problem.
  if (tests.length === 0) failed.push(`${name}: no test ran`);
  if (code !== 0 && failed.length === 0) failed.push(`${name}: Playwright ended with ${code}`);
  const took = Date.now() - from;
  say(`${name}: ${tests.length} in ${clock(took)}, ${failed.length} failed; ${machine()}`);
  return { failed, tests, took };
}

/** Found before, and waiting for the owner. Not a failure, and never silent. */
const waiting: string[] = [];
const times: Record<string, number> = {};
/** How many pages the other parts looked at, for the sheet. */
const looked: Partial<Record<"checks" | "showings" | "text", number>> = {};
let verdict: Verdict | null = null;
const results: Result[] = [];
if (drawing) {
  const { failed, took } = await play("pictures", ["pictures"]);
  times.pictures = took;
  for (const { id } of chosen) {
    const path = join(folder, "results", `${fileOf(id)}.json`);
    if (existsSync(path)) results.push(JSON.parse(readFileSync(path, "utf8")) as Result);
    else problems.push(`${id}: no result (${failed.find((line) => line.startsWith(id)) ?? "?"})`);
  }
  // What isn't about one picture: those have a result that says so.
  problems.push(...failed.filter((line) => !chosen.some(({ id }) => line.startsWith(`${id}:`))));
  const lists = args.approved ? { ...file, changed: [], new: [], gone: [] } : file;
  verdict = judge(results, lists, ids);
  if (args.only) say(`Only ${args.only}: ${chosen.length} of ${all.length} pictures.`);
  problems.push(...verdict.problems);
  const { same, changed, new: added, failed: stuck } = verdict.counts;
  say(`${same} the same, ${changed} changed, ${added} new, ${stuck} not drawn`);
  const tries = results.reduce((sum, { stuck: tried }) => sum + tried.length, 0);
  say(`${results.filter(({ redrawn }) => redrawn).length} drawn again, ${tries} tries got stuck`);
  for (const note of verdict.notes) say(`  note: ${note}`);
  // One machine's share has only some pictures of a state.
  if (!args.share) {
    const alike = await play("alike", ["alike"], "after");
    problems.push(...alike.failed);
    for (const { description } of alike.tests.flatMap(({ annotations }) => annotations))
      say(`  note: the same picture for ${description}`);
  }
}
if (wanted.includes("checks")) {
  const { failed, tests, took } = await play("checks", [
    "checks",
    ...(args.sweep ? ["sweep"] : []),
  ]);
  times.checks = took;
  problems.push(...failed);
  const judged = tests
    .flatMap(({ annotations }) => annotations)
    .filter(({ type }) => type === "judged")
    .reduce((sum, { description }) => sum + Number(description), 0);
  say(`  ${judged} showings judged`);
  Object.assign(looked, { checks: tests.length, showings: judged });
}
if (wanted.includes("text")) {
  const { failed, tests, took } = await play("text", ["text", "text-large"]);
  times.text = took;
  looked.text = tests.length;
  problems.push(...failed);
  for (const { title, projectName, annotations } of tests) {
    const known = annotations.find(({ type }) => type === "known");
    if (known) waiting.push(`${title} (${projectName}): ${known.description}`);
  }
}

await Promise.all([siteBefore?.close(), siteNow.close()]);
say(problems.length === 0 ? "Nothing to report." : `${problems.length} to look at:`);
for (const problem of problems) say(`  ${problem}`);
for (const known of waiting) say(`  known, waiting for the owner: ${known}`);
say(`${clock(Date.now() - start)} in all; ${folder}`);
writeFileSync(join(folder, "summary.txt"), `${said.join("\n")}\n`);
const report: Report = {
  problems,
  waiting,
  notes: verdict?.notes ?? [],
  counts: verdict?.counts ?? { same: 0, changed: 0, new: 0, failed: 0 },
  times,
  looked,
  results,
};
writeFileSync(join(folder, "verdict.json"), JSON.stringify(report));
writeFileSync(join(RUNS, "last.txt"), folder);

// Pictures are large; what they said stays.
const runs = readdirSync(RUNS).sort();
const ofKind = (kind: RegExp) =>
  runs.filter((name) => kind.test(name)).slice(0, -RUNS_WITH_PICTURES);
for (const old of [...ofKind(/^[\dT-]+$/), ...ofKind(/^[\dT-]+-part$/)]) {
  for (const pictures of ["before", "after", "again", "output"]) {
    rmSync(join(RUNS, old, pictures), { recursive: true, force: true });
  }
}
if (problems.length > 0) process.exitCode = 1;
