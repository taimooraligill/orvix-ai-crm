import fc from "fast-check";
import { describe, expect, it } from "vitest";
import * as z from "zod";
import { ENDPOINTS } from "./endpoints";
import { LeadExtractionBase } from "./leads";
import { llmSchemaProblems, SERVER_DERIVED_KEYS } from "./llm-schema";
import {
  type CatalogFilterSpec,
  type CatalogSearchSpec,
  SEARCH_CATALOG_BASE_KEYS,
  searchCatalogInput,
  TOOL_CONTRACTS,
} from "./tools";
import { TOOL_NAMES } from "./values";

/** Mirrors `verticals/real-estate/catalog.ts` (filterFields: price, bedrooms, bathrooms, areaSqft). */
const REAL_ESTATE: CatalogSearchSpec = {
  categories: ["single-family", "condo", "townhouse", "multi-family"],
  filters: [
    {
      key: "bedrooms",
      kind: "range",
      label: "Bedrooms",
      description: "Number of bedrooms.",
      integer: true,
      min: 0,
      max: 10,
    },
    {
      key: "bathrooms",
      kind: "range",
      label: "Bathrooms",
      description: "Half bath = 0.5.",
      min: 1,
      max: 10,
    },
    {
      key: "areaSqft",
      kind: "range",
      label: "Living area",
      description: "Finished area.",
      integer: true,
      min: 300,
      max: 15000,
      unit: "sq ft",
    },
    {
      key: "parking",
      kind: "options",
      label: "Parking",
      description: "Best parking.",
      options: ["street", "driveway", "garage"],
    },
    { key: "pool", kind: "toggle", label: "Pool", description: "Has a pool." },
  ],
};

function inputOf(name: (typeof TOOL_NAMES)[number]): z.ZodType {
  const { input } = TOOL_CONTRACTS[name];
  return typeof input === "function" ? input(REAL_ESTATE) : input;
}

/** Every property name anywhere in a JSON Schema. */
function propertyNames(node: unknown, names = new Set<string>()): Set<string> {
  if (Array.isArray(node)) for (const item of node) propertyNames(item, names);
  else if (typeof node === "object" && node !== null) {
    const record = node as Record<string, unknown>;
    if (typeof record.properties === "object" && record.properties !== null) {
      for (const key of Object.keys(record.properties)) names.add(key);
    }
    for (const value of Object.values(record)) propertyNames(value, names);
  }
  return names;
}

describe("LLM-facing schemas are portable (U4)", () => {
  it.each([...TOOL_NAMES])("%s input", (name) => {
    expect(llmSchemaProblems(inputOf(name))).toEqual([]);
  });

  it("lead extraction base", () => {
    expect(llmSchemaProblems(LeadExtractionBase)).toEqual([]);
  });

  it("every tool has an input, output and model output", () => {
    expect(Object.keys(TOOL_CONTRACTS).sort()).toEqual([...TOOL_NAMES].sort());
  });

  // 30 s, as the other heavy tests have: it timed out once at 1.11c's gate (5.2 s against 5).
  it("any well-formed vertical filter spec compiles to a portable input", {
    timeout: 30_000,
  }, () => {
    const key = fc.stringMatching(/^[a-z][a-zA-Z0-9]{0,20}$/);
    const spec = fc.oneof(
      fc.record({
        key,
        kind: fc.constant("range" as const),
        label: fc.constant("Size"),
        description: fc.constant("A number."),
        integer: fc.boolean(),
        min: fc.integer({ min: 0, max: 10 }),
        max: fc.integer({ min: 10, max: 1000 }),
      }),
      fc.record({
        key,
        kind: fc.constant("options" as const),
        label: fc.constant("Kind"),
        description: fc.constant("A choice."),
        options: fc.uniqueArray(fc.stringMatching(/^[a-z][a-z0-9-]{0,12}[a-z0-9]$/), {
          minLength: 2,
          maxLength: 6,
        }),
      }),
      fc.record({
        key,
        kind: fc.constant("toggle" as const),
        label: fc.constant("Flag"),
        description: fc.constant("Yes or no."),
      }),
    );
    const specs = fc.uniqueArray(spec, {
      maxLength: 6,
      selector: (s: CatalogFilterSpec) => s.key.toLowerCase(),
    });
    fc.assert(
      fc.property(specs, (filters) => {
        const keys = new Set<string>(SEARCH_CATALOG_BASE_KEYS);
        const derived = filters.flatMap((f) =>
          f.kind === "range" ? [`${f.key}Min`, `${f.key}Max`] : [f.key],
        );
        fc.pre(derived.every((k) => !keys.has(k)) && new Set(derived).size === derived.length);
        const input = searchCatalogInput({ categories: ["a"], filters });
        expect(llmSchemaProblems(input)).toEqual([]);
      }),
      { numRuns: 200 },
    );
  });
});

describe("search_catalog input builder", () => {
  const input = searchCatalogInput(REAL_ESTATE);

  it("flattens filters and uses whole currency units for price", () => {
    expect(Object.keys(input.shape)).toEqual([
      "query",
      "category",
      "priceInterval",
      "priceMinWholeUnits",
      "priceMaxWholeUnits",
      "bedroomsMin",
      "bedroomsMax",
      "bathroomsMin",
      "bathroomsMax",
      "areaSqftMin",
      "areaSqftMax",
      "parking",
      "pool",
    ]);
  });

  it("validates a model call and enforces field bounds and options", () => {
    const call = {
      query: "garden",
      category: "townhouse",
      priceInterval: "one_time",
      priceMinWholeUnits: null,
      priceMaxWholeUnits: 2_000_000,
      bedroomsMin: 3,
      bedroomsMax: null,
      bathroomsMin: 1.5,
      bathroomsMax: null,
      areaSqftMin: null,
      areaSqftMax: null,
      parking: ["garage", "driveway"],
      pool: null,
    };
    expect(input.safeParse(call).success).toBe(true);
    expect(input.safeParse({ ...call, bedroomsMin: 2.5 }).success).toBe(false);
    expect(input.safeParse({ ...call, areaSqftMin: 100 }).success).toBe(false);
    expect(input.safeParse({ ...call, parking: ["carport"] }).success).toBe(false);
    expect(input.safeParse({ ...call, category: "castle" }).success).toBe(false);
    expect(input.safeParse({ ...call, priceMaxWholeUnits: 1999.99 }).success).toBe(false);
    expect(input.safeParse({ ...call, tenantId: "x" }).success).toBe(false);
  });

  it("says the price is in whole units of the business's currency, never a named one", () => {
    const json = JSON.stringify(z.toJSONSchema(input));
    expect(json).toContain("whole units of the business's currency");
    expect(json).not.toMatch(/dollar|cents|USD|EUR|GBP/i);
  });

  it("throws on keys that would collide", () => {
    const clash: CatalogFilterSpec = {
      key: "price",
      kind: "range",
      label: "Price",
      description: "x",
    };
    expect(() => searchCatalogInput({ categories: ["a"], filters: [clash, { ...clash }] })).toThrow(
      /duplicate key "priceMin"/,
    );
    const query: CatalogFilterSpec = { key: "query", kind: "toggle", label: "Q", description: "x" };
    expect(() => searchCatalogInput({ categories: ["a"], filters: [query] })).toThrow(
      /duplicate key "query"/,
    );
    expect(() =>
      searchCatalogInput({
        categories: ["a"],
        filters: [{ key: "kind", kind: "options", label: "K", description: "x" }],
      }),
    ).toThrow(/no options/);
  });
});

describe("llmSchemaProblems catches non-portable shapes", () => {
  const described = z.string().describe("A value.");
  const cases: [string, z.ZodType, RegExp][] = [
    ["a non-object root", z.string(), /root: must be an object/],
    ["an open object", z.object({ a: described }), /must be closed/],
    ["an optional key", z.strictObject({ a: described.optional() }), /must be required/],
    ["a missing description", z.strictObject({ a: z.string() }), /must have a description/],
    [
      "a nested object",
      z.strictObject({ a: z.strictObject({ b: described }).describe("x") }),
      /must be a string/,
    ],
    [
      "a union",
      z.strictObject({ a: z.union([z.string(), z.int()]).describe("x") }),
      /unions are not portable/,
    ],
    [
      "a record",
      z.strictObject({ a: z.record(z.string(), z.string()).describe("x") }),
      /must be a string/,
    ],
    [
      "a literal (const)",
      z.strictObject({ a: z.literal("x").describe("x") }),
      /unsupported keyword "const"/,
    ],
    ["a long pattern", z.strictObject({ a: z.iso.date().describe("x") }), /pattern is longer/],
    [
      "a transform",
      z.strictObject({
        a: z
          .string()
          .transform((s) => s.length)
          .describe("x"),
      }),
      /has a transform/,
    ],
    [
      "a default",
      z.strictObject({ a: z.string().default("x").describe("x") }),
      /has a default or a transform/,
    ],
    ["a tenant key", z.strictObject({ tenantId: described }), /derived by the server/],
    ["a snake_case tenant key", z.strictObject({ tenant_id: described }), /derived by the server/],
    ["an idempotency key", z.strictObject({ idempotencyKey: described }), /derived by the server/],
    ["a row version", z.strictObject({ version: z.int().describe("x") }), /derived by the server/],
  ];
  it.each(cases)("%s", (_label, schema, problem) => {
    expect(llmSchemaProblems(schema).join("\n")).toMatch(problem);
  });

  it("names the server-derived keys", () => {
    expect(SERVER_DERIVED_KEYS).toContain("tenantId");
    expect(SERVER_DERIVED_KEYS).toContain("conversationId");
  });
});

describe("the tenant never comes from a request (golden rule)", () => {
  const TENANT_KEYS = /^(tenant|tenantid|tenant_id|userid|user_id|sessionid|session_id)$/i;

  it("no endpoint's params, query or body has a tenant, user or session key", () => {
    const offenders: string[] = [];
    for (const [id, e] of Object.entries(ENDPOINTS)) {
      for (const part of [e.params, e.query, e.body]) {
        if (part === null) continue;
        for (const name of propertyNames(z.toJSONSchema(part, { io: "input" }))) {
          if (TENANT_KEYS.test(name)) offenders.push(`${id}: ${name}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it("no tool input has a server-derived key", () => {
    for (const name of TOOL_NAMES) {
      const names = [...propertyNames(z.toJSONSchema(inputOf(name), { io: "input" }))];
      const forbidden = new Set(SERVER_DERIVED_KEYS.map((k) => k.toLowerCase()));
      expect(names.filter((n) => forbidden.has(n.replace(/[_-]/g, "").toLowerCase()))).toEqual([]);
    }
  });
});
