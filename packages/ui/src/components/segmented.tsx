import { Radio as RadioPrimitive } from "@base-ui/react/radio";
import { RadioGroup as RadioGroupPrimitive } from "@base-ui/react/radio-group";
import { type ReactNode, useCallback, useLayoutEffect, useRef, useState } from "react";
import { cn } from "../lib/cn";

/**
 * Sliding glass switcher (design-system §11): a segmented `radiogroup` whose glass lens measures
 * the chosen item and springs to it. Roving tabindex and arrow keys come from Base UI's RadioGroup;
 * `onValueChange` fires on user input only, never on a programmatic `value` change. The lens is
 * positioned from the inline-start edge, so RTL mirrors it.
 */
export interface SegmentedOption<T extends string> {
  value: T;
  label: ReactNode;
  disabled?: boolean;
}

export interface SegmentedProps<T extends string> {
  /** Accessible name of the group. */
  label: string;
  value: T;
  onValueChange: (value: T) => void;
  options: readonly SegmentedOption<T>[];
  size?: "sm" | "md";
  className?: string;
}

interface Lens {
  offset: number;
  width: number;
}

export function Segmented<T extends string>({
  label,
  value,
  onValueChange,
  options,
  size = "md",
  className,
}: SegmentedProps<T>) {
  const root = useRef<HTMLDivElement>(null);
  const [lens, setLens] = useState<Lens | null>(null);
  const [ready, setReady] = useState(false);

  const measure = useCallback(() => {
    const group = root.current;
    const item = group?.querySelector<HTMLElement>("[data-checked]");
    if (!group || !item) return setLens(null);
    const g = group.getBoundingClientRect();
    const i = item.getBoundingClientRect();
    const rtl = getComputedStyle(group).direction === "rtl";
    const border = Number.parseFloat(getComputedStyle(group).borderInlineStartWidth);
    // The lens scrolls with the items, so what is scrolled away counts too (negative in RTL).
    const from = group.scrollLeft;
    setLens({
      offset: from + (rtl ? i.right - g.right + border : i.left - g.left - border),
      width: i.width,
    });
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: re-measure when the value changes.
  useLayoutEffect(() => {
    measure();
  }, [measure, value]);

  useLayoutEffect(() => {
    const group = root.current;
    if (!group) return;
    const observer = new ResizeObserver(() => measure());
    observer.observe(group);
    // Springs only after the first placement, so nothing animates on load.
    const frame = requestAnimationFrame(() => setReady(true));
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [measure]);

  return (
    <RadioGroupPrimitive
      ref={root}
      aria-label={label}
      value={value}
      onValueChange={(next) => onValueChange(next as T)}
      data-slot="segmented"
      className={cn(
        "relative inline-flex items-stretch rounded-capsule border border-border bg-neutral-2 p-0.5",
        className,
      )}
    >
      {lens ? (
        <span
          aria-hidden="true"
          data-slot="segmented-lens"
          className={cn(
            "absolute inset-y-0.5 start-0 rounded-capsule border border-glass-border bg-surface shadow-[inset_0_1px_0_var(--glass-edge),0_1px_3px_rgb(0_0_0/0.12)] dark:bg-[rgb(255_255_255/0.09)]",
            ready && "transition-[translate,width] duration-[465ms] ease-spring",
          )}
          style={{ width: lens.width, translate: `${lens.offset}px 0` }}
        />
      ) : null}
      {options.map((o) => (
        <RadioPrimitive.Root
          key={o.value}
          value={o.value}
          disabled={o.disabled}
          data-slot="segmented-item"
          className={cn(
            // Never narrower than its words: a group without the room scrolls, if its host lets it.
            "relative z-[1] inline-flex shrink-0 cursor-pointer select-none items-center justify-center gap-1.5 whitespace-nowrap rounded-capsule font-[560] text-muted-foreground transition-[color,background-color,border-color] duration-(--d1) ease-standard",
            "hover:text-foreground data-checked:text-foreground data-disabled:cursor-not-allowed data-disabled:opacity-50 [&_svg]:size-4",
            size === "sm"
              ? "h-7 min-w-7 px-3 text-small pointer-coarse:min-h-11 pointer-coarse:min-w-11"
              : "h-[max(1.5rem,calc(2.25rem*var(--space)))] min-w-9 px-4 text-ui pointer-coarse:min-h-11 pointer-coarse:min-w-11",
          )}
        >
          {o.label}
        </RadioPrimitive.Root>
      ))}
    </RadioGroupPrimitive>
  );
}
