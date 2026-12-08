import type { BrandThemeResult } from "@orvix-ai-crm/core";
import { describe, expect, it } from "vitest";
import { brandContrastProblems, PRESETS } from "./index";

const SEEDS = {
  primary: "#0F7F79",
  secondary: "#3A2E29",
  tint: "#E2EBEA",
  roundness: 0.55,
  heading: "serif",
} as const;

describe("brandContrastProblems (the WCAG 2.2 AA brand gate)", () => {
  it("passes every preset", () => {
    for (const preset of PRESETS) {
      expect(brandContrastProblems({ ...SEEDS, ...preset.seeds })).toEqual([]);
    }
  });

  it("names each failing pair with mode, ratio and threshold", () => {
    // No real #RRGGBB seed triple fails since the 1.5 repairs (27,220 tried), so the failure
    // path is exercised with a generator stub; the CLI probe tightens a threshold instead.
    const failing: BrandThemeResult = {
      ok: false,
      checks: [],
      failures: [
        {
          scope: "light",
          label: "chip text / chip",
          foreground: "#000000",
          background: "#000000",
          ratio: 4.314,
          min: 4.5,
          ok: false,
        },
        {
          scope: "dark",
          label: "glass secondary over a button",
          foreground: "#000000",
          background: "#000000",
          ratio: 4.2,
          min: 4.5,
          ok: false,
        },
      ],
    };
    expect(brandContrastProblems(SEEDS, () => failing)).toEqual([
      "brand.tokens: light · chip text / chip 4.31:1 (needs 4.5:1); choose a different primary, secondary or tint seed",
      "brand.tokens: dark · glass secondary over a button 4.20:1 (needs 4.5:1); choose a different primary, secondary or tint seed",
    ]);
  });
});
