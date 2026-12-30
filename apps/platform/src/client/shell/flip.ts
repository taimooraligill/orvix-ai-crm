import { prefersReducedMotion, springEasing } from "@orvix-ai-crm/ui";
import { type RefObject, useEffect, useLayoutEffect, useRef } from "react";

export interface Point {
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

/** A keyed element: its place without any glide, and what its own running glide moves it by. */
export interface Placed {
  key: string;
  /** Its nearest keyed ancestor's index in the same list (document order puts that one first). */
  holder: number;
  place: Point;
  own: Point;
}

/** What each element is moved by on screen: its own glide and those of everything that holds it. */
function carriedBy(items: readonly Pick<Placed, "holder" | "own">[]): Point[] {
  const moved: Point[] = [];
  for (const { holder, own } of items) {
    const base = moved[holder] ?? STILL;
    moved.push({ x: base.x + own.x, y: base.y + own.y });
  }
  return moved;
}

/**
 * Where each element's own glide starts, so that nothing moves on screen as it begins: the way from
 * its old place, less what its keyed ancestors' glides already carry (nested keys, 1.11a). `null`
 * for one that needs no new glide: it's new, it hasn't moved, or its own glide already goes there.
 */
export function glideStarts(
  items: readonly Placed[],
  before: ReadonlyMap<string, Point>,
): (Point | null)[] {
  const running = carriedBy(items);
  const moved: Point[] = [];
  return items.map(({ key, holder, place, own }, i) => {
    const base = moved[holder] ?? STILL;
    const was = before.get(key);
    const by = running[i] ?? STILL;
    const start = was && {
      x: was.x + by.x - place.x - base.x,
      y: was.y + by.y - place.y - base.y,
    };
    const glides =
      start !== undefined && (Math.abs(start.x - own.x) >= 0.5 || Math.abs(start.y - own.y) >= 0.5);
    const now = glides ? start : own;
    moved.push({ x: base.x + now.x, y: base.y + now.y });
    return glides ? start : null;
  });
}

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
  /** The keyed elements with their places, less what the running glides move them by. */
  const measure = () => {
    const els = [...keyedIn(container.current)];
    const items = els.map((el) => {
      const r = el.getBoundingClientRect();
      const holder = el.parentElement?.closest<HTMLElement>("[data-flip-key]");
      return {
        key: el.dataset.flipKey as string,
        holder: holder ? els.indexOf(holder) : -1,
        place: { x: r.left + window.scrollX, y: r.top + window.scrollY },
        own: glideOf(el),
      };
    });
    carriedBy(items).forEach((by, i) => {
      const { place } = items[i] as Placed;
      place.x -= by.x;
      place.y -= by.y;
    });
    return { els, items, now: new Map(items.map(({ key, place }) => [key, place])) };
  };
  // No dependency list: it runs after every commit, on purpose (places must stay current).
  useLayoutEffect(() => {
    const { els, items, now } = measure();
    last.current = nextList(last.current, ids, question);
    if (last.current.glides && !prefersReducedMotion()) {
      const easing = springEasing("spring-soft", container.current ?? undefined);
      glideStarts(items, places.current).forEach((start, i) => {
        if (!start) return;
        els[i]?.animate(
          [{ transform: `translate(${start.x}px, ${start.y}px)` }, { transform: "none" }],
          { duration: 520, easing },
        );
      });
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
