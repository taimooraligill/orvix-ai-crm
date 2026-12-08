import * as z from "zod";
import { WEEKDAYS } from "./values";

/**
 * Time on the wire (ADR-0014):
 * - an instant is a UTC timestamp in exactly the `Date#toISOString()` form, so equality, sorting
 *   and JSON round trips are exact;
 * - a calendar day or a wall-clock time is local to the tenant, with the IANA zone sent
 *   separately;
 * - display labels are formatted on the server in the tenant's zone and locale.
 *
 * `TimeOfDay`, `TimeZone` and `WeeklyHours` moved here from `@orvix-ai-crm/config` in 1.3 (U7),
 * unchanged, so config and the calendar API share one definition.
 */

/** A UTC instant such as `2026-03-10T14:00:00.000Z` (milliseconds and `Z` required). */
export const Instant = z.iso.datetime({
  precision: 3,
  error: "must be a UTC timestamp such as `2026-03-10T14:00:00.000Z` (Date#toISOString form)",
});
export type Instant = z.infer<typeof Instant>;

/** A calendar day `YYYY-MM-DD` in the tenant's time zone. */
export const LocalDate = z.iso.date({ error: "must be a real calendar date `YYYY-MM-DD`" });
export type LocalDate = z.infer<typeof LocalDate>;

/**
 * `LocalDate` for LLM tool inputs: the same rule, but its JSON Schema is a short pattern instead
 * of Zod's leap-year expression (prompt tokens; ADR-0014 U4). The real-date check still runs.
 */
export const LlmLocalDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "must be a date `YYYY-MM-DD`")
  .refine((value) => LocalDate.safeParse(value).success, "is not a real calendar date");

/** Wall-clock time `HH:MM`, 24-hour; `24:00` is rejected. */
export const TimeOfDay = z.iso.time({
  precision: -1,
  error: "must be a 24-hour time HH:MM such as `09:30`",
});
export type TimeOfDay = z.infer<typeof TimeOfDay>;

const IANA_AREA_LOCATION =
  /^(?:Africa|America|Antarctica|Arctic|Asia|Atlantic|Australia|Europe|Indian|Pacific)(?:\/[A-Za-z0-9_+-]+)+$/;

/** `UTC` or an IANA Area/Location name. `Intl` alone also accepts offsets and maps `EST` to Panama. */
export const TimeZone = z.string().superRefine((zone, ctx) => {
  if (zone !== "UTC" && !IANA_AREA_LOCATION.test(zone)) {
    ctx.addIssue({
      code: "custom",
      message:
        "must be `UTC` or an IANA Area/Location name such as `America/New_York` (no offsets or abbreviations)",
    });
    return;
  }
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zone });
  } catch {
    ctx.addIssue({ code: "custom", message: "is not a time zone this runtime recognises" });
  }
});
export type TimeZone = z.infer<typeof TimeZone>;

/** Problems with one day's opening intervals (sorted, separated, each start before its end). */
export function dayHoursProblems(intervals: readonly (readonly [string, string])[]): string[] {
  const problems: string[] = [];
  intervals.forEach(([start, end], i) => {
    if (start >= end)
      problems.push(`interval ${i + 1}: start must be before end (no overnight intervals)`);
    const previous = intervals[i - 1];
    if (previous !== undefined && previous[1] >= start) {
      problems.push(
        `interval ${i + 1}: intervals must be in order with a break between them (merge touching or overlapping intervals)`,
      );
    }
  });
  return problems;
}

const DayHours = z
  .array(z.tuple([TimeOfDay, TimeOfDay]))
  .max(4)
  .superRefine((intervals, ctx) => {
    for (const message of dayHoursProblems(intervals)) ctx.addIssue({ code: "custom", message });
  });

const [mon, tue, wed, thu, fri, sat, sun] = WEEKDAYS;

/** All seven days are required; `[]` means closed. Named days avoid 0 = Sunday vs ISO 1 = Monday. */
export const WeeklyHours = z.strictObject({
  [mon]: DayHours,
  [tue]: DayHours,
  [wed]: DayHours,
  [thu]: DayHours,
  [fri]: DayHours,
  [sat]: DayHours,
  [sun]: DayHours,
});
export type WeeklyHours = z.infer<typeof WeeklyHours>;

/** Whole days from `from` to `to` (both `YYYY-MM-DD`); negative when `to` is earlier. */
export function daysBetween(from: string, to: string): number {
  return (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000;
}
