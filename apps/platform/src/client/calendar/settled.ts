import { type RefCallback, useCallback, useRef, useState, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";

/**
 * A day column's width as it will be once everything has stopped moving (1.11b, ADR-0021 B3). A
 * side panel or the rail changes the page's width on a spring for about half a second, past its
 * goal and back; a header laid out at the moving width would wrap again and again on the way, and
 * push the hours down each time. Laid out at this one, it changes once:
 *
 * - narrower: at once, from the first frame, so nothing is ever clipped on the way;
 * - wider: as soon as the column is that wide.
 */

/** A side panel moves its margin along with its width (`.side-panel`, 1.11c). */
const SIZE = /^(?:inline-size|width|flex-basis|margin(?:-\w+)*)$/;

/** The CSS transitions changing an element's size, or the space beside it, anywhere on the page. */
function sizing(): CSSTransition[] {
  if (typeof document.getAnimations !== "function") return [];
  return document
    .getAnimations()
    .filter(
      (a): a is CSSTransition =>
        a instanceof CSSTransition && SIZE.test(a.transitionProperty) && a.playState === "running",
    );
}

/**
 * The width `el` will have when the running size transitions are over: their clocks go to the end,
 * the width is read, and they go back, all before anything paints.
 */
export function settledWidthOf(el: HTMLElement): number {
  const moving = sizing();
  const times = moving.map((a) => a.currentTime);
  for (const a of moving) {
    const end = Number(a.effect?.getComputedTiming().endTime ?? 0);
    // Just short of the end: reaching it would finish the transition.
    a.currentTime = Math.max(0, end - 0.01);
  }
  const width = el.getBoundingClientRect().width;
  moving.forEach((a, i) => {
    a.currentTime = times[i] ?? 0;
  });
  return width;
}

/**
 * The settled width of a day column (`null` before the first layout), and the ref for the one it's
 * measured on. Days are replaced when the week changes, so measuring starts and ends with the
 * element: an observer left on a removed one would report a width of 0.
 */
export function useSettledWidth(): [width: number | null, column: RefCallback<HTMLElement>] {
  const [settled, setSettled] = useState<number | null>(null);
  const held = useRef<number | null>(null);
  const column = useCallback((el: HTMLElement | null) => {
    if (!el) return;
    const measure = (commit: (width: number) => void) => {
      const now = el.getBoundingClientRect().width;
      const goal = settledWidthOf(el);
      const before = held.current;
      if (before !== null && Math.abs(goal - before) < 0.05) return;
      // Wider only once there's room for it, so the header never reaches past its column.
      if (before !== null && goal > before && now < goal - 0.5) return;
      held.current = goal;
      commit(goal);
    };
    measure(setSettled);
    // Inside the callback, so the new layout is part of the frame that changed the width.
    const observer = new ResizeObserver(() =>
      measure((width) => flushSync(() => setSettled(width))),
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [settled, column];
}

/** The page's text against its 16 px: Text size L is 1.0625, Chrome's own "Large" is 1.25. */
const textScale = (): number =>
  Number.parseFloat(getComputedStyle(document.documentElement).fontSize) / 16;
const onTextSize = (changed: () => void): (() => void) => {
  const observer = new MutationObserver(changed);
  observer.observe(document.documentElement, { attributeFilter: ["data-text"] });
  return () => observer.disconnect();
};

/**
 * What the week's hours, blocks and lanes grow by, so larger text has the room it needs (1.14a).
 * Never below 1: at Text size S a touch target keeps its 44 px.
 */
export const useTextScale = (): number => Math.max(1, useSyncExternalStore(onTextSize, textScale));
