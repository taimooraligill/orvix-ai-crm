import Minus from "lucide-react/icons/minus";
import Plus from "lucide-react/icons/plus";
import { type ComponentProps, useRef, useState } from "react";
import { cn } from "../lib/cn";
import { prefersReducedMotion } from "../lib/motion";
import { IconButton } from "./button";
import { Input } from "./field";

/**
 * Stepper (design-system §11; 1.10a, ADR-0020 U8): a text field (`inputmode="numeric"`, typing
 * works) between "Decrease <label>" and "Increase <label>" buttons. A press rolls the value in its
 * direction (old out to −100 %, new in from +100 %); at a limit the control nudges 5 px instead.
 * No roll or nudge under reduced motion. Use it inside a `Field` (its label names the field). The
 * ring is drawn on the value's frame, because the rolling text is clipped by it.
 */

export interface StepperProps
  extends Omit<ComponentProps<typeof Input>, "value" | "onChange" | "defaultValue" | "type"> {
  value: string;
  onValueChange: (value: string) => void;
  min: number;
  max: number;
  step?: number;
  /** The field's label, for the buttons' names ("Increase Bedrooms"). */
  label: string;
}

function parse(text: string): number | undefined {
  const compact = text.trim().replace(/[\s,]/g, "");
  return /^-?\d+(?:\.\d+)?$/.test(compact) ? Number(compact) : undefined;
}

export function Stepper({
  value,
  onValueChange,
  min,
  max,
  step = 1,
  label,
  className,
  ...inputProps
}: StepperProps) {
  const group = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  // The latest value, so presses closer together than a render still step from each other.
  const latest = useRef(value);
  latest.current = value;
  const [roll, setRoll] = useState<{ dir: "up" | "down"; from: string; key: number } | null>(null);
  const nudge = (dir: 1 | -1) => {
    if (prefersReducedMotion()) return;
    group.current?.animate(
      [{ translate: "0 0" }, { translate: `${dir * 5}px 0` }, { translate: "0 0" }],
      { duration: 220, easing: "cubic-bezier(0.2, 0, 0, 1)" },
    );
  };
  const bump = (dir: 1 | -1) => {
    const shown = latest.current;
    const current = parse(shown);
    const base = current ?? (dir === 1 ? min - step : min + step);
    const next = Math.min(max, Math.max(min, Math.round((base + dir * step) * 1e6) / 1e6));
    if (current !== undefined && next === current) {
      nudge(dir);
      return;
    }
    latest.current = String(next);
    onValueChange(String(next));
    if (prefersReducedMotion()) return;
    setRoll({ dir: dir === 1 ? "up" : "down", from: shown, key: performance.now() });
    input.current?.animate(
      [{ translate: `0 ${dir === 1 ? 100 : -100}%`, color: "transparent" }, { translate: "0 0" }],
      { duration: 220, easing: "cubic-bezier(0.2, 0, 0, 1)" },
    );
  };
  return (
    <div
      ref={group}
      data-slot="stepper"
      className={cn("flex min-w-0 items-stretch gap-1.5", className)}
    >
      <IconButton label={`Decrease ${label}`} variant="smoked" onClick={() => bump(-1)}>
        <Minus />
      </IconButton>
      <div
        data-slot="stepper-frame"
        className="stepper-frame relative min-w-0 flex-1 border border-input bg-surface transition-[border-color,box-shadow] duration-(--d1) ease-standard hover:border-muted-foreground has-[>input[data-invalid]]:border-danger-text has-[>input[data-invalid]]:shadow-[0_0_0_1px_var(--danger-text)]"
      >
        <Input
          {...inputProps}
          ref={input}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          value={value}
          onChange={(event) => onValueChange(event.currentTarget.value)}
          className="border-transparent bg-transparent text-center tabular-nums hover:border-transparent data-invalid:border-transparent data-invalid:shadow-none"
        />
        {roll ? (
          <span
            aria-hidden="true"
            key={roll.key}
            data-dir={roll.dir}
            className="stepper-out pointer-events-none absolute inset-0 grid place-items-center text-foreground text-ui tabular-nums"
            onAnimationEnd={() => setRoll(null)}
          >
            {roll.from}
          </span>
        ) : null}
      </div>
      <IconButton label={`Increase ${label}`} variant="smoked" onClick={() => bump(1)}>
        <Plus />
      </IconButton>
    </div>
  );
}
