import { Switch as SwitchPrimitive } from "@base-ui/react/switch";
import { cn } from "../lib/cn";

/** Switch (Base UI): a capsule whose knob springs across (`--spring`); mirrored in RTL. */
export function Switch({ className, ...props }: SwitchPrimitive.Root.Props) {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      className={cn(
        "hit-area peer inline-flex h-5 w-9 shrink-0 items-center rounded-capsule border border-input bg-neutral-4 p-0.5",
        "transition-[background-color,border-color] duration-(--d2) ease-standard hover:border-muted-foreground",
        "data-checked:btn-gloss data-checked:btn-primary data-checked:border-transparent",
        "data-invalid:border-danger-text data-disabled:cursor-not-allowed data-disabled:opacity-55",
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        data-slot="switch-thumb"
        className="block size-3.5 rounded-capsule bg-white shadow-[0_1px_2px_rgb(0_0_0/0.3)] transition-[translate] duration-[465ms] ease-spring data-checked:translate-x-4 rtl:data-checked:-translate-x-4"
      />
    </SwitchPrimitive.Root>
  );
}
