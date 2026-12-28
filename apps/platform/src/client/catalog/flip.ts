import { prefersReducedMotion, springEasing } from "@orvix-ai-crm/ui";
import { type RefObject, useEffect, useLayoutEffect, useRef } from "react";

interface Point {
  x: number;
  y: number;
}

const STILL: Point = { x: 0, y: 0 };

const keyedIn = (root: HTMLElement | null) =>
  root?.querySelectorAll<HTMLElement>("[data-flip-key]") ?? [];

/** What an element's own glide moves it by right now. */
const glideOf = (el: Element): Point => {
  const matrix = new DOMMatrixReadOnly(getComputedStyle(el).transform);
  return { x: matrix.e, y: matrix.f };
};

/** The same for what holds it: its nearest keyed ancestor (document order puts that one first). */
const holderIn = (moved: Map<Element, Point>, el: Element): Point => {
  const holder = el.parentElement?.closest("[data-flip-key]");
  return (holder && moved.get(holder)) || STILL;
};

/** What a list shows, and whether what stayed in it glides to its new place. */
export interface Listed {
  ids: readonly string[];
  /** What a table's rows answer: its filters, search and sort. */
  question: string | undefined;
  /** Every row that question has shown so far. */
  shown: ReadonlySet<string>;
  glides: boolean;
}

export const listOf = (ids: readonly string[], question?: string): Listed => ({
  ids,
  question,
  shown: new Set(ids),
  glides: false,
});

/**
 * The list after `was`. Cards glide on any change. A table's rows glide only when some left or came
 * back and the rest kept their order (a delete, its Undo, a failed delete; 1.11c, ADR-0021 C8): the
 * answer to a new question and a row it hasn't shown yet are there at once.
 */
export function nextList(was: Listed, ids: readonly string[], question?: string): Listed {
  const now = listOf(ids, question);
  const changed = ids.join() !== was.ids.join();
  if (question === undefined) return { ...now, glides: changed };
  if (question !== was.question) return now;
  const before = new Set(was.ids);
  const kept = was.ids.filter((id) => now.shown.has(id));
  return {
    ...now,
    shown: new Set([...was.shown, ...ids]),
    glides:
      changed &&
      ids.every((id) => was.shown.has(id)) &&
      kept.join() === ids.filter((id) => before.has(id)).join(),
  };
}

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
 *
 * A change that lands while things still glide takes them from where they are on screen (1.11b, the
 * week view's rule): places are kept without the glides, so nothing jumps.
 *
 * A table passes the question its rows answer: see `nextList` for when it glides.
 */
export function useFlip(
  container: RefObject<HTMLElement | null>,
  ids: readonly string[],
  question?: string,
): void {
  const places = useRef(new Map<string, Point>());
  const last = useRef(listOf(ids, question));
  /** Each element's place without any glide, and what the running ones move it by. */
  const measure = () => {
    const now = new Map<string, Point>();
    const gliding = new Map<Element, Point>();
    for (const el of keyedIn(container.current)) {
      const held = holderIn(gliding, el);
      const own = glideOf(el);
      const by = { x: held.x + own.x, y: held.y + own.y };
      gliding.set(el, by);
      const r = el.getBoundingClientRect();
      now.set(el.dataset.flipKey as string, {
        x: r.left + window.scrollX - by.x,
        y: r.top + window.scrollY - by.y,
      });
    }
    return { now, gliding };
  };
  // No dependency list: it runs after every commit, on purpose (places must stay current).
  useLayoutEffect(() => {
    const { now, gliding } = measure();
    last.current = nextList(last.current, ids, question);
    if (last.current.glides && !prefersReducedMotion()) {
      const easing = springEasing("spring-soft", container.current ?? undefined);
      // What each element is moved by at the start, its keyed ancestors' glides included.
      const carried = new Map<Element, Point>();
      for (const el of keyedIn(container.current)) {
        const base = holderIn(carried, el);
        const own = glideOf(el);
        carried.set(el, { x: base.x + own.x, y: base.y + own.y });
        const before = places.current.get(el.dataset.flipKey as string);
        const after = now.get(el.dataset.flipKey as string);
        const by = gliding.get(el);
        if (!before || !after || !by) continue;
        const dx = before.x + by.x - after.x - base.x;
        const dy = before.y + by.y - after.y - base.y;
        // It hasn't moved, or its own glide is already taking it there.
        if (Math.abs(dx - own.x) < 0.5 && Math.abs(dy - own.y) < 0.5) continue;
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
      places.current = measure().now;
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
}
