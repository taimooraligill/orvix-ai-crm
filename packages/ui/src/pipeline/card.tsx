import type { ComponentProps, ReactNode } from "react";
import { cn, type DataAttributes } from "../lib/cn";

/**
 * A board card (design-system §11 "Pipeline"): a compact surface whose title button opens the
 * item, stretched over the whole card so the card is one pointer target, with an action slot (the
 * Move menu) above it. Two Tab stops per card: the title and the action (ADR-0019 D3). The focus
 * ring wraps the whole card. The host fills the body.
 */
export interface BoardCardProps extends Omit<ComponentProps<"article">, "title"> {
  /** The title text (the item's name). */
  title: ReactNode;
  /** Opens the item. */
  onOpen?: () => void;
  /** Extra props for the title button (an accessible name, `data-*` hooks). */
  openProps?: Omit<ComponentProps<"button">, "onClick" | "type" | "children"> & DataAttributes;
  /** The trailing action, e.g. the Move menu. */
  action?: ReactNode;
  /** Heading level of the title (cards sit under column headings, level 2). */
  level?: 3 | 4;
}

export function BoardCard({
  title,
  onOpen,
  openProps,
  action,
  level = 3,
  className,
  children,
  ...props
}: BoardCardProps) {
  const Heading = level === 3 ? "h3" : "h4";
  return (
    <article
      data-slot="board-card"
      className={cn(
        "board-card relative grid min-w-0 gap-1.5 rounded-control border border-border bg-surface p-3 text-foreground shadow-card",
        "transition-[color,background-color,border-color] duration-(--d1) ease-standard hover:border-neutral-8",
        "outline-ring has-[[data-slot=board-card-open]:focus-visible]:outline-2 has-[[data-slot=board-card-open]:focus-visible]:outline-offset-2 has-[[data-slot=board-card-open]:focus-visible]:outline-solid",
        className,
      )}
      {...props}
    >
      <div className="flex min-w-0 items-start gap-2">
        <Heading className="m-0 min-w-0 flex-1 font-[620] text-ui leading-snug">
          <button
            type="button"
            data-slot="board-card-open"
            onClick={onOpen}
            className="w-full cursor-pointer break-words text-start outline-none after:absolute after:inset-0 after:rounded-control after:content-['']"
            {...openProps}
          >
            {title}
          </button>
        </Heading>
        {action ? <div className="relative z-[1] -me-1.5 -mt-1 shrink-0">{action}</div> : null}
      </div>
      {children}
    </article>
  );
}
