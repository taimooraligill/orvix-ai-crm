import type { ComponentProps, ReactNode } from "react";
import { cn } from "../lib/cn";

/**
 * Page header (design-system §11, ADR-0017): breadcrumb, the page's one `<h1>` and an actions slot.
 * The heading is programmatically focusable (`tabIndex -1`) so the shell can move focus to it after
 * a navigation; it has no visible ring then (`:focus-visible` doesn't match a scripted focus).
 */
export interface PageHeaderProps extends Omit<ComponentProps<"header">, "title"> {
  title: ReactNode;
  /** Breadcrumb trail, outermost first; the last item is the current page. */
  crumbs?: readonly ReactNode[];
  /** Accessible name of the breadcrumb landmark. */
  crumbsLabel?: string;
  description?: ReactNode;
  /** Status chips next to the title (the Demo chip, a sandbox timer). */
  meta?: ReactNode;
  actions?: ReactNode;
  /** `id` of the heading (the shell focuses it after navigation). */
  headingId?: string;
}

export function PageHeader({
  title,
  crumbs,
  crumbsLabel = "Breadcrumb",
  description,
  meta,
  actions,
  headingId = "page-title",
  className,
  ...props
}: PageHeaderProps) {
  return (
    <header data-slot="page-header" className={cn("grid gap-2", className)} {...props}>
      {crumbs && crumbs.length > 0 ? (
        <nav aria-label={crumbsLabel}>
          <ol className="flex flex-wrap items-center gap-1.5 text-muted-foreground text-small">
            {crumbs.map((crumb, i) => {
              const last = i === crumbs.length - 1;
              return (
                // biome-ignore lint/suspicious/noArrayIndexKey: a breadcrumb trail is positional.
                <li key={i} className="flex items-center gap-1.5">
                  {last ? <span aria-current="page">{crumb}</span> : crumb}
                  {last ? null : (
                    <span aria-hidden="true" className="text-muted-foreground">
                      /
                    </span>
                  )}
                </li>
              );
            })}
          </ol>
        </nav>
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
          <h1
            id={headingId}
            tabIndex={-1}
            className="display text-page-title text-foreground outline-none"
          >
            {title}
          </h1>
          {meta ? <div className="flex flex-wrap items-center gap-2">{meta}</div> : null}
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
      {description ? (
        <p className="max-w-[68ch] text-muted-foreground text-ui">{description}</p>
      ) : null}
    </header>
  );
}
