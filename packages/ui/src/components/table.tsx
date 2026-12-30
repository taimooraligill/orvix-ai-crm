import ArrowDown from "lucide-react/icons/arrow-down";
import ArrowUp from "lucide-react/icons/arrow-up";
import ArrowUpDown from "lucide-react/icons/arrow-up-down";
import type { ComponentProps, ReactNode } from "react";
import { useId, useRef } from "react";
import { cn } from "../lib/cn";
import { useOverflowEdges } from "../lib/overflow-edges";

/**
 * A data table (design-system §11 "Pipeline", 1.9a): a real `<table>` in a card that scrolls
 * sideways when it must (the scroller takes keyboard focus and is named by the caption); the edge
 * that hides more columns fades, as the board's does, inside a frame that stays whole. Sortable
 * headers are buttons; the sorted column carries `aria-sort`. Rows stay 44 px tall at comfortable
 * density.
 */
export function Table({
  caption,
  captionVisible = false,
  className,
  children,
  ...props
}: ComponentProps<"table"> & { caption: ReactNode; captionVisible?: boolean }) {
  const id = useId();
  const scroller = useRef<HTMLElement>(null);
  const overflow = useOverflowEdges(scroller);
  return (
    <div className="card min-w-0 overflow-hidden p-0 outline-ring has-[[data-slot=table-scroller]:focus-visible]:outline-2 has-[[data-slot=table-scroller]:focus-visible]:outline-offset-2 has-[[data-slot=table-scroller]:focus-visible]:outline-solid">
      <section
        ref={scroller}
        aria-labelledby={id}
        // biome-ignore lint/a11y/noNoninteractiveTabindex: a horizontally scrolling region must take keyboard focus to be scrolled (WCAG 2.1.1).
        tabIndex={0}
        data-slot="table-scroller"
        data-overflow-start={overflow.start ? "" : undefined}
        data-overflow-end={overflow.end ? "" : undefined}
        className="edge-fade overflow-x-auto overflow-y-hidden outline-none"
      >
        <table
          data-slot="table"
          className={cn("w-full border-collapse text-start text-ui", className)}
          {...props}
        >
          <caption
            id={id}
            className={cn(
              captionVisible
                ? "px-4 pt-3 pb-1 text-start text-muted-foreground text-small"
                : "sr-only",
            )}
          >
            {caption}
          </caption>
          {children}
        </table>
      </section>
    </div>
  );
}

export function TableHeader({ className, ...props }: ComponentProps<"thead">) {
  return <thead className={cn("border-border border-b", className)} {...props} />;
}

export function TableBody({ className, ...props }: ComponentProps<"tbody">) {
  return <tbody className={cn("[&>tr:last-child]:border-b-0", className)} {...props} />;
}

export function TableRow({ className, ...props }: ComponentProps<"tr">) {
  return (
    <tr
      data-slot="table-row"
      className={cn(
        "border-hairline border-b transition-[color,background-color,border-color] duration-(--d1) ease-standard hover:bg-neutral-2",
        className,
      )}
      {...props}
    />
  );
}

export type SortDirection = "ascending" | "descending";

export interface TableHeadProps extends ComponentProps<"th"> {
  /** This column's current sort, if it is the sorted one. */
  sorted?: SortDirection;
  /** Present: the header is a sort button (each column has one fixed direction). */
  onSort?: () => void;
}

export function TableHead({ sorted, onSort, className, children, ...props }: TableHeadProps) {
  const Icon = sorted === "ascending" ? ArrowUp : sorted === "descending" ? ArrowDown : ArrowUpDown;
  return (
    <th
      scope="col"
      aria-sort={sorted}
      data-slot="table-head"
      className={cn(
        "h-11 whitespace-nowrap px-3 text-start align-middle font-[600] text-muted-foreground text-small first:ps-4 last:pe-4",
        className,
      )}
      {...props}
    >
      {onSort ? (
        <button
          type="button"
          onClick={onSort}
          data-slot="table-sort"
          data-sorted={sorted ? "" : undefined}
          className="hit-area -mx-1.5 inline-flex min-h-6 items-center gap-1.5 rounded-[6px] px-1.5 text-muted-foreground transition-[color,background-color,border-color] duration-(--d1) ease-standard hover:text-foreground data-sorted:text-foreground pointer-coarse:min-h-11"
        >
          {children}
          <Icon aria-hidden="true" className={cn("size-3.5", sorted ? "" : "opacity-60")} />
        </button>
      ) : (
        children
      )}
    </th>
  );
}

export function TableCell({ className, ...props }: ComponentProps<"td">) {
  return (
    <td
      data-slot="table-cell"
      className={cn("h-11 px-3 py-2 align-middle first:ps-4 last:pe-4", className)}
      {...props}
    />
  );
}
