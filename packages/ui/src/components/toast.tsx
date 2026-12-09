import { Toast as ToastPrimitive } from "@base-ui/react/toast";
import CircleAlert from "lucide-react/icons/circle-alert";
import CircleCheck from "lucide-react/icons/circle-check";
import X from "lucide-react/icons/x";
import type { CSSProperties, ReactNode } from "react";
import { cn } from "../lib/cn";
import { usePortalContainer } from "../lib/scope";

/**
 * Toasts (Base UI Toast, design-system §11): glass capsules at the bottom centre that rise on the
 * snappy spring and stay 3.6 s; announced politely (`priority: "high"` for urgent ones). Types:
 * `success` and `error` add an icon. Mount one `ToastProvider` with a `Toaster`; `useToast().add()`.
 */
export const TOAST_TIMEOUT_MS = 3600;
export const useToast = ToastPrimitive.useToastManager;
export const createToastManager = ToastPrimitive.createToastManager;

export function ToastProvider({
  timeout = TOAST_TIMEOUT_MS,
  limit = 3,
  ...props
}: ToastPrimitive.Provider.Props) {
  return <ToastPrimitive.Provider timeout={timeout} limit={limit} {...props} />;
}

const ICONS: Record<string, ReactNode> = {
  success: (
    <CircleCheck aria-hidden="true" className="size-4 shrink-0 text-success dark:text-live" />
  ),
  error: <CircleAlert aria-hidden="true" className="size-4 shrink-0 text-danger-text" />,
};

export function Toaster({
  className,
  style,
  dismissLabel = "Dismiss",
}: {
  className?: string;
  /**
   * Where the toasts sit when the bottom centre of the viewport is taken (1.9b): the host passes
   * `left` / `right` / `bottom` / `width` for the free area, e.g. above a sheet's composer.
   */
  style?: CSSProperties;
  dismissLabel?: string;
}) {
  const container = usePortalContainer();
  const { toasts } = useToast();
  return (
    <ToastPrimitive.Portal container={container}>
      <ToastPrimitive.Viewport
        data-slot="toaster"
        className={cn(
          "fixed inset-x-0 bottom-[max(1rem,env(safe-area-inset-bottom))] z-[60] mx-auto w-[min(26rem,calc(100vw-2rem))] outline-none",
          className,
        )}
        style={style}
      >
        {toasts.map((toast) => (
          <ToastPrimitive.Root
            key={toast.id}
            toast={toast}
            swipeDirection="down"
            data-slot="toast"
            className={cn(
              "glass absolute inset-x-0 bottom-0 z-[calc(100-var(--toast-index))] rounded-[1.375rem] text-foreground outline-none select-none",
              "[--gap:0.625rem] [--peek:0.5rem] [--scale:calc(max(0,1-(var(--toast-index)*0.06)))] [--shrink:calc(1-var(--scale))] [--height:var(--toast-frontmost-height,var(--toast-height))]",
              "[--offset-y:calc(var(--toast-offset-y)*-1+var(--toast-index)*var(--gap)*-1+var(--toast-swipe-movement-y))]",
              "h-(--height) origin-bottom [transform:translateY(calc(var(--toast-swipe-movement-y)-var(--toast-index)*var(--peek)-var(--shrink)*var(--height)))_scale(var(--scale))]",
              "[transition:transform_465ms_var(--ease-spring),opacity_var(--d2),height_var(--d1)]",
              "data-expanded:h-(--toast-height) data-expanded:[transform:translateY(var(--offset-y))]",
              "data-limited:opacity-0 data-starting-style:[transform:translateY(150%)] data-ending-style:opacity-0",
              "data-ending-style:data-[swipe-direction=down]:[transform:translateY(calc(var(--toast-swipe-movement-y)+150%))]",
              "after:absolute after:inset-x-0 after:top-full after:h-[calc(var(--gap)+1px)] after:content-['']",
            )}
          >
            <ToastPrimitive.Content className="flex h-full items-center gap-3 overflow-hidden py-2.5 ps-4 pe-2 transition-opacity duration-(--d2) data-behind:opacity-0 data-expanded:opacity-100">
              {toast.type ? ICONS[toast.type] : null}
              <div className="grid min-w-0 flex-1 gap-0.5">
                <ToastPrimitive.Title className="font-[600] text-ui leading-snug" />
                <ToastPrimitive.Description className="text-muted-foreground text-small" />
              </div>
              {toast.actionProps ? (
                <ToastPrimitive.Action className="inline-flex h-8 shrink-0 items-center rounded-capsule px-3 font-[600] text-link text-small hover:bg-neutral-3 pointer-coarse:min-h-11" />
              ) : null}
              <ToastPrimitive.Close
                aria-label={dismissLabel}
                // Base UI hides the button from assistive tech until the stack expands (hover, or
                // focus on a toast); keep it out of the tab order meanwhile (axe aria-hidden-focus).
                render={(props) => (
                  <button
                    {...props}
                    tabIndex={props["aria-hidden"] === true ? -1 : props.tabIndex}
                  />
                )}
                className="inline-flex size-8 shrink-0 items-center justify-center rounded-capsule text-muted-foreground hover:bg-neutral-3 hover:text-foreground pointer-coarse:size-11"
              >
                <X aria-hidden="true" className="size-4" />
              </ToastPrimitive.Close>
            </ToastPrimitive.Content>
          </ToastPrimitive.Root>
        ))}
      </ToastPrimitive.Viewport>
    </ToastPrimitive.Portal>
  );
}
