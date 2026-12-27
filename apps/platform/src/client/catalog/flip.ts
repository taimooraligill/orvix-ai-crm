import { prefersReducedMotion, springEasing } from "@orvix-ai-crm/ui";
import { type RefObject, useEffect, useLayoutEffect, useRef } from "react";

/**
 * Glides the catalog's cards and rows to their new places when the set of listings changes (a
 * delete, Undo, a failed delete coming back, new results): FLIP, measured at sub-pixel precision
 * in page coordinates, on `--spring-soft`. Chromium doesn't count a shift that a transform cancels
 * in the same frame (the 1.9b finding), so a row returning after a failed delete, seconds after
 * any input, moves its neighbours without a layout shift. Under reduced motion nothing glides.
 *
 * Keys may nest (1.11a: the agenda's day cards and the rows in them): an element glides by its own
 * move less what its keyed ancestors' glides already carry, so a card's rows ride the card and a row
 * that changed places inside it glides only the difference. The catalog's and knowledge base's lists
 * are flat, so nothing changes for them.
 */
export function useFlip(container: RefObject<HTMLElement | null>, ids: readonly string[]): void {
  const places = useRef(new Map<string, { x: number; y: number }>());
  const key = ids.join(",");
  const last = useRef(key);
  const measure = () => {
    const now = new Map<string, { x: number; y: number }>();
    for (const el of container.current?.querySelectorAll<HTMLElement>("[data-flip-key]") ?? []) {
      const r = el.getBoundingClientRect();
      now.set(el.dataset.flipKey as string, {
        x: r.left + window.scrollX,
        y: r.top + window.scrollY,
      });
    }
    return now;
  };
  // No dependency list: it runs after every commit, on purpose (places must stay current).
  useLayoutEffect(() => {
    const now = measure();
    const changed = key !== last.current;
    last.current = key;
    if (changed && !prefersReducedMotion()) {
      const easing = springEasing("spring-soft", container.current ?? undefined);
      // What each element is moved by at the start, its keyed ancestors' glides included (document
      // order puts an ancestor before what it holds).
      const carried = new Map<Element, { x: number; y: number }>();
      for (const el of container.current?.querySelectorAll<HTMLElement>("[data-flip-key]") ?? []) {
        const holder = el.parentElement?.closest("[data-flip-key]");
        const base = (holder && carried.get(holder)) || { x: 0, y: 0 };
        carried.set(el, base);
        const before = places.current.get(el.dataset.flipKey as string);
        const after = now.get(el.dataset.flipKey as string);
        if (!before || !after) continue;
        const dx = before.x - after.x - base.x;
        const dy = before.y - after.y - base.y;
        if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) continue;
        carried.set(el, { x: base.x + dx, y: base.y + dy });
        el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], {
          duration: 520,
          easing,
        });
      }
    }
    places.current = now;
  });
  // A resize moves everything without a commit: keep the places current.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `measure` reads refs only.
  useEffect(() => {
    const onResize = () => {
      places.current = measure();
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
}
