import path from "node:path";
import { fileURLToPath } from "node:url";
import { localeDirection, PRESETS } from "@orvix-ai-crm/config";
import { validateAgency } from "@orvix-ai-crm/config/node";
import { describe, expect, it } from "vitest";
import agency from "./index";

const here = path.dirname(fileURLToPath(import.meta.url));

describe("@orvix-ai-crm/agency", () => {
  it("validates: schema, package name and logo SVGs", async () => {
    const report = await validateAgency(here);
    expect(report.errors).toEqual([]);
    expect(report.warnings).toEqual([]);
  });

  it("uses the Lagoon preset seeds exactly (the 1.1 golden output)", () => {
    const { roundness: _r, heading: _h, ...tokens } = agency.brand.tokens;
    expect(tokens).toEqual(PRESETS.find((p) => p.key === "lagoon")?.seeds);
  });

  it("is Orvix Systems in Lagoon, left to right", () => {
    expect(agency.brand.name).toBe("Orvix Systems");
    expect(agency.brand.tokens.primary).toBe("#0F7F79");
    expect(localeDirection(agency.locale)).toBe("ltr");
  });
});
