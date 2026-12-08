import { Radio as RadioPrimitive } from "@base-ui/react/radio";
import { RadioGroup as RadioGroupPrimitive } from "@base-ui/react/radio-group";
import { cn } from "../lib/cn";

/** Radio group (Base UI): one tab stop, arrow keys move the selection. */
export function RadioGroup({ className, ...props }: RadioGroupPrimitive.Props) {
  return (
    <RadioGroupPrimitive
      data-slot="radio-group"
      className={cn("grid gap-3", className)}
      {...props}
    />
  );
}

export function Radio({ className, ...props }: RadioPrimitive.Root.Props) {
  return (
    <RadioPrimitive.Root
      data-slot="radio"
      className={cn(
        "hit-area peer inline-flex size-[1.125rem] shrink-0 items-center justify-center rounded-capsule border border-input bg-surface",
        "transition-[border-color] duration-(--d1) ease-standard hover:border-muted-foreground",
        "data-checked:btn-gloss data-checked:btn-primary data-checked:border-transparent data-invalid:border-danger-text data-disabled:cursor-not-allowed data-disabled:opacity-55",
        className,
      )}
      {...props}
    >
      <RadioPrimitive.Indicator
        data-slot="radio-indicator"
        className="size-1.5 rounded-capsule bg-primary-foreground transition-[scale] duration-(--d1) ease-spring data-starting-style:scale-0"
      />
    </RadioPrimitive.Root>
  );
}
