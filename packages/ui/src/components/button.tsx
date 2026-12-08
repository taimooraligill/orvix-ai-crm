import { Button as ButtonPrimitive } from "@base-ui/react/button";
import { cva, type VariantProps } from "class-variance-authority";
import LoaderCircle from "lucide-react/icons/loader-circle";
import { type Ref, useCallback } from "react";
import { cn } from "../lib/cn";
import { reportGlowBudget } from "../lib/glow";

/**
 * Button (design-system §9, §11): primary capsule (gloss, opt-in underglow), smoked, ghost, link,
 * danger and icon. Heights scale with density (`--space`) and never drop under 24 px; a coarse
 * pointer gets 44 px. `loading` keeps the button focusable (Base UI `focusableWhenDisabled`), so
 * keyboard focus isn't lost while an action runs.
 */
export const buttonVariants = cva(
  [
    "group/button relative inline-flex shrink-0 select-none items-center justify-center gap-2 whitespace-nowrap rounded-capsule font-[560] text-ui",
    "transition-[background-color,background-image,box-shadow,color,opacity,translate] duration-(--d1) ease-standard",
    "pointer-coarse:min-w-11 active:not-data-disabled:translate-y-px",
    "not-aria-busy:data-disabled:cursor-not-allowed not-aria-busy:data-disabled:opacity-50 aria-busy:cursor-progress",
    "[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  ],
  {
    variants: {
      variant: {
        primary: "btn-gloss btn-primary",
        smoked: "btn-smoked",
        ghost:
          "text-foreground hover:bg-neutral-3 active:bg-neutral-4 data-popup-open:bg-neutral-3",
        link: "min-h-6 rounded-control px-1 text-link underline-offset-4 hover:underline pointer-coarse:min-h-11",
        danger: "btn-gloss btn-danger",
      },
      size: {
        sm: "h-[max(1.5rem,calc(2rem*var(--space)))] px-3 text-small pointer-coarse:min-h-11",
        md: "h-[max(1.5rem,calc(2.5rem*var(--space)))] px-4 pointer-coarse:min-h-11",
        lg: "h-[max(1.5rem,calc(3rem*var(--space)))] px-6 text-[0.9375rem] pointer-coarse:min-h-11",
        icon: "size-[max(1.5rem,calc(2.25rem*var(--space)))] pointer-coarse:size-11",
      },
    },
    compoundVariants: [{ variant: "link", className: "h-auto px-1" }],
    defaultVariants: { variant: "primary", size: "md" },
  },
);

export type ButtonVariant = NonNullable<VariantProps<typeof buttonVariants>["variant"]>;

export interface ButtonProps extends ButtonPrimitive.Props, VariantProps<typeof buttonVariants> {
  /** Shows a spinner, sets `aria-busy` and blocks activation while staying focusable. */
  loading?: boolean;
  /** Opt-in underglow on the primary capsule; at most one per view (design-system §9). */
  glow?: boolean;
  ref?: Ref<HTMLButtonElement>;
}

export function Button({
  className,
  variant,
  size,
  loading = false,
  glow = false,
  disabled,
  children,
  ref,
  ...props
}: ButtonProps) {
  const glowing = glow && (variant ?? "primary") === "primary" && !disabled;
  const refWithBudget = useCallback(
    (node: HTMLButtonElement | null) => {
      if (typeof ref === "function") ref(node);
      else if (ref) ref.current = node;
      if (import.meta.env.DEV && glowing && node) reportGlowBudget(node);
    },
    [ref, glowing],
  );
  return (
    <ButtonPrimitive
      data-slot="button"
      data-variant={variant ?? "primary"}
      data-glow={glowing ? "" : undefined}
      ref={refWithBudget}
      disabled={disabled || loading}
      focusableWhenDisabled={loading}
      aria-busy={loading || undefined}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    >
      {loading ? <LoaderCircle aria-hidden="true" className="animate-spin" /> : null}
      {children}
    </ButtonPrimitive>
  );
}

export interface IconButtonProps extends Omit<ButtonProps, "size" | "aria-label"> {
  /** Accessible name (icon-only buttons have no visible text). */
  label: string;
}

/** An icon-only button; `label` becomes its accessible name. */
export function IconButton({ label, variant = "ghost", className, ...props }: IconButtonProps) {
  return (
    <Button
      aria-label={label}
      variant={variant}
      size="icon"
      className={cn("px-0", className)}
      {...props}
    />
  );
}
