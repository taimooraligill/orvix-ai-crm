import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import X from "lucide-react/icons/x";
import type { ComponentProps } from "react";
import { cn } from "../lib/cn";
import { usePortalContainer } from "../lib/scope";
import { IconButton } from "./button";

/**
 * Dialog (Base UI): a solid floating panel over a scrim, focus trapped, Esc closes and focus
 * returns to the trigger. The popup is its own view for the glow budget (`data-view`).
 */
export const Dialog = DialogPrimitive.Root;
export const DialogTrigger = DialogPrimitive.Trigger;
export const DialogClose = DialogPrimitive.Close;

export const scrim =
  "fixed inset-0 z-50 bg-[rgb(8_10_14/0.42)] transition-opacity duration-(--d2) ease-standard data-ending-style:opacity-0 data-starting-style:opacity-0";

export interface DialogContentProps extends DialogPrimitive.Popup.Props {
  /** Adds a corner close button labelled `closeLabel`. */
  showClose?: boolean;
  closeLabel?: string;
}

export function DialogContent({
  className,
  children,
  showClose = true,
  closeLabel = "Close",
  ...props
}: DialogContentProps) {
  const container = usePortalContainer();
  return (
    <DialogPrimitive.Portal container={container}>
      <DialogPrimitive.Backdrop data-slot="dialog-backdrop" className={scrim} />
      <DialogPrimitive.Popup
        data-slot="dialog-content"
        data-view=""
        className={cn(
          "panel fixed inset-0 z-50 m-auto grid h-fit max-h-[calc(100dvh-2rem)] w-[min(30rem,calc(100vw-2rem))] gap-4 overflow-y-auto p-6 text-foreground outline-none",
          "transition-[opacity,scale,translate] duration-[685ms] ease-spring-soft data-ending-style:duration-(--d2) data-ending-style:ease-standard",
          "data-starting-style:translate-y-2 data-starting-style:scale-[0.97] data-starting-style:opacity-0 data-ending-style:scale-[0.97] data-ending-style:opacity-0",
          className,
        )}
        {...props}
      >
        {children}
        {showClose ? (
          <DialogPrimitive.Close
            render={<IconButton label={closeLabel} className="absolute end-3 top-3" />}
          >
            <X aria-hidden="true" />
          </DialogPrimitive.Close>
        ) : null}
      </DialogPrimitive.Popup>
    </DialogPrimitive.Portal>
  );
}

export function DialogHeader({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("grid gap-1.5 pe-8", className)} {...props} />;
}

export function DialogTitle({ className, ...props }: DialogPrimitive.Title.Props) {
  return (
    <DialogPrimitive.Title
      className={cn("font-[640] text-[1.125rem] text-foreground leading-snug", className)}
      {...props}
    />
  );
}

export function DialogDescription({ className, ...props }: DialogPrimitive.Description.Props) {
  return (
    <DialogPrimitive.Description
      className={cn("text-muted-foreground text-ui", className)}
      {...props}
    />
  );
}

export function DialogFooter({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn("flex flex-wrap items-center justify-end gap-2 pt-2", className)}
      {...props}
    />
  );
}
