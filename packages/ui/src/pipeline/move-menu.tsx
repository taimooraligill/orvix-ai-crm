import GripVertical from "lucide-react/icons/grip-vertical";
import type { ComponentProps, ReactNode } from "react";
import { buttonVariants } from "../components/button";
import {
  Menu,
  MenuContent,
  MenuGroup,
  MenuGroupLabel,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuTrigger,
} from "../components/menu";
import { cn, type DataAttributes } from "../lib/cn";

/**
 * "Move to…" (ADR-0019 D3): the menu every board card, table row and detail view carries. It's the
 * keyboard, screen-reader and single-tap way to move an item (WCAG 2.1.1 and 2.5.7); dragging is
 * the shortcut. The options are a radio group with the current one checked; choosing another
 * closes the menu and calls `onMove` once. Extra items (e.g. "Open details") follow a separator.
 */
export interface MoveMenuProps {
  /** The trigger's name, e.g. "Move Nadia Brooks, now in Showing booked". */
  label: string;
  /** The group heading inside the menu, e.g. "Move to". */
  groupLabel: string;
  value: string;
  options: readonly { value: string; label: string }[];
  onMove: (value: string) => void;
  /** Items after a separator. */
  children?: ReactNode;
  /** `icon`: a grip button (cards); `button`: a smoked capsule with the current value (details). */
  variant?: "icon" | "button";
  /** Extra props for the trigger (`data-*` hooks for focus restore). */
  triggerProps?: Omit<ComponentProps<"button">, "children" | "type"> & DataAttributes;
  disabled?: boolean;
}

export function MoveMenu({
  label,
  groupLabel,
  value,
  options,
  onMove,
  children,
  variant = "icon",
  triggerProps,
  disabled,
}: MoveMenuProps) {
  const current = options.find((o) => o.value === value)?.label ?? value;
  return (
    <Menu>
      <MenuTrigger
        aria-label={label}
        disabled={disabled}
        data-slot="move-menu-trigger"
        className={cn(
          variant === "icon"
            ? "hit-area inline-grid size-8 place-items-center rounded-[calc(var(--r-control)-4px)] text-muted-foreground transition-[color,background-color,border-color] duration-(--d1) ease-standard hover:bg-neutral-3 hover:text-foreground data-popup-open:bg-neutral-3 data-popup-open:text-foreground pointer-coarse:size-11 [&_svg]:size-4"
            : buttonVariants({ variant: "smoked", size: "sm" }),
        )}
        {...triggerProps}
      >
        {variant === "icon" ? (
          <GripVertical aria-hidden="true" />
        ) : (
          <>
            <span>{current}</span>
            <GripVertical aria-hidden="true" className="size-3.5 opacity-70" />
          </>
        )}
      </MenuTrigger>
      <MenuContent align="end" className="min-w-56">
        <MenuGroup>
          <MenuGroupLabel>{groupLabel}</MenuGroupLabel>
          <MenuRadioGroup
            value={value}
            onValueChange={(next) => {
              const chosen = String(next);
              if (chosen !== value) onMove(chosen);
            }}
          >
            {options.map((option) => (
              <MenuRadioItem
                key={option.value}
                value={option.value}
                closeOnClick
                data-slot="move-menu-option"
                data-value={option.value}
              >
                {option.label}
              </MenuRadioItem>
            ))}
          </MenuRadioGroup>
        </MenuGroup>
        {children ? (
          <>
            <MenuSeparator />
            {children}
          </>
        ) : null}
      </MenuContent>
    </Menu>
  );
}
