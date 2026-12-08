import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { APPEARANCE_SCRIPT, APPEARANCE_SCRIPT_CSP_HASH } from "./head-script";
import {
  APPEARANCE_DEFAULTS,
  APPEARANCE_OPTIONS,
  APPEARANCE_STORAGE_KEY,
  appearanceAttributes,
  parseAppearance,
} from "./preferences";

const SECURITY_DOC = new URL("../../../../docs/security.md", import.meta.url);

/** Runs the inline script against a fake document; returns the attributes it set. */
function runHeadScript(stored: string | null, prefersDark: boolean, throwOnRead = false) {
  const attributes: Record<string, string> = {};
  const document = {
    documentElement: { setAttribute: (k: string, v: string) => (attributes[k] = v) },
  };
  const localStorage = {
    getItem: (key: string) => {
      if (throwOnRead) throw new Error("SecurityError");
      return key === APPEARANCE_STORAGE_KEY ? stored : null;
    },
  };
  const matchMedia = (query: string) => ({
    matches: query === "(prefers-color-scheme: dark)" && prefersDark,
  });
  new Function("document", "localStorage", "matchMedia", APPEARANCE_SCRIPT)(
    document,
    localStorage,
    matchMedia,
  );
  return attributes;
}

/** The HTML defaults plus whatever the script set (it only writes allow-listed values). */
const htmlDefaults = (prefersDark: boolean) =>
  appearanceAttributes({ ...APPEARANCE_DEFAULTS, mode: "dark" }, prefersDark);

describe("APPEARANCE_SCRIPT (inline, before first paint)", () => {
  it("is small (under 1 KB)", () => {
    expect(new TextEncoder().encode(APPEARANCE_SCRIPT).length).toBeLessThan(1024);
  });

  it("matches its recorded CSP hash, which docs/security.md lists for step 4.3", () => {
    const hash = `sha256-${createHash("sha256").update(APPEARANCE_SCRIPT, "utf8").digest("base64")}`;
    expect(APPEARANCE_SCRIPT_CSP_HASH).toBe(hash);
    expect(readFileSync(SECURITY_DOC, "utf8")).toContain(`'${hash}'`);
  });

  it("applies exactly what the runtime would, for any stored value", () => {
    const value = fc.oneof(
      ...Object.values(APPEARANCE_OPTIONS).map((options) => fc.constantFrom(...options)),
      fc.string(),
      fc.integer(),
      fc.constant(null),
      fc.constant("__proto__"),
    );
    const stored = fc.oneof(
      fc
        .record(Object.fromEntries(Object.keys(APPEARANCE_OPTIONS).map((k) => [k, value])), {
          requiredKeys: [],
        })
        .map((r) => JSON.stringify(r)),
      fc.json(),
      fc.string(),
      fc.constant(null),
    );
    fc.assert(
      fc.property(stored, fc.boolean(), (raw, prefersDark) => {
        const html = { ...htmlDefaults(prefersDark), ...runHeadScript(raw, prefersDark) };
        expect(html).toEqual(appearanceAttributes(parseAppearance(raw), prefersDark));
      }),
      { numRuns: 1000 },
    );
  });

  it("resolves 'system' from the colour-scheme query", () => {
    expect(runHeadScript('{"mode":"system"}', true)["data-mode"]).toBe("dark");
    expect(runHeadScript('{"mode":"system"}', false)["data-mode"]).toBe("light");
  });

  it("never writes unknown values or names, and survives blocked storage", () => {
    expect(runHeadScript('{"mode":"x\\" onload=\\"","evil":"1","text":"xl"}', false)).toEqual({});
    expect(runHeadScript("not json", false)).toEqual({});
    expect(runHeadScript(null, false, true)).toEqual({});
  });
});
