import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import {
  type ComponentProps,
  createContext,
  type ReactElement,
  type ReactNode,
  useContext,
  useId,
} from "react";
import { cn } from "../lib/cn";
import { Tooltip, TooltipContent, TooltipTrigger } from "./tooltip";

/**
 * Floating rail (design-system §11, ADR-0017): workspace navigation on the brand's sidebar colour
 * in light mode and smoked glass over the ambient light in dark. 268 px, collapsing to a 72 px icon
 * rail; collapsed, each item keeps its accessible name and shows a glass tooltip with its label.
 * Router-agnostic: pass a link element through `render` (Base UI), and the router sets
 * `aria-current="page"` on the active one.
 */

const RailState = createContext({ collapsed: false });

export interface RailProps extends ComponentProps<"aside"> {
  /** Accessible name of the landmark. */
  label: string;
  collapsed?: boolean;
}

export function Rail({ label, collapsed = false, className, children, ...props }: RailProps) {
  return (
    <aside
      aria-label={label}
      data-slot="rail"
      data-surface="sidebar"
      data-collapsed={collapsed ? "" : undefined}
      className={cn("rail group/rail", className)}
      {...props}
    >
      <RailState.Provider value={{ collapsed }}>{children}</RailState.Provider>
    </aside>
  );
}

/** A labelled group of rail items (the eyebrow names the list). */
export function RailSection({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <div data-slot="rail-section" className={cn("grid grid-cols-1 gap-0.5", className)}>
      <p
        id={id}
        className="eyebrow whitespace-nowrap px-3.5 pt-3 pb-1 text-sidebar-muted transition-opacity duration-(--d2) group-data-collapsed/rail:opacity-0"
      >
        {label}
      </p>
      <ul aria-labelledby={id} className="grid grid-cols-1 gap-0.5">
        {children}
      </ul>
    </div>
  );
}

const itemClass = [
  "relative flex min-h-10 w-full items-center whitespace-nowrap rounded-[14px] border border-transparent pe-2.5 font-[520] text-inherit text-ui no-underline",
  "transition-[background-color,color,translate] duration-(--d2) ease-standard",
  "hover:bg-white/7 hover:not-aria-[current=page]:translate-x-0.5 rtl:hover:not-aria-[current=page]:-translate-x-0.5",
  "aria-[current=page]:border-white/14 aria-[current=page]:bg-sidebar-active aria-[current=page]:font-[650] aria-[current=page]:text-sidebar-active-foreground aria-[current=page]:shadow-[inset_0_1px_0_rgb(255_255_255/0.18),0_6px_16px_-10px_rgb(0_0_0/0.55)]",
  "pointer-coarse:min-h-11",
].join(" ");

export interface RailItemProps extends Omit<ComponentProps<"button">, "children"> {
  icon: ReactNode;
  label: string;
  /** A count badge, e.g. `8` or `"50+"` (hidden while collapsed; the tooltip repeats it). */
  count?: number | string;
  /**
   * The count in words for screen readers, e.g. "8 in New inquiry" (1.9b). The visible digits are
   * then hidden from them, so the item reads "Pipeline, 8 in New inquiry".
   */
  countLabel?: string;
  /** Trailing hint, e.g. a `Kbd` shortcut (hidden while collapsed). */
  trailing?: ReactNode;
  /** The element to render, e.g. a router link. Defaults to a button. */
  render?: ReactElement;
}

/** One rail entry: a link (through `render`) or a button. Collapsed, a tooltip names it. */
export function RailItem({
  icon,
  label,
  count,
  countLabel,
  trailing,
  render,
  className,
  ...props
}: RailItemProps) {
  const { collapsed } = useContext(RailState);
  const tooltip = count === undefined ? label : `${label} · ${count}`;
  const element = useRender({
    render: render ?? <button type="button" />,
    props: {
      "data-slot": "rail-item",
      ...mergeProps<"button">(
        {
          className: cn(itemClass, className),
          children: (
            <>
              <span aria-hidden="true" className="grid h-10 w-[50px] shrink-0 place-items-center">
                {icon}
              </span>
              <span className="min-w-0 truncate transition-opacity duration-(--d2) group-data-collapsed/rail:opacity-0">
                {label}
              </span>
              {count !== undefined ? (
                <span
                  data-slot="rail-count"
                  aria-hidden={countLabel === undefined ? undefined : true}
                  className="ms-auto rounded-capsule bg-white/12 px-2 py-0.5 font-[620] text-caption tabular-nums transition-opacity duration-(--d2) group-data-collapsed/rail:opacity-0"
                >
                  {count}
                </span>
              ) : null}
              {count !== undefined && countLabel !== undefined ? (
                <span className="sr-only">, {countLabel}</span>
              ) : null}
              {trailing ? (
                <span className="ms-auto transition-opacity duration-(--d2) group-data-collapsed/rail:opacity-0">
                  {trailing}
                </span>
              ) : null}
            </>
          ),
        },
        props,
      ),
    },
  });
  return (
    <Tooltip disabled={!collapsed}>
      <TooltipTrigger render={element} />
      <TooltipContent side="inline-end">{tooltip}</TooltipContent>
    </Tooltip>
  );
}
