import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Instant focus rings (design-system §11, 1.8a gate choice 5): Tailwind 4's `transition-colors`
 * (and `transition`, `transition-all`) also animate `outline-color`, so a keyboard focus ring
 * fades in over the duration instead of appearing at once. Controls transition the colours they
 * change by name (`transition-[color,background-color,border-color]`); rings are never animated.
 */

const ROOT = fileURLToPath(new URL("../../../../", import.meta.url));
const SCANNED = ["packages/ui/src", "apps/platform/src"];
const CODE = /\.(ts|tsx)$/;
const SKIP = /\.test\.tsx?$/;

/** Utilities whose transition list includes `outline-color` (Tailwind 4.3). */
const FADING = /(?<![\w[-])(?:[\w-]+:)*(transition|transition-colors|transition-all)(?![\w[-])/g;

function files(rel: string): string[] {
  const abs = path.join(ROOT, rel);
  return readdirSync(abs, { recursive: true, encoding: "utf8" })
    .map((f) => path.join(abs, f))
    .filter((f) => CODE.test(f) && !SKIP.test(f) && statSync(f).isFile());
}

/** A quoted string that reads as a class list (utility tokens, no sentence punctuation). */
function isClassList(value: string): boolean {
  const tokens = value.trim().split(/\s+/).filter(Boolean);
  return (
    tokens.length > 0 &&
    tokens.every((t) => /^[\w\-[\]:/.()%#,>=*&@!]+$/.test(t) && !/[.,]$/.test(t)) &&
    tokens.some((t) => /[-:[]/.test(t))
  );
}

/** Class strings only (quoted class lists), never prose in comments or copy. */
function fadingUtilities(text: string): string[] {
  const found: string[] = [];
  for (const quoted of text.matchAll(/(["'`])((?:(?!\1)[^\\\n]|\\.)*)\1/g)) {
    const value = quoted[2] ?? "";
    if (!isClassList(value)) continue;
    for (const m of value.matchAll(FADING)) found.push(m[0]);
  }
  return found;
}

describe("transition guard (instant focus rings)", () => {
  it("catches the utilities that fade outline-color, and allows named lists", () => {
    expect(fadingUtilities('"rounded transition-colors duration-(--d1)"')).toEqual([
      "transition-colors",
    ]);
    expect(fadingUtilities('"hover:transition-all ease-standard"')).toEqual([
      "hover:transition-all",
    ]);
    expect(fadingUtilities('"px-3 transition duration-150"')).toEqual(["transition"]);
    expect(fadingUtilities('"inline-flex transition-colors hover:bg-neutral-3"')).toEqual([
      "transition-colors",
    ]);
    expect(
      fadingUtilities('"transition-[color,background-color,border-color] duration-(--d1)"'),
    ).toEqual([]);
    expect(fadingUtilities('"transition-[translate,width] duration-[465ms]"')).toEqual([]);
    expect(fadingUtilities('"[transition:transform_465ms_var(--ease-spring)]"')).toEqual([]);
    expect(fadingUtilities('"Only transform and opacity move, every transition except…"')).toEqual(
      [],
    );
  });

  it("finds none in ui or platform code", () => {
    const scanned = SCANNED.flatMap(files);
    expect(scanned.length).toBeGreaterThan(50);
    const problems = scanned.flatMap((file) =>
      fadingUtilities(readFileSync(file, "utf8")).map((u) => `${path.relative(ROOT, file)}: ${u}`),
    );
    expect(problems).toEqual([]);
  });
});
