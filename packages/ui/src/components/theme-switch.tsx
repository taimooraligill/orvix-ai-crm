import { Switch as SwitchPrimitive } from "@base-ui/react/switch";
import { useEffect, useState } from "react";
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

/** The painted mode; flips optimistically on input (the View Transition applies it a frame later). */
function usePaintedDark(): [boolean, (dark: boolean) => void] {
  const [dark, setDark] = useState(() => resolvedMode() === "dark");
  useEffect(() => {
    const observer = new MutationObserver(() => setDark(resolvedMode() === "dark"));
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-mode"],
    });
    return () => observer.disconnect();
  }, []);
  return [dark, setDark];
}

export function ThemeSwitch({
  label = "Dark mode",
  checked,
  onCheckedChange,
  className,
}: ThemeSwitchProps) {
  const [paintedDark, setPaintedDark] = usePaintedDark();
  const dark = checked ?? paintedDark;
  return (
    <SwitchPrimitive.Root
      data-slot="theme-switch"
      aria-label={label}
      checked={dark}
      onCheckedChange={(next) => {
        if (onCheckedChange) return onCheckedChange(next);
        setPaintedDark(next);
        setAppearance({ mode: next ? "dark" : "light" });
      }}
      className={cn("theme-switch hit-area pointer-coarse:my-[7px]", className)}
    >
      <span aria-hidden="true" className="theme-switch-stars" />
      <SwitchPrimitive.Thumb className="theme-switch-knob" />
    </SwitchPrimitive.Root>
  );
}
