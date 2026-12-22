import { describe, expect, it } from "vitest";
import { validVertical } from "./__fixtures__/vertical";
import {
  compileAttributes,
  compileQualification,
  FieldSpec,
  filterKind,
  qualificationJsonSchema,
} from "./fields";
import { renderSystemPrompt } from "./prompt";
import { svgProblems } from "./svg";

const fields = FieldSpec.array().parse([
  { key: "beds", type: "integer", label: "Beds", description: "Bedrooms.", min: 0, max: 9 },
  {
    key: "area",
    type: "number",
    label: "Area",
    description: "Living area.",
    min: 100,
    max: 9000,
    unit: "sq ft",
  },
  {
    key: "parking",
    type: "enum",
    label: "Parking",
    description: "Parking.",
    options: [
      { value: "street", label: "Street" },
      { value: "garage", label: "Garage" },
    ],
  },
  {
    key: "features",
    type: "multiEnum",
    label: "Features",
    description: "Features.",
    maxItems: 2,
    optional: true,
    options: [
      { value: "yard", label: "Yard" },
      { value: "pool", label: "Pool" },
    ],
  },
  { key: "garden", type: "boolean", label: "Garden", description: "Has a garden." },
  { key: "notes", type: "text", label: "Notes", description: "Notes.", maxLength: 20 },
  { key: "moveBy", type: "date", label: "Move by", description: "Target date." },
]);

describe("field lists", () => {
  it("compiles catalog attributes: required unless optional, unknown keys rejected", () => {
    const schema = compileAttributes(fields);
    const item = {
      beds: 3,
      area: 1450.5,
      parking: "garage",
      garden: true,
      notes: "Corner lot",
      moveBy: "2027-04-01",
    };
    expect(schema.safeParse(item).success).toBe(true);
    expect(schema.safeParse({ ...item, features: ["yard", "pool"] }).success).toBe(true);
    expect(schema.safeParse({ ...item, features: ["yard", "pool", "yard"] }).success).toBe(false);
    expect(schema.safeParse({ ...item, features: ["yard", "yard"] }).success).toBe(false);
    expect(schema.safeParse({ ...item, beds: 2.5 }).success).toBe(false);
    expect(schema.safeParse({ ...item, beds: 10 }).success).toBe(false);
    expect(schema.safeParse({ ...item, parking: "valet" }).success).toBe(false);
    expect(schema.safeParse({ ...item, moveBy: "2027-02-30" }).success).toBe(false);
    expect(schema.safeParse({ ...item, colour: "red" }).success).toBe(false);
    const { notes: _notes, ...withoutNotes } = item;
    expect(schema.safeParse(withoutNotes).success).toBe(false);
  });

  it("holds text to the wire rule: one line, not blank, no control or bidi characters (1.10a)", () => {
    const schema = compileAttributes(fields);
    const item = { beds: 3, area: 1450.5, parking: "garage", garden: true, moveBy: "2027-04-01" };
    expect(schema.safeParse({ ...item, notes: "Corner lot" }).success).toBe(true);
    for (const notes of [
      "",
      "   ",
      "Corner\u202elot",
      "Corner\u2068lot",
      "Corner\nlot",
      "Bell\u0007",
      "x".repeat(21),
    ]) {
      expect(schema.safeParse({ ...item, notes }).success, JSON.stringify(notes)).toBe(false);
    }
  });

  it("compiles qualification: every key present, every value nullable", () => {
    const schema = compileQualification(fields);
    const empty = Object.fromEntries(fields.map((f) => [f.key, null]));
    expect(schema.safeParse(empty).success).toBe(true);
    expect(schema.safeParse({}).success).toBe(false);
  });

  it("emits a strict JSON Schema with labels, descriptions and units for the LLM", () => {
    const json = qualificationJsonSchema(fields);
    expect(json.type).toBe("object");
    expect(json.additionalProperties).toBe(false);
    expect(json.required).toEqual(fields.map((f) => f.key));
    expect(JSON.stringify(json.properties?.area)).toContain("Living area. (unit: sq ft)");
    expect(JSON.stringify(json.properties?.beds)).toContain('"title":"Beds"');
  });

  it("knows which fields can be filters", () => {
    expect(fields.map((f) => [f.key, filterKind(f)])).toEqual([
      ["beds", "range"],
      ["area", "range"],
      ["parking", "options"],
      ["features", "options"],
      ["garden", "toggle"],
      ["notes", undefined],
      ["moveBy", undefined],
    ]);
  });

  it("rejects multiEnum maxItems above the option count", () => {
    const bad = { ...fields[3], maxItems: 3 };
    expect(FieldSpec.safeParse(bad).success).toBe(false);
  });
});

describe("system prompt placeholders", () => {
  const config = validVertical();

  it("renders known placeholders, including plural terminology and the topic list", () => {
    const out = renderSystemPrompt(
      "You are {{ agent.persona }} for {{brand.name}}. Book {{terminology.booking.other}}.\n{{agent.outOfScopeTopics}}",
      config,
    );
    expect(out).toEqual({
      text: "You are the Test Studio assistant for Test Studio. Book Fittings.\n- Medical questions",
      unknown: [],
      malformed: false,
    });
  });

  it("reports unknown and unbalanced placeholders", () => {
    expect(renderSystemPrompt("Hi {{brand.slogan}}", config).unknown).toEqual(["brand.slogan"]);
    expect(renderSystemPrompt("Hi {{terminology.lead.few}}", config).unknown).toEqual([
      "terminology.lead.few",
    ]);
    expect(renderSystemPrompt("Hi {{brand.name}", config).malformed).toBe(true);
    expect(renderSystemPrompt("Hi }} there", config).malformed).toBe(true);
  });
});

describe("SVG checks", () => {
  const ok =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M0 0h24"/></svg>';

  it("accepts a plain, self-contained mark", () => {
    expect(svgProblems(ok)).toEqual([]);
    expect(svgProblems(`<?xml version="1.0"?>\n${ok}`)).toEqual([]);
    expect(svgProblems(ok.replace("<path", '<use href="#a"/><path'))).toEqual([]);
  });

  it.each([
    ["script", ok.replace("<path", "<script>alert(1)</script><path")],
    ["event handler", ok.replace("<path", '<path onload="alert(1)"')],
    ["foreignObject", ok.replace("<path", "<foreignObject/><path")],
    ["external href", ok.replace("<path", '<use href="https://x.test/a.svg#b"/><path')],
    ["xlink javascript", ok.replace("<path", '<a xlink:href="javascript:alert(1)"/><path')],
    ["data URL", ok.replace("<path", '<image href="data:image/png;base64,AAAA"/><path')],
    ["style element", ok.replace("<path", "<style>@import url(https://x.test)</style><path")],
    ["animation", ok.replace("<path", '<set attributeName="href" to="javascript:x"/><path')],
    ["text", ok.replace("<path", "<text>Brand</text><path")],
    ["entity", `<!DOCTYPE svg [<!ENTITY a "b">]>${ok}`],
    ["no viewBox", '<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0"/></svg>'],
    ["not SVG", "<html></html>"],
  ])("rejects %s", (_name, source) => {
    expect(svgProblems(source).length).toBeGreaterThan(0);
  });
});
