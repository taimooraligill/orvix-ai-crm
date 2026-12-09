import { contrastRatio, isHexColor } from "@orvix-ai-crm/core";
import type { ReactNode } from "react";

/** Preview-only building blocks. Real primitives arrive in 1.5b. */

export function Section(props: {
  id: string;
  index: string;
  eyebrow: string;
  title: string;
  lede: string;
  children: ReactNode;
}) {
  return (
    <section
      id={props.id}
      aria-labelledby={`${props.id}-title`}
      className="grid scroll-mt-28 gap-6"
    >
      <header className="grid max-w-[68ch] gap-2">
        <p className="eyebrow text-link">
          {props.index} · {props.eyebrow}
        </p>
        <h2 id={`${props.id}-title`} className="display text-section">
          {props.title}
        </h2>
        <p className="text-lede text-muted-foreground">{props.lede}</p>
      </header>
      {props.children}
    </section>
  );
}

export function Segmented<T extends string>(props: {
  label: string;
  name: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <fieldset className="flex items-center gap-2">
      <legend className="sr-only">{props.label}</legend>
      <span aria-hidden="true" className="text-caption text-muted-foreground">
        {props.label}
      </span>
      <div className="flex rounded-capsule border border-border bg-surface-2 p-0.5">
        {props.options.map((o) => (
          <label key={o.value} className="relative cursor-pointer">
            <input
              type="radio"
              name={props.name}
              value={o.value}
              checked={props.value === o.value}
              onChange={() => props.onChange(o.value)}
              className="peer sr-only"
            />
            <span className="block rounded-capsule px-3 py-1 text-small text-muted-foreground transition-[color,background-color,border-color] duration-150 peer-checked:bg-surface peer-checked:text-foreground peer-checked:shadow-card peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring peer-focus-visible:outline-solid">
              {o.label}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** A brand SVG from config (validated by `white-label:validate`: no script, no external refs). */
export function Mark({ svg, size, className }: { svg: string; size: number; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-block shrink-0 [&>svg]:size-full ${className ?? ""}`}
      style={{ inlineSize: size, blockSize: size }}
      // biome-ignore lint/security/noDangerouslySetInnerHtml: trusted brand asset, SVG-checked in config.
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}

export function Lockup(props: { mark: string; lead: string; trail?: string; size?: number }) {
  const size = props.size ?? 24;
  return (
    <span className="inline-flex items-center gap-2.5" style={{ fontSize: size * 0.72 }}>
      <Mark svg={props.mark} size={size} className="text-foreground" />
      <span className="leading-none">
        <span className="font-[680] tracking-[-0.02em] text-foreground">{props.lead}</span>
        {props.trail ? (
          <span className="ms-1.5 font-[420] text-muted-foreground">{props.trail}</span>
        ) : null}
      </span>
    </span>
  );
}

/** Computed custom properties come back as written in the (minified) CSS: `#fff` → `#ffffff`. */
export function fullHex(value?: string): string | undefined {
  const short = value ? /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(value) : null;
  return short ? `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}` : value;
}

/** "4.79:1" with a pass/fail tint against `min`. */
export function Ratio(props: { fg?: string; bg?: string; min?: number }) {
  const fg = fullHex(props.fg);
  const bg = fullHex(props.bg);
  const min = props.min ?? 4.5;
  if (!fg || !bg || !isHexColor(fg) || !isHexColor(bg)) return null;
  const ratio = contrastRatio(fg, bg);
  const ok = ratio >= min;
  return (
    <span
      className={`rounded-capsule px-2 py-0.5 text-caption font-[600] tabular-nums ${ok ? "bg-soft text-soft-foreground" : "bg-danger text-white"}`}
    >
      {ratio.toFixed(2)}:1
    </span>
  );
}

export function Swatch(props: { name: string; value?: string; note?: ReactNode }) {
  return (
    <div className="grid gap-2">
      <div
        className="h-14 rounded-control border border-hairline"
        style={{ background: `var(${props.name})` }}
      />
      <div className="grid gap-0.5">
        <code className="text-caption text-foreground">{props.name}</code>
        <span className="flex flex-wrap items-center gap-1.5 text-caption text-muted-foreground">
          <span className="font-mono">{fullHex(props.value) ?? "…"}</span>
          {props.note}
        </span>
      </div>
    </div>
  );
}
