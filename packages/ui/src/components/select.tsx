import { Select as SelectPrimitive } from "@base-ui/react/select";
import Check from "lucide-react/icons/check";
import ChevronsUpDown from "lucide-react/icons/chevrons-up-down";
import { cn } from "../lib/cn";
import { usePortalContainer } from "../lib/scope";
import { popupMotion } from "./popover";

/** Select (Base UI): a field-styled trigger and a glass list; the item aligns with the trigger. */
export const Select = SelectPrimitive.Root;

export function SelectTrigger({ className, children, ...props }: SelectPrimitive.Trigger.Props) {
  return (
    <SelectPrimitive.Trigger
      data-slot="select-trigger"
      className={cn(
        "inline-flex h-[max(1.5rem,calc(2.5rem*var(--space)))] w-full min-w-0 items-center justify-between gap-2 rounded-control border border-input bg-surface px-3 text-foreground text-ui pointer-coarse:min-h-11",
        "transition-[border-color] duration-(--d1) ease-standard hover:border-muted-foreground data-popup-open:border-muted-foreground",
        "data-invalid:border-danger-text data-disabled:cursor-not-allowed data-disabled:opacity-55",
        className,
      )}
      {...props}
    >
      {children}
      <SelectPrimitive.Icon className="text-muted-foreground">
        <ChevronsUpDown aria-hidden="true" className="size-4" />
      </SelectPrimitive.Icon>
    </SelectPrimitive.Trigger>
  );
}

export function SelectValue({ className, ...props }: SelectPrimitive.Value.Props) {
  return (
    <SelectPrimitive.Value
      data-slot="select-value"
      className={cn("truncate data-placeholder:text-muted-foreground", className)}
      {...props}
    />
  );
}

export function SelectContent({
  className,
  children,
  sideOffset = 6,
  alignItemWithTrigger = true,
  ...props
}: SelectPrimitive.Popup.Props &
  Pick<
    SelectPrimitive.Positioner.Props,
    "side" | "sideOffset" | "align" | "alignItemWithTrigger"
  >) {
  const container = usePortalContainer();
  return (
    <SelectPrimitive.Portal container={container}>
      <SelectPrimitive.Positioner
        sideOffset={sideOffset}
        alignItemWithTrigger={alignItemWithTrigger}
        className="z-50 outline-none"
      >
        <SelectPrimitive.Popup
          data-slot="select-content"
          className={cn(
            "glass max-h-(--available-height) min-w-(--anchor-width) overflow-y-auto rounded-control p-1 text-foreground",
            popupMotion,
            "data-[side=none]:data-starting-style:scale-100 data-[side=none]:data-ending-style:scale-100",
            className,
          )}
          {...props}
        >
          <SelectPrimitive.List>{children}</SelectPrimitive.List>
        </SelectPrimitive.Popup>
      </SelectPrimitive.Positioner>
    </SelectPrimitive.Portal>
  );
}

export function SelectItem({ className, children, ...props }: SelectPrimitive.Item.Props) {
  return (
    <SelectPrimitive.Item
      data-slot="select-item"
      className={cn(
        "grid min-h-9 cursor-default grid-cols-[1rem_1fr] items-center gap-2 rounded-[calc(var(--r-control)-4px)] py-1.5 ps-2 pe-3 text-ui outline-none pointer-coarse:min-h-11",
        "data-highlighted:bg-soft data-highlighted:text-soft-foreground data-disabled:opacity-50",
        className,
      )}
      {...props}
    >
      <SelectPrimitive.ItemIndicator className="col-start-1">
        <Check aria-hidden="true" className="size-4" />
      </SelectPrimitive.ItemIndicator>
      <SelectPrimitive.ItemText className="col-start-2 truncate">
        {children}
      </SelectPrimitive.ItemText>
    </SelectPrimitive.Item>
  );
}

export function SelectGroupLabel({ className, ...props }: SelectPrimitive.GroupLabel.Props) {
  return (
    <SelectPrimitive.GroupLabel
      className={cn("eyebrow px-2 pt-2 pb-1 text-muted-foreground", className)}
      {...props}
    />
  );
}

export const SelectGroup = SelectPrimitive.Group;

export function SelectSeparator({ className, ...props }: SelectPrimitive.Separator.Props) {
  return (
    <SelectPrimitive.Separator className={cn("mx-1 my-1 h-px bg-border", className)} {...props} />
  );
}
