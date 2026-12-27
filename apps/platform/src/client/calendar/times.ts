import { minutesOfDay, timeOfMinutes } from "@orvix-ai-crm/core";
import { type Clock, clockTime } from "./format";
import type { CalendarSpec } from "./spec";

/**
 * The time picker's options (1.11b, B8): every step of the vertical's own grid (`slotStepMin`),
 * listed from two hours before the earliest opening round to the time before it, so the likely ones
 * come first. `keep` adds stored times that aren't on the grid, in their place: the contract allows
 * any `HH:MM`, and a stored time stays a choice until it's changed.
 */
export function pickerTimes(
  spec: Clock & Pick<CalendarSpec, "slotStepMin" | "openMinutes">,
  keep: readonly (string | null)[] = [],
): { value: string; label: string }[] {
  const step = spec.slotStepMin;
  const start = Math.floor(Math.max(0, spec.openMinutes[0] - 120) / step) * step;
  const minutes = new Set(Array.from({ length: 1440 / step }, (_, i) => i * step));
  for (const time of keep) if (time !== null) minutes.add(minutesOfDay(time));
  const order = (m: number) => (m - start + 1440) % 1440;
  return [...minutes]
    .sort((a, b) => order(a) - order(b))
    .map((m) => ({ value: timeOfMinutes(m), label: clockTime(spec, m) }));
}
