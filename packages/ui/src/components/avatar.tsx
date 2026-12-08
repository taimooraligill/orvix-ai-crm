import { Avatar as AvatarPrimitive } from "@base-ui/react/avatar";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "../lib/cn";
import { initials, monogramTone } from "../lib/monogram";

/**
 * Monogram avatar (design-system §11, owner 2026-12-08): up to two initials on a disc from the
 * brand's scales (step 9 with its contrast label), so it re-themes with the brand. `src` is only for
 * consented photos; the monogram stays as the fallback. Decorative by default: show the name next
 * to it. Pass `label` when the avatar stands alone.
 */
const avatarVariants = cva(
  "relative inline-flex shrink-0 select-none items-center justify-center overflow-hidden rounded-capsule font-[620] leading-none",
  {
    variants: {
      size: {
        sm: "size-7 text-[0.6875rem]",
        md: "size-9 text-[0.8125rem]",
        lg: "size-12 text-[1rem]",
      },
    },
    defaultVariants: { size: "md" },
  },
);

const TONE_CLASSES = {
  primary: "bg-primary-9 text-primary-contrast",
  secondary: "bg-secondary-9 text-secondary-contrast",
  neutral: "bg-neutral-9 text-neutral-contrast",
} as const;

export interface AvatarProps extends VariantProps<typeof avatarVariants> {
  name: string;
  src?: string | null;
  /** Accessible name when the avatar stands alone; omit when the name is shown next to it. */
  label?: string;
  locale?: string;
  className?: string;
}

export function Avatar({ name, src, label, locale, size, className }: AvatarProps) {
  const tone = monogramTone(name);
  return (
    <AvatarPrimitive.Root
      data-slot="avatar"
      data-tone={tone}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={cn(avatarVariants({ size }), TONE_CLASSES[tone], className)}
    >
      {src ? <AvatarPrimitive.Image src={src} alt="" className="size-full object-cover" /> : null}
      <AvatarPrimitive.Fallback>{initials(name, locale)}</AvatarPrimitive.Fallback>
    </AvatarPrimitive.Root>
  );
}
