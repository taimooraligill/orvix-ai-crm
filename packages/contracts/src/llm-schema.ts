import * as z from "zod";

/**
 * Portability check for LLM-facing schemas: tool inputs and extraction (ADR-0014, U4). The chain
 * mixes Gemini, Groq and Workers AI (ADR-0009), and each accepts a different JSON Schema subset;
 * Groq's strict mode wants closed objects with every key required. So LLM schemas stay in a
 * conservative shape, checked on the JSON Schema that Zod generates:
 * - the root is a closed object, and every property is required (`null` stands for "absent");
 * - properties are scalars or arrays of scalars (no nested objects, records, unions or `const`);
 *   "X or null" is the one union, in either form Zod emits (`anyOf` or `type: [X, "null"]`);
 * - no defaults or transforms (the tool would receive a different shape than the model sent);
 * - every property is described (the model reads the descriptions);
 * - only short `pattern`s (prompt tokens), and formats every provider knows;
 * - no server-derived keys: the tenant, user, session, conversation, idempotency key or row
 *   version come from the session and the server, never from the model (golden rule).
 * Whether each provider accepts these schemas is verified live in 3.1 and 3.4.
 */

/** Keys a model must never supply (compared case-insensitively, ignoring `_` and `-`). */
export const SERVER_DERIVED_KEYS = [
  "tenantId",
  "tenant",
  "userId",
  "sessionId",
  "conversationId",
  "idempotencyKey",
  "toolCallId",
  "version",
] as const;

const FORBIDDEN = new Set(SERVER_DERIVED_KEYS.map((key) => normalizeKey(key)));
const SCALAR_TYPES = new Set(["string", "integer", "number", "boolean"]);
const SCALAR_KEYWORDS = new Set([
  "type",
  "description",
  "enum",
  "minimum",
  "maximum",
  "minLength",
  "maxLength",
  "pattern",
  "format",
]);
const ARRAY_KEYWORDS = new Set(["type", "description", "items", "minItems", "maxItems"]);
const ROOT_KEYWORDS = new Set([
  "$schema",
  "type",
  "description",
  "properties",
  "required",
  "additionalProperties",
]);
const FORMATS = new Set(["date", "date-time", "email"]);
const MAX_PATTERN_CHARS = 100;

type Json = Record<string, unknown>;

function normalizeKey(key: string): string {
  return key.replace(/[_-]/g, "").toLowerCase();
}

function isObject(value: unknown): value is Json {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Problems with one LLM-facing schema; empty means portable. */
export function llmSchemaProblems(schema: z.ZodType): string[] {
  let json: Json;
  try {
    json = z.toJSONSchema(schema, { io: "input" }) as Json;
  } catch (error) {
    return [`is not representable as JSON Schema: ${(error as Error).message}`];
  }
  const problems: string[] = [];
  try {
    const output = z.toJSONSchema(schema, { io: "output" });
    if (JSON.stringify(output) !== JSON.stringify(json)) {
      problems.push("root: has a default or a transform (input and output shapes differ)");
    }
  } catch {
    problems.push("root: has a transform (its output is not representable as JSON Schema)");
  }
  for (const keyword of Object.keys(json)) {
    if (!ROOT_KEYWORDS.has(keyword)) problems.push(`root: unsupported keyword "${keyword}"`);
  }
  if (json.type !== "object") problems.push("root: must be an object");
  if (json.additionalProperties !== false) problems.push("root: must be closed (strictObject)");
  const properties = isObject(json.properties) ? json.properties : {};
  const keys = Object.keys(properties);
  if (keys.length === 0) problems.push("root: must have at least one property");
  const required = Array.isArray(json.required) ? json.required : [];
  for (const key of keys) {
    if (!required.includes(key)) {
      problems.push(`${key}: must be required (use .nullable() for "absent", not .optional())`);
    }
    if (FORBIDDEN.has(normalizeKey(key))) {
      problems.push(`${key}: is derived by the server and must never be a model argument`);
    }
    problems.push(...propertyProblems(key, properties[key]));
  }
  return problems;
}

function propertyProblems(key: string, property: unknown): string[] {
  if (!isObject(property)) return [`${key}: must be a schema object`];
  let value: Json = property;
  let described = typeof property.description === "string" && property.description.length > 0;
  if (Array.isArray(property.anyOf)) {
    const extra = Object.keys(property).filter((k) => k !== "anyOf" && k !== "description");
    const branches = property.anyOf.filter(isObject);
    const nonNull = branches.filter((branch) => branch.type !== "null");
    const [only] = nonNull;
    if (extra.length > 0 || branches.length !== 2 || nonNull.length !== 1 || only === undefined) {
      return [`${key}: unions are not portable (only "X or null" is allowed)`];
    }
    value = only;
    described ||= typeof only.description === "string" && only.description.length > 0;
  } else if (Array.isArray(property.type)) {
    const types = property.type.filter((type) => type !== "null");
    if (property.type.length !== 2 || types.length !== 1) {
      return [`${key}: unions are not portable (only "X or null" is allowed)`];
    }
    value = { ...property, type: types[0] };
  }
  const problems: string[] = [];
  if (!described) problems.push(`${key}: must have a description`);
  if (value.type === "array") {
    for (const keyword of Object.keys(value)) {
      if (!ARRAY_KEYWORDS.has(keyword)) problems.push(`${key}: unsupported keyword "${keyword}"`);
    }
    if (!isObject(value.items)) return [...problems, `${key}: arrays need an item schema`];
    problems.push(...scalarProblems(`${key}[]`, value.items));
    return problems;
  }
  return [...problems, ...scalarProblems(key, value)];
}

function scalarProblems(key: string, value: Json): string[] {
  const problems: string[] = [];
  if (typeof value.type !== "string" || !SCALAR_TYPES.has(value.type)) {
    return [`${key}: must be a string, number, integer, boolean or an array of those`];
  }
  for (const keyword of Object.keys(value)) {
    if (!SCALAR_KEYWORDS.has(keyword)) problems.push(`${key}: unsupported keyword "${keyword}"`);
  }
  if (typeof value.pattern === "string" && value.pattern.length > MAX_PATTERN_CHARS) {
    problems.push(`${key}: pattern is longer than ${MAX_PATTERN_CHARS} characters`);
  }
  if (typeof value.format === "string" && !FORMATS.has(value.format)) {
    problems.push(`${key}: format "${value.format}" is not portable`);
  }
  if (Array.isArray(value.enum) && !value.enum.every((option) => typeof option === "string")) {
    problems.push(`${key}: enum values must be strings`);
  }
  return problems;
}
