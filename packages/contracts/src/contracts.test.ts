import { describe, expect, it } from "vitest";
import * as z from "zod";
import { EXAMPLES, type Examples } from "./__fixtures__/examples";
import * as contracts from "./index";

/**
 * The "round-trip" gate (PLAN 1.3): every exported schema has examples; every valid example is
 * accepted and survives `JSON.stringify` → `JSON.parse` → validate unchanged; every invalid one is
 * rejected (at the expected path); objects reject unknown keys; and no schema has a default or a
 * transform (its input and output JSON Schemas are identical).
 */

const exported = (Object.entries(contracts) as [string, unknown][]).filter(
  (entry): entry is [string, z.ZodType] => entry[1] instanceof z.ZodType,
);

function examplesFor(name: string, schema: z.ZodType): Examples | undefined {
  if (schema instanceof z.ZodEnum) {
    return { valid: [...schema.options], invalid: [{ value: "__not_an_option__" }, { value: 1 }] };
  }
  return EXAMPLES[name];
}

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

describe("contract coverage", () => {
  it("exports schemas", () => {
    expect(exported.length).toBeGreaterThan(100);
  });

  it("has examples for every exported schema (aliases share their target's)", () => {
    const covered = new Set<z.ZodType>();
    for (const [name, schema] of exported) if (examplesFor(name, schema)) covered.add(schema);
    const missing = exported.filter(([, schema]) => !covered.has(schema)).map(([name]) => name);
    expect(missing).toEqual([]);
  });

  it("has no examples for names that aren't exported schemas (typos)", () => {
    const names = new Set(exported.map(([name]) => name));
    expect(Object.keys(EXAMPLES).filter((name) => !names.has(name))).toEqual([]);
  });
});

/** One entry per schema object: an alias (e.g. `IdempotencyKey` = `Uuid`) is tested through its target. */
const tested = exported.flatMap(([name, schema]) => {
  const examples = examplesFor(name, schema);
  return examples === undefined ? [] : [[name, schema, examples] as const];
});

describe.each(tested)("%s", (_name, schema, examples) => {
  it("accepts every valid example and round-trips it through JSON unchanged", () => {
    expect(examples.valid.length).toBeGreaterThan(0);
    for (const value of examples.valid) {
      const parsed = schema.safeParse(value);
      expect(parsed.error?.issues ?? []).toEqual([]);
      const wire = JSON.parse(JSON.stringify(parsed.data));
      expect(wire).toStrictEqual(value);
      expect(schema.parse(wire)).toStrictEqual(value);
    }
  });

  it("rejects every invalid example (at the expected path)", () => {
    expect(examples.invalid.length).toBeGreaterThan(0);
    for (const { value, path } of examples.invalid) {
      const result = schema.safeParse(value);
      expect(result.success, JSON.stringify(value)?.slice(0, 120)).toBe(false);
      if (path !== undefined) {
        const paths = result.error?.issues.map((issue) => issue.path.slice(0, path.length)) ?? [];
        expect(paths).toContainEqual(path);
      }
    }
  });

  it("rejects unknown keys on object examples", () => {
    for (const value of examples.valid.filter(isPlainObject)) {
      expect(schema.safeParse({ ...value, __unknown__: 1 }).success).toBe(false);
    }
  });

  it("has no defaults or transforms (input and output JSON Schemas match)", () => {
    expect(z.toJSONSchema(schema, { io: "input" })).toEqual(
      z.toJSONSchema(schema, { io: "output" }),
    );
  });
});
