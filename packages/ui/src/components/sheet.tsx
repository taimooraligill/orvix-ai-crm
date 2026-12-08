import { Dialog as SheetPrimitive } from "@base-ui/react/dialog";
import X from "lucide-react/icons/x";
import type { ComponentProps } from "react";
import { cn } from "../lib/cn";
import { usePortalContainer } from "../lib/scope";
import { IconButton } from "./button";
import { scrim } from "./dialog";

/**
 * Sheet (a Base UI Dialog, as shadcn's Base UI sheet): a glass panel that slides in from the
 * inline end (the settings sheet, 344 px), the inline start, or the bottom (mobile). Sides are
 * logical, so RTL mirrors them. Slides on `--spring-soft`.
 */
export const Sheet = SheetPrimitive.Root;
export const SheetTrigger = SheetPrimitive.Trigger;
export const SheetClose = SheetPrimitive.Close;

const SIDES = {
  end: "inset-y-3 end-3 w-[min(21.5rem,calc(100vw-1.5rem))] rounded-panel data-starting-style:translate-x-[calc(100%+1rem)] data-ending-style:translate-x-[calc(100%+1rem)] rtl:data-starting-style:-translate-x-[calc(100%+1rem)] rtl:data-ending-style:-translate-x-[calc(100%+1rem)]",
  start:
    "inset-y-3 start-3 w-[min(21.5rem,calc(100vw-1.5rem))] rounded-panel data-starting-style:-translate-x-[calc(100%+1rem)] data-ending-style:-translate-x-[calc(100%+1rem)] rtl:data-starting-style:translate-x-[calc(100%+1rem)] rtl:data-ending-style:translate-x-[calc(100%+1rem)]",
  bottom:
    "inset-x-0 bottom-0 max-h-[85dvh] rounded-t-panel data-starting-style:translate-y-full data-ending-style:translate-y-full",
} as const;

export type SheetSide = keyof typeof SIDES;

export interface SheetContentProps extends SheetPrimitive.Popup.Props {
  side?: SheetSide;
  showClose?: boolean;
  closeLabel?: string;
}

export function SheetContent({
  className,
  children,
  side = "end",
  showClose = true,
  closeLabel = "Close",
  ...props
}: SheetContentProps) {
  const container = usePortalContainer();
  return (
    <SheetPrimitive.Portal container={container}>
      <SheetPrimitive.Backdrop data-slot="sheet-backdrop" className={scrim} />
      <SheetPrimitive.Popup
        data-slot="sheet-content"
        data-side={side}
        data-view=""
        className={cn(
          "glass fixed z-50 flex flex-col gap-4 overflow-y-auto p-5 text-foreground outline-none",
          "transition-[translate,opacity] duration-[685ms] ease-spring-soft data-ending-style:duration-(--d3) data-ending-style:ease-standard",
          SIDES[side],
          className,
        )}
        {...props}
      >
        {children}
        {showClose ? (
          <SheetPrimitive.Close
            render={<IconButton label={closeLabel} className="absolute end-3 top-3" />}
          >
            <X aria-hidden="true" />
          </SheetPrimitive.Close>
        ) : null}
      </SheetPrimitive.Popup>
    </SheetPrimitive.Portal>
  );
}

export function SheetHeader({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("grid gap-1 pe-10", className)} {...props} />;
}

export function SheetTitle({ className, ...props }: SheetPrimitive.Title.Props) {
  return (
    <SheetPrimitive.Title
      className={cn("font-[640] text-[1.0625rem] text-foreground", className)}
      {...props}
    />
  );
}

export function SheetDescription({ className, ...props }: SheetPrimitive.Description.Props) {
  return (
    <SheetPrimitive.Description
      className={cn("text-muted-foreground text-small", className)}
      {...props}
    />
  );
}
