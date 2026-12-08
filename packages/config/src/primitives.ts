import * as z from "zod";
import { copyTextProblems, countGraphemes } from "./text";

/**
 * Shared building blocks for VerticalConfig (ADR-0013).
 * Rule: no `.default()` and no `.transform()` anywhere, so a config's parsed output equals its
 * source object and runtime code can use it without parsing (10 ms CPU rule).
 */

export const Slug = z
  .string()
  .max(40)
  .regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/, "must be a lowercase slug such as `in-person-showing`");

export const FieldKey = z
  .string()
  .regex(/^[a-z][a-zA-Z0-9]{0,31}$/, "must be a camelCase identifier such as `bedroomsMin`");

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

/** Wall-clock time `HH:MM`, 24-hour; `24:00` is rejected. */
export const TimeOfDay = z.iso.time({
  precision: -1,
  error: "must be a 24-hour time HH:MM such as `09:30`",
});
