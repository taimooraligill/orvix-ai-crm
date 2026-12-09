import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import type { ComponentProps, ReactElement, ReactNode } from "react";
import { cn } from "../lib/cn";

/**
 * Floating action dock (design-system §11, mobile): a glass capsule pinned to the bottom edge. The
 * current item's icon rises 20 px into a glossy primary circle and its label rises 8 px, both on
 * `--spring`. Items are links (through `render`, with `aria-current="page"` from the router) or
 * buttons (for example "More"); every target is at least 44 px.
 */
export function Dock({ label, className, ...props }: ComponentProps<"nav"> & { label: string }) {
  return (
    <nav
      aria-label={label}
      data-slot="dock"
      className={cn(
        "glass fixed inset-x-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-40 rounded-[26px] p-[5px]",
        className,
      )}
      {...props}
    />
  );
}

export function DockList({ className, ...props }: ComponentProps<"ul">) {
  return (
    <ul className={cn("grid auto-cols-fr grid-flow-col items-stretch", className)} {...props} />
  );
}

export interface DockItemProps extends Omit<ComponentProps<"button">, "children"> {
  icon: ReactNode;
  label: string;
  /** The element to render, e.g. a router link. Defaults to a button. */
  render?: ReactElement;
}

export function DockItem({ icon, label, render, className, ...props }: DockItemProps) {
  return useRender({
    render: render ?? <button type="button" />,
    props: {
      "data-slot": "dock-item",
      ...mergeProps<"button">(
        {
          className: cn(
            "group/dock flex min-h-[54px] w-full flex-col items-center justify-center gap-[3px] rounded-[20px] font-[600] text-[0.6875rem] text-muted-foreground no-underline transition-[color,background-color,border-color] duration-(--d2) ease-standard",
            "hover:text-foreground aria-[current=page]:text-foreground",
            className,
          ),
          children: (
            <>
              <span
                aria-hidden="true"
                className="dock-bubble grid size-[34px] place-items-center rounded-capsule group-aria-[current=page]/dock:btn-gloss group-aria-[current=page]/dock:btn-primary [&_svg]:size-[18px]"
              >
                {icon}
              </span>
              <span className="dock-label max-w-full truncate px-1">{label}</span>
            </>
          ),
        },
        props,
      ),
    },
  });
}
