import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  compileQualification,
  localeDirection,
  qualificationJsonSchema,
} from "@orvix-ai-crm/config";
import { validateVertical } from "@orvix-ai-crm/config/node";
import { describe, expect, it } from "vitest";
import vertical from "./index";

const here = path.dirname(fileURLToPath(import.meta.url));

describe("@orvix-ai-crm/vertical-real-estate", () => {
  it("validates: schema, package name, logo SVG and system prompt", async () => {
    const report = await validateVertical(here);
    expect(report.errors).toEqual([]);
    expect(report.warnings).toEqual([]);
  });

  it("is the US-market demo, left to right", () => {
    expect(vertical.locale).toBe("en-US");
    expect(vertical.currency).toBe("USD");
    expect(vertical.booking.timezone).toBe("America/New_York");
    expect(localeDirection(vertical.locale)).toBe("ltr");
  });

  it("compiles its qualification fields to a strict, nullable JSON Schema", () => {
    const schema = qualificationJsonSchema(vertical.qualification.fields);
    expect(schema.additionalProperties).toBe(false);
    expect(schema.required).toEqual(vertical.qualification.fields.map((field) => field.key));
    const empty = Object.fromEntries(
      vertical.qualification.fields.map((field) => [field.key, null]),
    );
    expect(compileQualification(vertical.qualification.fields).safeParse(empty).success).toBe(true);
  });
});
