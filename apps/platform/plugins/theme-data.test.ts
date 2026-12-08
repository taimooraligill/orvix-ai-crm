import { PRESETS } from "@orvix-ai-crm/core";
import { APPEARANCE_SCRIPT } from "@orvix-ai-crm/ui/build";
import { describe, expect, it } from "vitest";
import { THEMED_BRANDS, themeData } from "./theme-data.ts";

describe("theme data (build time)", () => {
  const production = themeData({ preview: false });
  const preview = themeData({ preview: true });

  it("themes the agency and every configured vertical, and only those in production", () => {
    expect(THEMED_BRANDS.map((b) => b.key)).toEqual(["agency", "real-estate"]);
    for (const key of ["agency", "real-estate"]) {
      expect(production.css).toContain(`[data-preset="${key}"] {`);
      expect(production.css).toContain(`[data-mode="dark"] [data-preset="${key}"] {`);
    }
    for (const preset of PRESETS)
      expect(production.css).not.toContain(`[data-preset="${preset.key}"]`);
    expect(production.fontReport).toEqual({});
  });

  it("adds the six preset scopes and the font report in preview builds", () => {
    for (const preset of PRESETS) expect(preview.css).toContain(`[data-preset="${preset.key}"] {`);
    expect(preview.fontReport["source-serif-4-latin-opsz-normal"]).toBeGreaterThan(100_000);
    expect(preview.fontReport["source-serif-4-latin-wght-normal"]).toBeLessThan(60_000);
  });

  it("gives <html> the agency scope and the design-system §13 defaults (Dark)", () => {
    expect(production.htmlAttributes).toEqual({
      "data-preset": "agency",
      "data-mode": "dark",
      "data-surfaces": "glass",
      "data-motion": "full",
      "data-density": "comfortable",
      "data-text": "m",
    });
    expect(production.themeColor).toBe("#0b0e14");
    expect(production.headScript).toBe(APPEARANCE_SCRIPT);
  });

  it("ships the OFL licence of both fonts", () => {
    expect(production.licences.map((l) => l.fileName)).toEqual([
      "fonts/OFL-Inter.txt",
      "fonts/OFL-SourceSerif4.txt",
    ]);
    for (const l of production.licences)
      expect(l.source).toContain("SIL Open Font License, Version 1.1");
  });
});
