import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Logical-properties guard (design-system §1 "worldwide-ready", 1.1 U5; ADR-0016): no left/right
 * physical styling, so right-to-left locales mirror correctly. Top/bottom stay allowed (no vertical
 * writing modes are targeted).
 */

const ROOT = fileURLToPath(new URL("../../../../", import.meta.url));
const SCANNED = ["packages/ui/src", "apps/platform/src/client"];
const CODE = /\.(ts|tsx|css)$/;
const SKIP = /\.test\.tsx?$/;

/** Tailwind utilities with a physical side (any value, optional variants and `-` prefix). */
const TAILWIND = new RegExp(
  [
    String.raw`(?<![\w-])-?(?:m[lr]|p[lr]|left|right|scroll-m[lr]|scroll-p[lr]|border-[lr]|rounded-(?:[lr]|[tb][lr]))-[\w.[\]/%-]+`,
    String.raw`(?<![\w-])(?:text-(?:left|right)|float-(?:left|right)|clear-(?:left|right)|border-[lr]|rounded-(?:[lr]|[tb][lr])|origin-(?:left|right))(?![\w-])`,
  ].join("|"),
  "g",
);
/**
 * CSS declarations with a physical side, and `:dir()`: Lightning CSS (Tailwind's build step)
 * rewrites `:dir(rtl)` into a `:lang(ar, he, …)` list that ignores the `dir` attribute (found in
 * 1.5b), so RTL rules select `[dir="rtl"]` ancestors instead.
 */
const CSS = new RegExp(
  [
    String.raw`:dir\(`,
    String.raw`(?:margin|padding|border|scroll-margin|scroll-padding)-(?:left|right)\b`,
    "border-(?:top|bottom)-(?:left|right)-radius",
    String.raw`(?<![\w-])(?:left|right)\s*:`,
    String.raw`(?:text-align|float|clear)\s*:\s*(?:left|right)\b`,
  ].join("|"),
  "g",
);
/** React inline-style keys with a physical side. */
const STYLE_PROPS = /\b(?:margin|padding|border)(?:Left|Right)\w*\b|\b(?:left|right)\s*:\s*["'\d]/g;

function files(rel: string): string[] {
  const abs = path.join(ROOT, rel);
  return readdirSync(abs, { recursive: true, encoding: "utf8" })
    .map((f) => path.join(abs, f))
    .filter((f) => CODE.test(f) && !SKIP.test(f) && statSync(f).isFile());
}

function violations(text: string, kind: "css" | "code"): string[] {
  const noComments = text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
  const patterns = kind === "css" ? [CSS] : [TAILWIND, STYLE_PROPS];
  return patterns.flatMap((p) => [...noComments.matchAll(p)].map((m) => m[0]));
}

describe("logical-properties guard", () => {
  it("catches planted physical utilities and declarations, and allows logical ones", () => {
    expect(
      violations(
        '<div className="ml-2 hover:pr-4 -left-1 text-right rounded-tl-lg border-l">',
        "code",
      ),
    ).toEqual(["ml-2", "pr-4", "-left-1", "text-right", "rounded-tl-lg", "border-l"]);
    expect(violations("<div style={{ marginLeft: 4, left: '1px' }}>", "code")).toEqual([
      "marginLeft",
      "left: '",
    ]);
    expect(
      violations(
        ".a { margin-left: 1px; left: 0; text-align: right; border-top-left-radius: 2px }",
        "css",
      ),
    ).toEqual(["margin-left", "left:", "text-align: right", "border-top-left-radius"]);
    expect(violations(".beam:dir(rtl) { translate: 0 }", "css")).toEqual([":dir("]);
    expect(
      violations(
        '<div className="ms-2 pe-4 start-0 text-start rounded-s-lg border-s inset-x-0">',
        "code",
      ),
    ).toEqual([]);
    expect(
      violations(
        ".a { margin-inline-start: 1px; inset-inline-start: 0; text-align: start }",
        "css",
      ),
    ).toEqual([]);
  });

  it("finds no physical left/right styling in ui or platform client code", () => {
    const scanned = SCANNED.flatMap(files);
    expect(scanned.length).toBeGreaterThan(5);
    const problems = scanned.flatMap((file) =>
      violations(readFileSync(file, "utf8"), file.endsWith(".css") ? "css" : "code").map(
        (v) => `${path.relative(ROOT, file)}: ${v}`,
      ),
    );
    expect(problems).toEqual([]);
  });
});
