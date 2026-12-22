import * as z from "zod";
import { copyTextProblems, countGraphemes } from "./text";

// Moved to `@orvix-ai-crm/contracts` in 1.3 (U7) so config and the API share one definition.
export { FieldKey, Slug, TimeOfDay } from "@orvix-ai-crm/contracts";

/**
 * Shared building blocks for VerticalConfig (ADR-0013).
 * Rule: no `.default()` and no `.transform()` anywhere, so a config's parsed output equals its
 * source object and runtime code can use it without parsing (10 ms CPU rule).
 */

/** A single-line copy string, at most `maxGraphemes` user-perceived characters. */
export function copyText(maxGraphemes: number) {
  return z.string().superRefine((value, ctx) => {
    for (const message of copyTextProblems(value)) ctx.addIssue({ code: "custom", message });
    const length = countGraphemes(value);
    if (length > maxGraphemes) {
      ctx.addIssue({
        code: "custom",
        message: `must be at most ${maxGraphemes} characters (has ${length})`,
      });
    }
  });
}

/** The plural forms a label may carry; each locale uses a subset (`Intl.PluralRules`). */
export const PLURAL_FORMS = ["zero", "one", "two", "few", "many", "other"] as const;

/**
 * A noun in each plural form the locale needs (`other` always; `one` for English). The vertical
 * checks the forms against its locale: terminology, and a field's `countNoun` (1.10a).
 */
export const PluralLabel = z.strictObject({
  zero: copyText(32).optional(),
  one: copyText(32).optional(),
  two: copyText(32).optional(),
  few: copyText(32).optional(),
  many: copyText(32).optional(),
  other: copyText(32),
});
export type PluralLabel = z.infer<typeof PluralLabel>;

/** An opaque sRGB seed colour. Shorthand, alpha and colour functions are rejected (ADR-0012). */
export const HexColor = z
  .string()
  .regex(
    /^#[0-9A-Fa-f]{6}$/,
    "must be an opaque #RRGGBB colour (no #RGB shorthand, alpha, or rgb()/oklch())",
  );

const PATH_SEGMENT = /^[A-Za-z0-9_][A-Za-z0-9._-]*$/;

/**
 * A relative POSIX path inside the config's own folder: no leading `/`, no `.` or `..`
 * segments, no hidden files, backslashes or spaces. The loader also checks the resolved
 * real path stays inside the folder (symlinks).
 */
export function relativePath(extension?: `.${string}`) {
  return z.string().superRefine((value, ctx) => {
    const segments = value.split("/");
    if (value.length > 120 || !segments.every((segment) => PATH_SEGMENT.test(segment))) {
      ctx.addIssue({
        code: "custom",
        message:
          "must be a relative path inside the folder (no leading '/', '.' or '..' segments, hidden files, backslashes or spaces)",
      });
    }
    if (extension !== undefined && !value.endsWith(extension)) {
      ctx.addIssue({ code: "custom", message: `must end with ${extension}` });
    }
  });
}
