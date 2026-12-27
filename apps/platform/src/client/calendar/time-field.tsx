import { TimePicker } from "@orvix-ai-crm/ui";
import { useMemo } from "react";
import type { CalendarSpec } from "./spec";
import { pickerTimes } from "./times";

/**
 * A time in the office's clock (1.11b, ADR-0021 B8), on the vertical's own steps. A stored time off
 * them is a choice of its own until another one is picked.
 */
export function TimeField({
  id,
  spec,
  value,
  onChange,
  placeholder,
  className,
}: {
  id: string;
  spec: CalendarSpec;
  value: string | null;
  onChange: (value: string | null) => void;
  placeholder?: string;
  className?: string;
}) {
  const options = useMemo(() => pickerTimes(spec, [value]), [spec, value]);
  const step = spec.slotStepMin === 60 ? "an hour" : `${spec.slotStepMin} minutes`;
  return (
    <TimePicker
      id={id}
      value={value}
      options={options}
      onValueChange={onChange}
      placeholder={placeholder}
      emptyText={`No times match. Times go in steps of ${step}.`}
      className={className}
    />
  );
}
