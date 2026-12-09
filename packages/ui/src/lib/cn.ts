import { type ClassValue, clsx } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/**
 * `cn()` (shadcn convention, ADR-0016): clsx + tailwind-merge taught our theme (theme.css), so
 * `text-small` (a size) and `text-foreground` (a colour) don't cancel each other, while two
 * colours or two sizes still resolve to the last one.
 */

const SCALES = ["primary", "secondary", "neutral"] as const;
const STEPS = Array.from({ length: 12 }, (_, i) => String(i + 1));

export const THEME_COLORS: readonly string[] = [
  "white",
  "canvas",
  "surface",
  "surface-2",
  "foreground",
  "muted-foreground",
  "border",
  "input",
  "ring",
  "link",
  "primary",
  "primary-hi",
  "primary-lo",
  "primary-hover",
  "primary-foreground",
  "soft",
  "soft-foreground",
  "sidebar",
  "sidebar-foreground",
  "sidebar-muted",
  "sidebar-active",
  "sidebar-active-foreground",
  "sidebar-ring",
  "glass",
  "glass-edge",
  "glass-border",
  "hairline",
  "success",
  "danger",
  "danger-text",
  "warning",
  "replay",
  "live",
  ...SCALES.flatMap((s) => [...STEPS.map((n) => `${s}-${n}`), `${s}-contrast`]),
];

export const THEME_TEXT_SIZES: readonly string[] = [
  "hero",
  "section",
  "page-title",
  "lede",
  "ui",
  "small",
  "caption",
  "eyebrow",
  "kpi",
];

const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      color: [...THEME_COLORS],
      text: [...THEME_TEXT_SIZES],
      radius: ["surface", "panel", "control", "capsule"],
      shadow: ["card", "float"],
      font: ["sans", "serif", "mono", "heading"],
      ease: ["standard", "entrance", "spring", "spring-soft"],
    },
  },
});

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

/** `data-*` attributes in a props object (TypeScript only allows hyphenated keys in JSX). */
export type DataAttributes = { [key: `data-${string}`]: string | undefined };
