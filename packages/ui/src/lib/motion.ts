/**
 * Motion facts for script-driven animation (design-system §10). CSS transitions already collapse
 * under reduced motion (`motion.css`), but Web Animations and drag-and-drop drop animations don't
 * read CSS, so they ask here first. Browser-only: call from effects and event handlers.
 */

/** The in-app "Reduced" setting (`<html data-motion="reduced">`) or the OS preference. */
export function prefersReducedMotion(): boolean {
  if (typeof document === "undefined") return true;
  if (document.documentElement.getAttribute("data-motion") === "reduced") return true;
  return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
}

/** A spring token's `linear()` easing as computed (Web Animations can't read `var()`). */
export function springEasing(name: "spring" | "spring-soft", from?: Element): string {
  const value =
    typeof document === "undefined"
      ? ""
      : getComputedStyle(from ?? document.documentElement)
          .getPropertyValue(`--ease-${name}`)
          .trim();
  return value || "cubic-bezier(0.16, 1, 0.3, 1)";
}
