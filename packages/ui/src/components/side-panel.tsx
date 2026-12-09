import X from "lucide-react/icons/x";
import {
  type ComponentProps,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useId,
  useRef,
} from "react";
import { cn } from "../lib/cn";
import { IconButton } from "./button";

/**
 * Paired side panel (design-system §11, ADR-0017): an inline, non-modal glass panel that slides open
 * beside the rail (the assistant, 384 px) or at the inline end (Appearance, 344 px) by animating its
 * width on `--spring`, so the page stays in view. Closed, it's `inert`. Opening it moves focus to its
 * heading (not on first paint, so a deep-linked panel doesn't steal focus); Esc inside it closes it,
 * and focus returns to where it was before it opened. Small screens use a `Sheet` instead.
 */
export interface SidePanelProps extends Omit<ComponentProps<"aside">, "title"> {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  /** Leading decoration in the header (for example the assistant orb). */
  icon?: ReactNode;
  side?: "start" | "end";
  /** Open width in px. */
  width?: number;
  closeLabel?: string;
  footer?: ReactNode;
  /** Extra header buttons before Close (the chat's "New conversation"). */
  headerActions?: ReactNode;
  /** Classes for the body (the chat owns its scrolling and pins its composer: `p-0 overflow-hidden`). */
  bodyClassName?: string;
}

export function SidePanel({
  open,
  onOpenChange,
  title,
  description,
  icon,
  side = "end",
  width = 344,
  closeLabel = "Close",
  footer,
  headerActions,
  bodyClassName,
  className,
  children,
  style,
  ...props
}: SidePanelProps) {
  const titleId = useId();
  const descriptionId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const restore = useRef<HTMLElement | null>(null);
  const wasOpen = useRef(open);

  useEffect(() => {
    if (open === wasOpen.current) return;
    wasOpen.current = open;
    if (open) {
      restore.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
      heading.current?.focus({ preventScroll: true });
    } else {
      const back = restore.current;
      restore.current = null;
      if (back?.isConnected && !heading.current?.closest("aside")?.contains(back)) {
        back.focus({ preventScroll: true });
      }
    }
  }, [open]);

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    props.onKeyDown?.(event);
    if (event.key === "Escape" && !event.defaultPrevented) {
      event.preventDefault();
      onOpenChange(false);
    }
  };

  return (
    <aside
      data-slot="side-panel"
      data-side={side}
      data-open={open ? "" : undefined}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      inert={!open}
      className={cn("side-panel", className)}
      style={{ "--panel-w": `${width}px`, ...style } as CSSProperties}
      {...props}
      onKeyDown={onKeyDown}
    >
      <div className="glass flex h-full flex-col overflow-hidden rounded-panel">
        <div className="flex items-center gap-2.5 border-hairline border-b ps-4 pe-3.5 pt-3.5 pb-3">
          {icon}
          <div className="grid min-w-0 flex-1 gap-0.5">
            <h2
              ref={heading}
              id={titleId}
              tabIndex={-1}
              className="truncate font-[680] text-[0.9375rem] text-foreground outline-none"
            >
              {title}
            </h2>
            {description ? (
              <p id={descriptionId} className="truncate text-caption text-muted-foreground">
                {description}
              </p>
            ) : null}
          </div>
          {headerActions}
          <IconButton label={closeLabel} variant="smoked" onClick={() => onOpenChange(false)}>
            <X aria-hidden="true" />
          </IconButton>
        </div>
        <div
          className={cn("flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4", bodyClassName)}
        >
          {children}
        </div>
        {footer ? <div className="px-4 pt-3 pb-4">{footer}</div> : null}
      </div>
    </aside>
  );
}
