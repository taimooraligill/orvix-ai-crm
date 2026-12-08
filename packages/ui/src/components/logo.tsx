import { cn } from "../lib/cn";

/**
 * Brand logo (design-system §2): the mark, the lockup (mark + text wordmark) or the tile. Brands
 * come from config (`brand.logo`, SVGs checked by `white-label:validate`), never from this package.
 * The SVG files are `aria-hidden`; the lockup's wordmark is the accessible name, and a standalone
 * mark or tile is labelled with `brand.name`.
 */
export interface LogoBrand {
  name: string;
  /** Mark SVG markup (ink is `currentColor`, the node `var(--link)`). */
  mark: string;
  /** Tile SVG markup (favicon / app icon variant). */
  tile?: string;
  wordmark: { lead: string; trail?: string };
}

export interface LogoProps {
  brand: LogoBrand;
  variant?: "lockup" | "mark" | "tile";
  /** Mark or tile size in px (minimums: mark 20, tile 16). */
  size?: number;
  className?: string;
}

function Svg({ svg, size, className }: { svg: string; size: number; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn("inline-block shrink-0 [&>svg]:size-full", className)}
      style={{ inlineSize: size, blockSize: size }}
      // biome-ignore lint/security/noDangerouslySetInnerHtml: brand SVG from config, checked by white-label:validate (no script or external refs).
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}

export function Logo({ brand, variant = "lockup", size = 24, className }: LogoProps) {
  if (variant === "tile" && brand.tile) {
    return (
      <span
        role="img"
        aria-label={brand.name}
        data-slot="logo"
        className={cn("inline-flex", className)}
      >
        <Svg svg={brand.tile} size={Math.max(size, 16)} />
      </span>
    );
  }
  if (variant === "mark" || variant === "tile") {
    return (
      <span
        role="img"
        aria-label={brand.name}
        data-slot="logo"
        className={cn("inline-flex text-foreground", className)}
      >
        <Svg svg={brand.mark} size={Math.max(size, 20)} />
      </span>
    );
  }
  return (
    <span
      data-slot="logo"
      className={cn("inline-flex items-center gap-2.5 text-foreground", className)}
      style={{ fontSize: Math.round(size * 0.72 * 100) / 100 }}
    >
      <Svg svg={brand.mark} size={Math.max(size, 20)} />
      <span className="leading-none">
        <span className="font-[680] tracking-[-0.02em]">{brand.wordmark.lead}</span>
        {brand.wordmark.trail ? (
          <span className="font-[420] text-muted-foreground"> {brand.wordmark.trail}</span>
        ) : null}
      </span>
    </span>
  );
}
