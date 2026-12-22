import { type FilterKind, singleLine } from "@orvix-ai-crm/contracts";
import * as z from "zod";
import { copyText, FieldKey, PluralLabel, Slug } from "./primitives";

/**
 * Declarative field lists for `qualification` and `catalog.attributes` (ADR-0013, U4).
 * One definition feeds LLM extraction (JSON Schema), CRM card labels, catalog filters and
 * seed validation. Config compiles them to Zod, so verticals never hand-write Zod.
 */

const fieldBase = {
  key: FieldKey,
  label: copyText(32),
  /** Shown to the LLM as the JSON Schema description: say what the value means. */
  description: copyText(200),
  /** Catalog attributes only: the item may omit this value. Qualification fields are always nullable. */
  optional: z.literal(true).optional(),
};

const EnumOption = z.strictObject({ value: Slug, label: copyText(32) });

const TextField = z.strictObject({
  ...fieldBase,
  type: z.literal("text"),
  maxLength: z.int().min(1).max(500),
});
/**
 * How a count reads after its number on cards ("1 bedroom", "3 bedrooms"), in the locale's plural
 * forms (1.10a). A field has a `unit` ("880 sq ft") or a `countNoun`, not both; with neither, cards
 * put the label first ("Year built 1962").
 */
const countFields = { unit: copyText(16).optional(), countNoun: PluralLabel.optional() };
const NumberField = z.strictObject({
  ...fieldBase,
  type: z.literal("number"),
  min: z.number(),
  max: z.number(),
  ...countFields,
});
const IntegerField = z.strictObject({
  ...fieldBase,
  type: z.literal("integer"),
  min: z.int(),
  max: z.int(),
  ...countFields,
});
const BooleanField = z.strictObject({ ...fieldBase, type: z.literal("boolean") });
const EnumField = z.strictObject({
  ...fieldBase,
  type: z.literal("enum"),
  options: z.array(EnumOption).min(2).max(20),
});
const MultiEnumField = z.strictObject({
  ...fieldBase,
  type: z.literal("multiEnum"),
  options: z.array(EnumOption).min(2).max(20),
  maxItems: z.int().min(1).max(20),
});
const DateField = z.strictObject({ ...fieldBase, type: z.literal("date") });

export const FieldSpec = z
  .discriminatedUnion("type", [
    TextField,
    NumberField,
    IntegerField,
    BooleanField,
    EnumField,
    MultiEnumField,
    DateField,
  ])
  .superRefine((field, ctx) => {
    if ((field.type === "number" || field.type === "integer") && field.min > field.max) {
      ctx.addIssue({
        code: "custom",
        path: ["max"],
        message: "must be greater than or equal to min",
      });
    }
    if ((field.type === "number" || field.type === "integer") && field.unit && field.countNoun) {
      ctx.addIssue({
        code: "custom",
        path: ["countNoun"],
        message: "a field has a unit or a count noun, not both",
      });
    }
    if (field.type === "enum" || field.type === "multiEnum") {
      for (const [index, duplicate] of duplicates(field.options.map((o) => o.value))) {
        ctx.addIssue({
          code: "custom",
          path: ["options", index, "value"],
          message: `duplicate option "${duplicate}"`,
        });
      }
      for (const [index, duplicate] of duplicates(
        field.options.map((o) => o.label.toLowerCase()),
      )) {
        ctx.addIssue({
          code: "custom",
          path: ["options", index, "label"],
          message: `duplicate option label "${duplicate}"`,
        });
      }
    }
    if (field.type === "multiEnum" && field.maxItems > field.options.length) {
      ctx.addIssue({
        code: "custom",
        path: ["maxItems"],
        message: `must not exceed the number of options (${field.options.length})`,
      });
    }
  });
export type FieldSpec = z.infer<typeof FieldSpec>;

/** How a field is filtered in the catalog UI, or `undefined` when it can't be a filter. */
export function filterKind(field: FieldSpec): FilterKind | undefined {
  switch (field.type) {
    case "number":
    case "integer":
      return "range";
    case "enum":
    case "multiEnum":
      return "options";
    case "boolean":
      return "toggle";
    default:
      return undefined;
  }
}

function valueSchema(field: FieldSpec): z.ZodType {
  switch (field.type) {
    case "text":
      // The wire rule for all text (ADR-0014): one line, not blank, no control or bidi characters.
      return singleLine(field.maxLength);
    case "number":
      return z.number().min(field.min).max(field.max);
    case "integer":
      return z.int().min(field.min).max(field.max);
    case "boolean":
      return z.boolean();
    case "enum":
      return z.enum(optionValues(field.options));
    case "multiEnum":
      return z
        .array(z.enum(optionValues(field.options)))
        .max(field.maxItems)
        .refine((values) => new Set(values).size === values.length, "must not repeat a value");
    case "date":
      return z.iso.date();
  }
}

function describe(field: FieldSpec, schema: z.ZodType): z.ZodType {
  const unit = "unit" in field && field.unit !== undefined ? ` (unit: ${field.unit})` : "";
  return schema.meta({ title: field.label, description: `${field.description}${unit}` });
}

/** Catalog item `attributes`: each field required unless marked `optional`; unknown keys rejected. */
export function compileAttributes(fields: readonly FieldSpec[]) {
  return z.strictObject(
    Object.fromEntries(
      fields.map((field) => {
        const schema = describe(field, valueSchema(field));
        return [field.key, field.optional ? schema.optional() : schema];
      }),
    ),
  );
}

/**
 * Lead qualification extracted by the LLM: every key present, every value nullable
 * (extraction is partial, and strict structured-output modes require all keys).
 */
export function compileQualification(fields: readonly FieldSpec[]) {
  return z.strictObject(
    Object.fromEntries(
      fields.map((field) => [field.key, describe(field, valueSchema(field)).nullable()]),
    ),
  );
}

/** JSON Schema (draft 2020-12) for structured-output extraction. Throws if unrepresentable. */
export function qualificationJsonSchema(fields: readonly FieldSpec[]) {
  return z.toJSONSchema(compileQualification(fields));
}

function optionValues(options: readonly { value: string }[]): [string, ...string[]] {
  const [first, ...rest] = options.map((option) => option.value);
  if (first === undefined) throw new Error("enum fields need at least one option");
  return [first, ...rest];
}

/** `[index, value]` for every entry that repeats an earlier one. */
export function duplicates(values: readonly string[]): [number, string][] {
  const seen = new Set<string>();
  const result: [number, string][] = [];
  values.forEach((value, index) => {
    if (seen.has(value)) result.push([index, value]);
    seen.add(value);
  });
  return result;
}
