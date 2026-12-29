import type { ReactNode } from "react";
import { cn } from "../lib/cn";

/**
 * A demo's notice not to enter real personal details (ADR-0023, design-system §11): it stands before
 * the field it's about, in the normal text colour, and can't be closed. A form gives it an `id` and
 * names that once, in its first text field's `aria-describedby`, so a screen reader reads it once.
 */
export function DemoNotice({
  id,
  children,
  className,
}: {
  id: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <p
      id={id}
      data-slot="demo-notice"
      className={cn("m-0 max-w-[62ch] text-foreground text-small", className)}
    >
      {children}
    </p>
  );
}
