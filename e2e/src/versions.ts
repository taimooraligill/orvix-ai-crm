import { execFile, execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import {
  cpSync,
  createWriteStream,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import type { Entry } from "./pictures";

/**
 * A version of the app, built for pictures in a folder of its own (ADR-0024). Each one is installed
 * from its own lockfile, so a package that only one of them has shows up as a difference.
 */

const run = promisify(execFile);
export const REPO = join(import.meta.dirname, "../..");
/** Outside the repo: builds, the approved pictures kept on the laptop, and the runs. */
export const CACHE = process.env.ORVIX_PICTURES ?? join(homedir(), ".cache/orvix-pictures");
const VERSIONS = join(CACHE, "versions");
const WORK = join(CACHE, "work");
/** Older builds than these are cleared away. */
const KEEP = 4;

export interface Version {
  /** A commit, or `now-<hash>` for the working tree. */
  readonly id: string;
  /** The folder a browser gets. */
  readonly client: string;
  readonly entries: readonly Entry[];
}

const git = (...args: string[]) =>
  execFileSync("git", args, { cwd: REPO, encoding: "utf8", maxBuffer: 64 << 20 });

export const commitOf = (name: string): string =>
  git("rev-parse", "--verify", `${name}^{commit}`).trim();

/** The working tree's files, new ones too; nothing that git ignores, so no secret either. */
const filesNow = (): string[] =>
  git("ls-files", "-co", "--exclude-standard", "-z")
    .split("\0")
    .filter((file) => file !== "" && existsSync(join(REPO, file)));

/** What a build is made of. The tools and the docs change no picture. */
const BUILT_FROM = /^(apps|packages|verticals|agency)\/|^[^/]+\.(json|ya?ml|ts)$|^\.npmrc$/;
const builtFrom = (file: string) => BUILT_FROM.test(file) && !/\.(md|test\.tsx?)$/.test(file);

function nameOfTree(root: string, files: readonly string[]): string {
  const hash = createHash("sha256");
  for (const file of files.filter(builtFrom).sort()) {
    hash.update(`${file}\0`).update(readFileSync(join(root, file)));
  }
  return `now-${hash.digest("hex").slice(0, 16)}`;
}

function copyNow(files: readonly string[], to: string): void {
  for (const file of files) {
    const target = join(to, file);
    mkdirSync(dirname(target), { recursive: true });
    cpSync(join(REPO, file), target);
  }
}

async function copyCommit(commit: string, to: string): Promise<void> {
  mkdirSync(to, { recursive: true });
  const archive = spawn("git", ["archive", commit], { cwd: REPO });
  const unpack = spawn("tar", ["-x", "-C", to], { stdio: ["pipe", "ignore", "inherit"] });
  archive.stdout.pipe(unpack.stdin);
  const ended = (child: ReturnType<typeof spawn>, name: string) =>
    new Promise<void>((done, fail) => {
      child.on("error", fail);
      child.on("close", (code) => (code === 0 ? done() : fail(new Error(`${name} ended ${code}`))));
    });
  await Promise.all([ended(archive, "git archive"), ended(unpack, "tar")]);
}

async function step(name: string, log: string, cwd: string, command: string, ...args: string[]) {
  const out = createWriteStream(log, { flags: "a" });
  const child = spawn(command, args, {
    cwd,
    env: { ...process.env, ORVIX_PREVIEW: "1", COREPACK_ENABLE_DOWNLOAD_PROMPT: "0" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.pipe(out, { end: false });
  child.stderr.pipe(out, { end: false });
  const code = await new Promise<number | null>((done, fail) => {
    child.on("error", fail);
    child.on("close", done);
  });
  out.end();
  if (code !== 0) {
    // Without the stack: it pushed the reason out of sight.
    const lines = readFileSync(log, "utf8").trimEnd().split("\n");
    const last = lines.filter((line) => !/^\s+at /.test(line)).slice(-15);
    throw new Error(`${name} failed (${log}):\n${last.join("\n")}`);
  }
}

/** The gallery's own list, read from the version's own source. */
async function entriesOf(source: string): Promise<Entry[]> {
  const file = join(source, "apps/platform/src/client/preview/gallery/index.ts");
  const { ENTRIES, pictureAddresses } = await import(pathToFileURL(file).href);
  return ENTRIES.map((entry: Entry) => ({
    key: entry.key,
    page: entry.page,
    title: entry.title,
    kind: entry.kind,
    sizes: entry.sizes,
    addresses: pictureAddresses(entry),
  }));
}

/** `what`: a commit, or `null` for the working tree as it is now. */
export async function prepare(what: string | null, say: (line: string) => void): Promise<Version> {
  const files = what === null ? filesNow() : [];
  const id = what === null ? nameOfTree(REPO, files) : commitOf(what);
  const version = (name: string): Version => {
    const home = join(VERSIONS, name);
    utimesSync(home, new Date(), new Date());
    const entries = JSON.parse(readFileSync(join(home, "entries.json"), "utf8")) as Entry[];
    return { id: name, client: join(home, "client"), entries };
  };
  if (existsSync(join(VERSIONS, id))) return version(id);
  const start = Date.now();
  // Built elsewhere and moved in one go, so a run that's stopped halfway never leaves half a version.
  const work = join(WORK, `${id}-${process.pid}`);
  const source = join(work, "source");
  if (what === null) copyNow(files, source);
  else await copyCommit(id, source);
  // From the copy: a file that was edited meanwhile must not end up under the old name.
  const name = what === null ? nameOfTree(source, files) : id;
  const log = join(work, "build.log");
  await step("Installing", log, source, "pnpm", "install", "--frozen-lockfile", "--prefer-offline");
  const vite = [join("node_modules/vite/bin/vite.js"), "build", "--emptyOutDir"];
  const platform = join(source, "apps/platform");
  const build = join(work, "build");
  await step("Building", log, platform, "node", ...vite, "--outDir", build);
  writeFileSync(join(build, "entries.json"), JSON.stringify(await entriesOf(source)));
  mkdirSync(VERSIONS, { recursive: true });
  if (!existsSync(join(VERSIONS, name))) renameSync(build, join(VERSIONS, name));
  rmSync(work, { recursive: true, force: true });
  say(`built ${name.slice(0, 20)} in ${Math.round((Date.now() - start) / 1000)} s`);
  return version(name);
}

const running = (pid: number) => {
  try {
    return process.kill(pid, 0);
  } catch {
    return false;
  }
};

/** Clears away builds that nobody used lately, or that failed; only folders this file has made. */
export function clearOld(inUse: readonly string[]): void {
  // A failed build stays until the next run that works, with the log its message names.
  for (const name of existsSync(WORK) ? readdirSync(WORK) : []) {
    const pid = /^(?:now-[0-9a-f]{16}|[0-9a-f]{40})-(\d+)$/.exec(name)?.[1];
    if (pid && !running(Number(pid))) rmSync(join(WORK, name), { recursive: true, force: true });
  }
  if (!existsSync(VERSIONS)) return;
  const made = readdirSync(VERSIONS)
    .filter((name) => /^(now-[0-9a-f]{16}|[0-9a-f]{40})$/.test(name) && !inUse.includes(name))
    .map((name) => ({ path: join(VERSIONS, name), at: statSync(join(VERSIONS, name)).mtimeMs }))
    .sort((a, b) => b.at - a.at);
  for (const { path } of made.slice(KEEP)) rmSync(path, { recursive: true, force: true });
}

/** The fonts this machine has: another set draws other pictures. */
export async function fontsHere(): Promise<string> {
  const { stdout } = await run("fc-list", ["--format", "%{file} %{fontversion}\n"]).catch(() => ({
    stdout: process.platform,
  }));
  return stdout.split("\n").sort().join("\n");
}
