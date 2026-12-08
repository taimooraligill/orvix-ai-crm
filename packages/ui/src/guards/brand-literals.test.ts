import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PRESETS } from "@orvix-ai-crm/core";
import { describe, expect, it } from "vitest";

/**
 * Brand-literal guard (ADR-0012 §5, U7): component and app code never hard-codes a brand name or a
 * brand seed colour. Brands live in `agency/` and `verticals/*` (and the presets in core); code
 * reads them from config, so a white-label fork changes config only.
 */

const ROOT = fileURLToPath(new URL("../../../../", import.meta.url));
const SCANNED = ["packages/ui/src", "apps/platform/src", "apps/platform/index.html"];
const CODE = /\.(ts|tsx|css|html)$/;
const SKIP = /(\.test\.tsx?$|__fixtures__)/;

function files(rel: string): string[] {
  const abs = path.join(ROOT, rel);
  if (statSync(abs).isFile()) return [abs];
  return readdirSync(abs, { recursive: true, encoding: "utf8" })
    .map((f) => path.join(abs, f))
    .filter((f) => CODE.test(f) && !SKIP.test(f) && statSync(f).isFile());
}

/** Brand names and seed colours from every brand file (read as text: ui may not import brands). */
function brandLiterals(): { names: string[]; colours: string[] } {
  const brandFiles = [
    path.join(ROOT, "agency/brand.ts"),
    ...readdirSync(path.join(ROOT, "verticals")).map((v) =>
      path.join(ROOT, "verticals", v, "brand.ts"),
    ),
  ];
  const names = new Set<string>();
  const colours = new Set<string>(
    PRESETS.flatMap((p) => Object.values(p.seeds)).map((c) => c.toLowerCase()),
  );
  for (const file of brandFiles) {
    const text = readFileSync(file, "utf8");
    for (const m of text.matchAll(/\bname:\s*"([^"]+)"/g)) names.add(m[1] as string);
    for (const m of text.matchAll(/#[0-9a-fA-F]{6}\b/g)) colours.add(m[0].toLowerCase());
  }
  return { names: [...names], colours: [...colours] };
}

function violations(text: string, literals: { names: string[]; colours: string[] }): string[] {
  const found: string[] = [];
  for (const name of literals.names) if (text.includes(name)) found.push(name);
  const lower = text.toLowerCase();
  for (const colour of literals.colours) if (lower.includes(colour)) found.push(colour);
  return found;
}

describe("brand-literal guard", () => {
  const literals = brandLiterals();

  it("knows the configured brands and every preset seed", () => {
    expect(literals.names).toEqual(expect.arrayContaining(["Orvix Systems", "Cairnfield Realty"]));
    expect(literals.colours).toEqual(expect.arrayContaining(["#0f7f79", "#e0a82e", "#2f4a3e"]));
  });

  it("catches a planted brand name or seed colour (either case)", () => {
    expect(violations('const title = "Cairnfield Realty";', literals)).toEqual([
      "Cairnfield Realty",
    ]);
    expect(violations("color: #E0A82E;", literals)).toEqual(["#e0a82e"]);
    expect(violations("color: var(--primary);", literals)).toEqual([]);
  });

  it("finds no brand literal in ui or platform code", () => {
    const scanned = SCANNED.flatMap(files);
    expect(scanned.length).toBeGreaterThan(10);
    const problems = scanned.flatMap((file) =>
      violations(readFileSync(file, "utf8"), literals).map(
        (v) => `${path.relative(ROOT, file)}: ${v}`,
      ),
    );
    expect(problems).toEqual([]);
  });
});
