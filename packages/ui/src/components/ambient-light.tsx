import type { ComponentProps, CSSProperties } from "react";
import { cn } from "../lib/cn";

/**
 * Ambient light (design-system §9): three brand blooms drifting behind the content (26–38 s),
 * opacity = `--glow` (default 0.35). Decorative; static under reduced motion, hidden in forced
 * colours. `intensity` overrides `--glow` for this subtree.
 */
export interface AmbientLightProps extends ComponentProps<"div"> {
  intensity?: number;
}

export function AmbientLight({ intensity, className, style, ...props }: AmbientLightProps) {
  const glow =
    intensity === undefined
      ? undefined
      : ({ "--glow": String(Math.min(1, Math.max(0, intensity))) } as CSSProperties);
  return (
    <div
      data-slot="ambient-light"
      className={cn("ambient", className)}
      style={glow ? { ...glow, ...style } : style}
      {...props}
    />
  );
}
