import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { validAgency } from "./__fixtures__/agency";
import { validSeedFiles } from "./__fixtures__/seed";
import { validVertical } from "./__fixtures__/vertical";
import { run as runFixtures } from "./fixtures-cli";
import { formatPath, listVerticals, validateAgency, validateVertical } from "./load";
import { run, USAGE } from "./validate-cli";

const MARK =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M0 0h24"/></svg>';
const PROMPT = "You are {{agent.persona}} for {{brand.name}}.\n";
const TEMP_PREFIX = "orvix-config-test-";

let root: string;
let verticalsDir: string;

beforeAll(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), TEMP_PREFIX));
  verticalsDir = path.join(root, "verticals");
});

afterAll(async () => {
  // Only ever removes the folder this suite created.
  if (path.basename(root).startsWith(TEMP_PREFIX)) await rm(root, { recursive: true, force: true });
});

interface Options {
  config?: unknown;
  files?: Record<string, string>;
  packageName?: string;
  index?: string;
}

/** Write a vertical folder under the temp `verticals/` and return its path. */
async function writeVertical(key: string, options: Options = {}): Promise<string> {
  const dir = path.join(verticalsDir, key);
  const files: Record<string, string> = {
    "assets/mark.svg": MARK,
    "prompts/system.md": PROMPT,
    "package.json": JSON.stringify({
      name: options.packageName ?? `@orvix-ai-crm/vertical-${key}`,
    }),
    "index.ts":
      options.index ??
      `export default ${JSON.stringify(options.config ?? { ...validVertical(), key })};\n`,
    ...validSeedFiles(),
    ...options.files,
  };
  for (const [relative, content] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(dir, relative)), { recursive: true });
    await writeFile(path.join(dir, relative), content);
  }
  return dir;
}

describe("validateVertical", () => {
  it("passes a complete folder, importing index.ts", async () => {
    const report = await validateVertical(await writeVertical("good-shop"));
    expect(report).toEqual({ target: "verticals/good-shop", errors: [], warnings: [] });
  });

  it("requires the key to match the folder and package names", async () => {
    const dir = await writeVertical("renamed-shop", {
      config: validVertical(),
      packageName: "@orvix-ai-crm/vertical-demo-shop",
    });
    const { errors } = await validateVertical(dir);
    expect(errors).toEqual([
      'package.json: name must be "@orvix-ai-crm/vertical-renamed-shop" (got "@orvix-ai-crm/vertical-demo-shop")',
      'key: must match the folder name "renamed-shop" (got "demo-shop")',
    ]);
  });

  it("reports schema issues with readable paths", async () => {
    const config = { ...validVertical(), key: "bad-copy" };
    config.copy.hero.headline = "one two three four five six seven eight nine";
    const { errors } = await validateVertical(await writeVertical("bad-copy", { config }));
    expect(errors).toEqual(["copy.hero.headline: must be at most 8 words (has 9)"]);
  });

  it("reports a missing default export and a module that fails to load", async () => {
    const noDefault = await writeVertical("no-default", { index: "export const x = 1;\n" });
    expect((await validateVertical(noDefault)).errors).toEqual([
      "index.ts: must `export default` the config",
    ]);
    const broken = await writeVertical("broken-module", { index: "export default {;\n" });
    expect((await validateVertical(broken)).errors[0]).toMatch(/^index\.ts: could not be loaded/);
  });

  // Imports vertical modules through tsx: 0.55 s alone, 5.3 s once under 21 parallel turbo tasks
  // (1.9a verify); the 1.5a precedent for load-sensitive tests.
  it("checks logo files: present, small, safe and inside the folder", {
    timeout: 30_000,
  }, async () => {
    const missing = await writeVertical("missing-mark");
    await rm(path.join(missing, "assets/mark.svg"));
    expect((await validateVertical(missing)).errors).toEqual([
      'brand.logo.mark: "assets/mark.svg" not found',
    ]);

    const unsafe = await writeVertical("unsafe-mark", {
      files: { "assets/mark.svg": MARK.replace("<path", '<path onclick="steal()"') },
    });
    expect((await validateVertical(unsafe)).errors).toEqual([
      "brand.logo.mark: assets/mark.svg must not contain event-handler attributes",
    ]);

    const big = await writeVertical("big-mark", {
      files: { "assets/mark.svg": MARK.replace("</svg>", `<!-- ${"x".repeat(9000)} --></svg>`) },
    });
    expect((await validateVertical(big)).errors[0]).toMatch(/is \d+ bytes; the limit is 8192$/);

    const escaping = await writeVertical("escaping-mark");
    const outside = path.join(root, "outside.svg");
    await writeFile(outside, MARK);
    await rm(path.join(escaping, "assets/mark.svg"));
    await symlink(outside, path.join(escaping, "assets/mark.svg"));
    expect((await validateVertical(escaping)).errors).toEqual([
      'brand.logo.mark: "assets/mark.svg" resolves outside the folder',
    ]);
  });

  it("checks the system prompt: placeholders, length and brand literals", async () => {
    const unknown = await writeVertical("unknown-placeholder", {
      files: { "prompts/system.md": "Hello {{brand.slogan}} and {{brand.name}\n" },
    });
    expect((await validateVertical(unknown)).errors).toEqual([
      "agent.systemPromptPath: prompts/system.md uses unknown placeholder {{brand.slogan}}",
      'agent.systemPromptPath: prompts/system.md has a stray "{{" or "}}"',
    ]);

    const long = await writeVertical("long-prompt", {
      files: { "prompts/system.md": `${"word ".repeat(1200)}\n` },
    });
    expect((await validateVertical(long)).errors).toEqual([
      "agent.systemPromptPath: prompts/system.md renders to 6001 characters; the limit is 6000",
    ]);

    const literal = await writeVertical("literal-brand", {
      files: { "prompts/system.md": "You work for Test Studio.\n" },
    });
    const report = await validateVertical(literal);
    expect(report.errors).toEqual([]);
    expect(report.warnings).toEqual([
      "agent.systemPromptPath: prompts/system.md contains the brand name; write {{brand.name}} so copies need no prompt edits",
    ]);
  });

  it("turns voice problems into warnings, not errors", async () => {
    const config = { ...validVertical(), key: "hype-shop" };
    config.copy.hero.subhead = "A seamless way to book!";
    const report = await validateVertical(await writeVertical("hype-shop", { config }));
    expect(report.errors).toEqual([]);
    expect(report.warnings).toEqual([
      "copy.hero.subhead: hype word: seamless",
      "copy.hero.subhead: exclamation mark (voice: calm, plain)",
    ]);
  });
});

describe("validateAgency", () => {
  async function writeAgency(): Promise<string> {
    const dir = path.join(root, "agency");
    await mkdir(path.join(dir, "assets"), { recursive: true });
    await writeFile(path.join(dir, "assets/mark.svg"), MARK);
    await writeFile(
      path.join(dir, "package.json"),
      JSON.stringify({ name: "@orvix-ai-crm/agency" }),
    );
    return dir;
  }

  it("validates the config, its logo files and the featured verticals", async () => {
    const dir = await writeAgency();
    await writeVertical("demo-shop");
    expect(await validateAgency(dir, validAgency())).toEqual({
      target: "agency",
      errors: [],
      warnings: [],
    });
    expect((await validateAgency(dir, { ...validAgency(), currency: "USD" })).errors).toEqual([
      '(root): Unrecognized key: "currency"',
    ]);
  });

  it("requires every featured vertical to exist", async () => {
    const dir = await writeAgency();
    const config = validAgency();
    config.landing.verticals = ["demo-shop", "no-such-shop"];
    expect((await validateAgency(dir, config)).errors).toEqual([
      'landing.verticals[1]: no vertical "no-such-shop" in verticals/',
    ]);
  });

  it("turns voice problems in copy and landing into warnings", async () => {
    const dir = await writeAgency();
    await writeVertical("demo-shop");
    const config = validAgency();
    config.landing.steps[0] = { title: "A customer asks!", body: "A seamless start." };
    expect(await validateAgency(dir, config)).toMatchObject({
      errors: [],
      warnings: [
        "landing.steps[0].title: exclamation mark (voice: calm, plain)",
        "landing.steps[0].body: hype word: seamless",
      ],
    });
  });
});

const capture = () => {
  const lines: string[] = [];
  return { lines, io: { out: (l: string) => lines.push(l), err: (l: string) => lines.push(l) } };
};

describe("white-label:validate CLI", () => {
  it("exits 0 for a valid vertical and 1 for an invalid one", async () => {
    await writeVertical("cli-good");
    const config = { ...validVertical(), key: "cli-bad" };
    config.brand.tokens.primary = "#abc";
    await writeVertical("cli-bad", { config });

    const good = capture();
    expect(await run(["cli-good"], verticalsDir, good.io)).toBe(0);
    expect(good.lines).toEqual(["✔ verticals/cli-good: valid (0 warning(s))"]);

    const bad = capture();
    expect(await run(["cli-bad"], verticalsDir, bad.io)).toBe(1);
    expect(bad.lines).toEqual([
      "  error    brand.tokens.primary: must be an opaque #RRGGBB colour (no #RGB shorthand, alpha, or rgb()/oklch())",
      "✖ verticals/cli-bad: 1 error(s), 0 warning(s)",
    ]);
  });

  it("validates the agency folder next to verticals/ (1.7)", async () => {
    // Each case gets its own folder: a module path is imported once per test run.
    async function writeAgencyRoot(name: string, config: unknown): Promise<string> {
      const base = path.join(root, name);
      const dir = path.join(base, "agency");
      await mkdir(path.join(dir, "assets"), { recursive: true });
      await mkdir(path.join(base, "verticals", "demo-shop"), { recursive: true });
      await writeFile(path.join(dir, "assets/mark.svg"), MARK);
      await writeFile(
        path.join(dir, "package.json"),
        JSON.stringify({ name: "@orvix-ai-crm/agency" }),
      );
      await writeFile(path.join(dir, "index.ts"), `export default ${JSON.stringify(config)};\n`);
      return path.join(base, "verticals");
    }
    const good = capture();
    expect(
      await run(["agency"], await writeAgencyRoot("cli-agency-good", validAgency()), good.io),
    ).toBe(0);
    expect(good.lines).toEqual(["✔ agency: valid (0 warning(s))"]);

    const config = validAgency();
    config.copy.hero.headline = "one two three four five six seven eight nine";
    const bad = capture();
    expect(await run(["agency"], await writeAgencyRoot("cli-agency-bad", config), bad.io)).toBe(1);
    expect(bad.lines).toEqual([
      "  error    copy.hero.headline: must be at most 8 words (has 9)",
      "✖ agency: 1 error(s), 0 warning(s)",
    ]);
  });

  it.each([
    ["no argument", []],
    ["two arguments", ["a", "b"]],
    ["--help", ["--help"]],
    ["a path instead of a key", ["../.."]],
    ["an unknown vertical", ["no-such-vertical"]],
  ])("exits 2 for %s", async (_name, argv) => {
    const { io, lines } = capture();
    expect(await run(argv, verticalsDir, io)).toBe(2);
    expect(lines.join("\n")).toMatch(/Usage|No vertical/);
  });

  it("lists only slug-named folders", async () => {
    await mkdir(path.join(verticalsDir, "Not A Key"), { recursive: true });
    const keys = await listVerticals(verticalsDir);
    expect(keys).toContain("cli-good");
    expect(keys).not.toContain("Not A Key");
  });

  // Spawns tsx (about 1 s alone); 6 s once under a forced 21-task turbo run on 4 cores (1.7).
  it("sets the process exit code when run as a program", { timeout: 30_000 }, () => {
    const packageDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
    const tsx = path.join(packageDir, "node_modules/.bin/tsx");
    const result = spawnSync(tsx, ["src/validate-cli.ts", "../.."], {
      cwd: packageDir,
      encoding: "utf8",
    });
    expect(result.status).toBe(2);
    expect(result.stderr).toContain(USAGE);
  });
});

describe("seed checks (1.4)", () => {
  it("reports unreadable and missing seed files", async () => {
    const dir = await writeVertical("bad-seed", {
      config: { ...validVertical(), key: "bad-seed" },
      files: { "seed/catalog.json": "{" },
    });
    const { errors } = await validateVertical(dir);
    expect(errors.join("\n")).toMatch(/seed\.catalogFile: seed\/catalog\.json is not valid JSON/);
  });

  it("labels problems that appear only at an anchor date", async () => {
    // Sam's 10:00 booking two days out can't fit a 1-day horizon at most anchors.
    const config = validVertical();
    config.key = "short-horizon";
    config.booking.horizonDays = 1;
    const dir = await writeVertical("short-horizon", { config });
    const { errors } = await validateVertical(dir);
    expect(errors.join("\n")).toMatch(/beyond the 1-day booking horizon/);
  });

  it("fixtures:validate exits 0 when valid, 1 when invalid, 2 on bad usage", async () => {
    await writeVertical("fx-good", { config: { ...validVertical(), key: "fx-good" } });
    await writeVertical("fx-bad", {
      config: { ...validVertical(), key: "fx-bad" },
      files: { "seed/docs/faq.md": "Untitled" },
    });
    const { io, lines } = capture();
    expect(await runFixtures(["fx-good"], verticalsDir, io)).toBe(0);
    expect(lines.at(-1)).toMatch(
      /✔ verticals\/fx-good: fixtures valid at now \+ 6 anchor dates \(2 listings: 1 for sale, 1 for rent, 1 inactive/,
    );
    expect(await runFixtures(["fx-bad"], verticalsDir, io)).toBe(1);
    expect(lines.join("\n")).toMatch(/must start with a `# Title` line/);
    expect(await runFixtures(["../.."], verticalsDir, io)).toBe(2);
    expect(await runFixtures(["no-such-vertical"], verticalsDir, io)).toBe(2);
  });
});

describe("formatPath", () => {
  it("formats nested paths", () => {
    expect(formatPath(["copy", "valueProps", 1, "title"])).toBe("copy.valueProps[1].title");
    expect(formatPath([])).toBe("(root)");
  });
});
