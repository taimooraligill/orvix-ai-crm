import type { ComponentProps } from "react";
import { cn } from "../lib/cn";

/** A keyboard key, as in "⌘ K" hints. */
export function Kbd({ className, ...props }: ComponentProps<"kbd">) {
  return (
    <kbd
      data-slot="kbd"
      className={cn(
        "inline-flex h-5 min-w-5 items-center justify-center rounded-[6px] border border-border bg-surface-2 px-1.5 font-[560] font-sans text-[0.6875rem] text-muted-foreground leading-none shadow-[inset_0_-1px_0_var(--border)]",
        className,
      )}
      {...props}
    />
  );
}

export function KbdGroup({ className, ...props }: ComponentProps<"span">) {
  return (
    <span
      data-slot="kbd-group"
      className={cn("inline-flex items-center gap-1", className)}
      {...props}
    />
  );
}
