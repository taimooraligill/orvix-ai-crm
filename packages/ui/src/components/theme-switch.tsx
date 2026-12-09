import { Switch as SwitchPrimitive } from "@base-ui/react/switch";
import { useEffect, useState, useSyncExternalStore } from "react";
import { resolvedMode, setAppearance } from "../appearance/appearance";
import { cn } from "../lib/cn";

/**
 * Solar / Lunar theme switch (design-system §11): a capsule whose knob slides on `--spring-soft`,
 * a warm sun in light mode and a cool moon with a soft halo in dark; stars fade in. `role="switch"`,
 * checked = dark. Uncontrolled, it follows the painted mode (`<html data-mode>`, so `System` shows
 * the current mode) and stores an explicit choice when switched.
 */
export interface ThemeSwitchProps {
  /** Accessible name. */
  label?: string;
  checked?: boolean;
  onCheckedChange?: (dark: boolean) => void;
  className?: string;
}

function subscribePaintedMode(onChange: () => void): () => void {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-mode"] });
  return () => observer.disconnect();
}

const paintedDark = () => resolvedMode() === "dark";
/** The HTML default (design-system §13: Dark) is what a prerendered page carries. */
const serverDark = () => true;

/**
 * The painted mode (`<html data-mode>`), safe to prerender and hydrate (ADR-0017 "Revision 1.7"):
 * the server snapshot is the HTML default, and the client snapshot follows the attribute. A switch
 * by the user shows at once (`pending`) while the View Transition applies the mode a frame later.
 */
function usePaintedDark(): {
  dark: boolean;
  pending: boolean | null;
  flip: (dark: boolean) => void;
} {
  const painted = useSyncExternalStore(subscribePaintedMode, paintedDark, serverDark);
  const [pending, setPending] = useState<boolean | null>(null);
  useEffect(() => {
    if (pending !== null && pending === painted) setPending(null);
  }, [pending, painted]);
  return { dark: pending ?? painted, pending, flip: setPending };
}

export function ThemeSwitch({
  label = "Dark mode",
  checked,
  onCheckedChange,
  className,
}: ThemeSwitchProps) {
  const painted = usePaintedDark();
  const followsMode = checked === undefined;
  const dark = checked ?? painted.dark;
  return (
    <SwitchPrimitive.Root
      data-slot="theme-switch"
      aria-label={label}
      checked={dark}
      onCheckedChange={(next) => {
        if (onCheckedChange) return onCheckedChange(next);
        painted.flip(next);
        setAppearance({ mode: next ? "dark" : "light" });
      }}
      // Uncontrolled, the look follows `<html data-mode>` (set by the head script before the first
      // paint), so a prerendered switch is right before hydration; `data-pending` shows a switch in
      // flight. Controlled switches use `data-checked` (components.css).
      data-follow-mode={followsMode ? "" : undefined}
      data-pending={
        followsMode && painted.pending !== null ? (painted.pending ? "dark" : "light") : undefined
      }
      className={cn("theme-switch hit-area pointer-coarse:my-[7px]", className)}
    >
      <span aria-hidden="true" className="theme-switch-stars" />
      <SwitchPrimitive.Thumb className="theme-switch-knob" />
    </SwitchPrimitive.Root>
  );
}
