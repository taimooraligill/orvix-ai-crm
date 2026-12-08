import type { ComponentProps } from "react";
import { cn } from "../lib/cn";

/** Skeleton (design-system §11): shimmer over 1.6 s, static with reduced motion. Decorative. */
export function Skeleton({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      aria-hidden="true"
      data-slot="skeleton"
      className={cn("skeleton rounded-control", className)}
      {...props}
    />
  );
}
