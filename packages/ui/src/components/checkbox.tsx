import { Checkbox as CheckboxPrimitive } from "@base-ui/react/checkbox";
import Check from "lucide-react/icons/check";
import Minus from "lucide-react/icons/minus";
import { cn } from "../lib/cn";

/** Checkbox (Base UI): an 18 px box with a 24 px hit area (44 px on touch); indeterminate supported. */
export function Checkbox({ className, ...props }: CheckboxPrimitive.Root.Props) {
  return (
    <CheckboxPrimitive.Root
      data-slot="checkbox"
      className={cn(
        "hit-area peer inline-flex size-[1.125rem] shrink-0 items-center justify-center rounded-[5px] border border-input bg-surface text-primary-foreground",
        "transition-[background-color,border-color] duration-(--d1) ease-standard hover:border-muted-foreground",
        "data-checked:btn-gloss data-checked:btn-primary data-checked:border-transparent data-indeterminate:btn-gloss data-indeterminate:btn-primary data-indeterminate:border-transparent",
        "data-invalid:border-danger-text data-disabled:cursor-not-allowed data-disabled:opacity-55",
        className,
      )}
      {...props}
    >
      <CheckboxPrimitive.Indicator
        data-slot="checkbox-indicator"
        className="flex items-center justify-center transition-[opacity,scale] duration-(--d1) ease-spring data-ending-style:scale-50 data-starting-style:scale-50 data-ending-style:opacity-0 data-starting-style:opacity-0"
        render={(indicatorProps, state) => (
          <span {...indicatorProps}>
            {state.indeterminate ? (
              <Minus aria-hidden="true" className="size-3.5" strokeWidth={3} />
            ) : (
              <Check aria-hidden="true" className="size-3.5" strokeWidth={3} />
            )}
          </span>
        )}
      />
    </CheckboxPrimitive.Root>
  );
}
