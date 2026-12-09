import type { ComponentProps, MouseEvent } from "react";
import { cn } from "../lib/cn";

/**
 * "Skip to main content" (WCAG 2.4.1, ADR-0017): the first Tab stop of a layout. Off-screen until
 * focused. Activating it focuses the target (`tabIndex -1`) without changing the URL, so a client
 * router never sees a hash navigation.
 */
export interface SkipLinkProps extends ComponentProps<"a"> {
  /** `id` of the element to focus. */
  target?: string;
}

export function SkipLink({
  target = "main",
  children = "Skip to main content",
  className,
  onClick,
  ...props
}: SkipLinkProps) {
  const skip = (event: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(event);
    if (event.defaultPrevented) return;
    const el = document.getElementById(target);
    if (!el) return;
    event.preventDefault();
    el.focus({ preventScroll: true });
    el.scrollIntoView({ block: "start" });
  };
  return (
    <a
      data-slot="skip-link"
      href={`#${target}`}
      onClick={skip}
      className={cn(
        "fixed start-3 top-3 z-[100] -translate-y-[200%] rounded-capsule border border-border bg-surface px-4 py-2.5 font-[600] text-foreground text-ui shadow-float transition-[translate] duration-(--d2) ease-standard focus:translate-y-0",
        className,
      )}
      {...props}
    >
      {children}
    </a>
  );
}
