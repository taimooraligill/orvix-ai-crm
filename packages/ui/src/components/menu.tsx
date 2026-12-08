import { Menu as MenuPrimitive } from "@base-ui/react/menu";
import Check from "lucide-react/icons/check";
import type { ComponentProps } from "react";
import { cn } from "../lib/cn";
import { usePortalContainer } from "../lib/scope";
import { popupMotion } from "./popover";

/** Menu (Base UI): a glass list; arrows, typeahead, Enter, Esc; checkbox and radio items. */
export const Menu = MenuPrimitive.Root;
export const MenuTrigger = MenuPrimitive.Trigger;
export const MenuGroup = MenuPrimitive.Group;
export const MenuRadioGroup = MenuPrimitive.RadioGroup;

export function MenuContent({
  className,
  side,
  sideOffset = 6,
  align = "start",
  ...props
}: MenuPrimitive.Popup.Props &
  Pick<MenuPrimitive.Positioner.Props, "side" | "sideOffset" | "align">) {
  const container = usePortalContainer();
  return (
    <MenuPrimitive.Portal container={container}>
      <MenuPrimitive.Positioner
        side={side}
        sideOffset={sideOffset}
        align={align}
        className="z-50 outline-none"
      >
        <MenuPrimitive.Popup
          data-slot="menu-content"
          className={cn(
            "glass max-h-(--available-height) min-w-52 overflow-y-auto rounded-control p-1 text-foreground outline-none",
            popupMotion,
            className,
          )}
          {...props}
        />
      </MenuPrimitive.Positioner>
    </MenuPrimitive.Portal>
  );
}

const item = [
  "flex min-h-9 cursor-default select-none items-center gap-2.5 rounded-[calc(var(--r-control)-4px)] px-2.5 py-1.5 text-ui outline-none pointer-coarse:min-h-11",
  "data-highlighted:bg-soft data-highlighted:text-soft-foreground data-disabled:opacity-50",
  "[&_svg]:size-4 [&_svg]:shrink-0",
].join(" ");

export interface MenuItemProps extends MenuPrimitive.Item.Props {
  tone?: "default" | "danger";
}

export function MenuItem({ className, tone = "default", ...props }: MenuItemProps) {
  return (
    <MenuPrimitive.Item
      data-slot="menu-item"
      data-tone={tone}
      className={cn(
        item,
        tone === "danger" &&
          "text-danger-text data-highlighted:bg-[color-mix(in_srgb,var(--danger)_14%,transparent)] data-highlighted:text-danger-text",
        className,
      )}
      {...props}
    />
  );
}

export function MenuCheckboxItem({
  className,
  children,
  ...props
}: MenuPrimitive.CheckboxItem.Props) {
  return (
    <MenuPrimitive.CheckboxItem className={cn(item, "ps-2", className)} {...props}>
      <span className="flex size-4 items-center justify-center">
        <MenuPrimitive.CheckboxItemIndicator>
          <Check aria-hidden="true" />
        </MenuPrimitive.CheckboxItemIndicator>
      </span>
      {children}
    </MenuPrimitive.CheckboxItem>
  );
}

export function MenuRadioItem({ className, children, ...props }: MenuPrimitive.RadioItem.Props) {
  return (
    <MenuPrimitive.RadioItem className={cn(item, "ps-2", className)} {...props}>
      <span className="flex size-4 items-center justify-center">
        <MenuPrimitive.RadioItemIndicator className="size-1.5 rounded-capsule bg-current" />
      </span>
      {children}
    </MenuPrimitive.RadioItem>
  );
}

export function MenuGroupLabel({ className, ...props }: MenuPrimitive.GroupLabel.Props) {
  return (
    <MenuPrimitive.GroupLabel
      className={cn("eyebrow px-2.5 pt-2 pb-1 text-muted-foreground", className)}
      {...props}
    />
  );
}

export function MenuSeparator({ className, ...props }: MenuPrimitive.Separator.Props) {
  return (
    <MenuPrimitive.Separator className={cn("mx-1 my-1 h-px bg-border", className)} {...props} />
  );
}

/** A trailing shortcut hint inside an item (`aria-hidden`: the item's label is its name). */
export function MenuShortcut({ className, ...props }: ComponentProps<"span">) {
  return (
    <span
      aria-hidden="true"
      className={cn("ms-auto ps-4 font-mono text-caption text-muted-foreground", className)}
      {...props}
    />
  );
}
