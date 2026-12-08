import { Button, Segmented } from "@orvix-ai-crm/ui";
import { useEffect, useRef, useState } from "react";
import { Block } from "./primitives-sections";

/**
 * Keyboard focus tour and spring demos for `/__preview/primitives` (preview builds only).
 * The tour shows each stop's ring with `data-force-state="focus"` (programmatic focus doesn't
 * always paint `:focus-visible`), so it reads the same whether started by mouse or keyboard.
 */

const STOPS =
  '[data-workspace] :is(button, [role="switch"], [role="radio"], [role="checkbox"], [role="tab"], input, textarea):not([disabled], [data-disabled], [data-force-state], [tabindex="-1"])';

export function FocusTour() {
  const [index, setIndex] = useState(-1);
  const [stops, setStops] = useState<HTMLElement[]>([]);
  const status = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (index < 0) return;
    const el = stops[index];
    if (!el) return setIndex(-1);
    el.setAttribute("data-force-state", "focus");
    const reduced = document.documentElement.getAttribute("data-motion") === "reduced";
    el.scrollIntoView({ block: "center", behavior: reduced ? "auto" : "smooth" });
    const timer = window.setTimeout(() => setIndex((i) => i + 1), 1100);
    return () => {
      window.clearTimeout(timer);
      el.removeAttribute("data-force-state");
    };
  }, [index, stops]);

  const start = () => {
    setStops(
      [...document.querySelectorAll<HTMLElement>(STOPS)]
        .filter((el) => el.checkVisibility())
        .slice(0, 28),
    );
    setIndex(0);
  };
  const current = stops[index];
  const name = current
    ? (current.getAttribute("aria-label") ??
      current.textContent?.trim().slice(0, 40) ??
      current.tagName.toLowerCase())
    : "";

  return (
    <Block
      id="focus-tour"
      eyebrow="Keyboard"
      title="Focus tour"
      lede="Press Tab anywhere on this page to see the real ring (2 px outline, ≥ 3:1 on every surface). The tour below walks the workspace's first 28 stops automatically."
    >
      <div className="flex flex-wrap items-center gap-3">
        {index < 0 ? (
          <Button variant="smoked" onClick={start}>
            Start focus tour
          </Button>
        ) : (
          <Button variant="smoked" onClick={() => setIndex(-1)}>
            Stop tour
          </Button>
        )}
        <p ref={status} role="status" className="text-muted-foreground text-small">
          {index >= 0 && current ? `${index + 1} / ${stops.length} · ${name}` : "Idle"}
        </p>
      </div>
    </Block>
  );
}

const SPRINGS = [
  {
    label: "Snappy spring",
    detail: "465 ms · ζ 0.83 · indicators, knobs, toasts",
    className: "duration-[465ms] ease-spring",
  },
  {
    label: "Soft spring",
    detail: "685 ms · ζ 1.0 · panels, drawers, morphs",
    className: "duration-[685ms] ease-spring-soft",
  },
  {
    label: "Standard ease",
    detail: "320 ms · cubic-bezier(.2,0,0,1) · fades",
    className: "duration-(--d3) ease-standard",
  },
] as const;

export function SpringsSection() {
  const [end, setEnd] = useState<"start" | "end">("start");
  return (
    <Block
      id="springs"
      eyebrow="Motion"
      title="Springs, side by side"
      lede="CSS linear() springs, no motion library. Only transform moves. With reduced motion each puck jumps."
    >
      <Segmented
        label="Puck position"
        value={end}
        onValueChange={setEnd}
        options={[
          { value: "start", label: "Start" },
          { value: "end", label: "End" },
        ]}
      />
      <div className="grid gap-4">
        {SPRINGS.map((s) => (
          <div key={s.label} className="grid gap-1.5">
            <div className="flex items-baseline justify-between gap-3">
              <span className="font-[580] text-ui">{s.label}</span>
              <span className="text-caption text-muted-foreground">{s.detail}</span>
            </div>
            <div className="@container relative h-10 rounded-capsule border border-border bg-surface-2 p-1">
              <span
                aria-hidden="true"
                className={`block size-8 rounded-capsule bg-primary shadow-card transition-[translate] ${s.className} ${end === "end" ? "translate-x-[calc(100cqi-2rem)] rtl:-translate-x-[calc(100cqi-2rem)]" : ""}`}
              />
            </div>
          </div>
        ))}
      </div>
    </Block>
  );
}
