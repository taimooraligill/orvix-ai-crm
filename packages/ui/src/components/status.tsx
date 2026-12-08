import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "../lib/cn";

/**
 * Status capsules (design-system §4, §11): glossy success, danger, warning and Replay; a dashed
 * "Demo" chip for sample data; a pulsing live dot. Labels are always text, so colour is never the
 * only signal. Shared status colours, not brand colours.
 */
export const statusVariants = cva(
  "inline-flex h-6 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-capsule px-2.5 font-[600] text-caption leading-none [&_svg]:size-3.5 [&_svg]:shrink-0",
  {
    variants: {
      tone: {
        success: "status-gloss bg-success text-white",
        danger: "status-gloss bg-danger text-white",
        warning: "status-gloss bg-warning text-white",
        replay: "status-gloss bg-replay text-white",
        demo: "border border-muted-foreground border-dashed text-muted-foreground",
        neutral: "border border-border bg-surface-2 text-foreground",
        live: "border border-border bg-surface-2 text-foreground",
      },
    },
    defaultVariants: { tone: "neutral" },
  },
);

export type StatusTone = NonNullable<VariantProps<typeof statusVariants>["tone"]>;

export interface StatusBadgeProps
  extends ComponentProps<"span">,
    VariantProps<typeof statusVariants> {}

export function StatusBadge({ className, tone, children, ...props }: StatusBadgeProps) {
  return (
    <span
      data-slot="status"
      data-tone={tone ?? "neutral"}
      className={cn(statusVariants({ tone }), className)}
      {...props}
    >
      {tone === "live" ? <LiveDot /> : null}
      {children}
    </span>
  );
}

/** A pulsing dot in the shared live colour; decorative, so pair it with text. */
export function LiveDot({ className, ...props }: ComponentProps<"span">) {
  return <span aria-hidden="true" className={cn("live-dot", className)} {...props} />;
}
