import { Popover as PopoverPrimitive } from "@base-ui/react/popover";
import { cn } from "../lib/cn";
import { usePortalContainer } from "../lib/scope";

/**
 * Popup motion shared by Popover, Menu, Select and Tooltip: scale and fade from the anchor on the
 * snappy spring (Base UI `data-starting-style` / `data-ending-style`); exits are quicker.
 */
export const popupMotion =
  "origin-(--transform-origin) transition-[opacity,scale] duration-[465ms] ease-spring data-ending-style:duration-(--d1) data-ending-style:ease-standard data-starting-style:scale-95 data-ending-style:scale-95 data-starting-style:opacity-0 data-ending-style:opacity-0";

export const Popover = PopoverPrimitive.Root;
export const PopoverTrigger = PopoverPrimitive.Trigger;
export const PopoverClose = PopoverPrimitive.Close;

export function PopoverContent({
  className,
  side,
  sideOffset = 8,
  align = "center",
  ...props
}: PopoverPrimitive.Popup.Props &
  Pick<PopoverPrimitive.Positioner.Props, "side" | "sideOffset" | "align">) {
  const container = usePortalContainer();
  return (
    <PopoverPrimitive.Portal container={container}>
      <PopoverPrimitive.Positioner
        side={side}
        sideOffset={sideOffset}
        align={align}
        className="z-50"
      >
        <PopoverPrimitive.Popup
          data-slot="popover-content"
          className={cn(
            "glass grid w-72 max-w-(--available-width) gap-2 rounded-panel p-4 text-foreground outline-none",
            popupMotion,
            className,
          )}
          {...props}
        />
      </PopoverPrimitive.Positioner>
    </PopoverPrimitive.Portal>
  );
}

export function PopoverTitle({ className, ...props }: PopoverPrimitive.Title.Props) {
  return (
    <PopoverPrimitive.Title
      className={cn("font-[620] text-[0.9375rem] text-foreground", className)}
      {...props}
    />
  );
}

export function PopoverDescription({ className, ...props }: PopoverPrimitive.Description.Props) {
  return (
    <PopoverPrimitive.Description
      className={cn("text-muted-foreground text-small", className)}
      {...props}
    />
  );
}
