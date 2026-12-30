import { type RefObject, useEffect, useState } from "react";

/**
 * Which sides of a sideways scroller hide content (1.9a the board, 1.14a the tables): set them as
 * `data-overflow-start` and `data-overflow-end` on an `.edge-fade` element, which fades those edges.
 */
export function useOverflowEdges(ref: RefObject<HTMLElement | null>) {
  const [edges, setEdges] = useState({ start: false, end: false });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let frame = 0;
    const measure = () => {
      frame = 0;
      // RTL scrolls with negative `scrollLeft`; its magnitude is the distance from the start.
      const offset = Math.abs(el.scrollLeft);
      const start = offset > 1;
      const end = offset + el.clientWidth < el.scrollWidth - 1;
      setEdges((prev) => (prev.start === start && prev.end === end ? prev : { start, end }));
    };
    const schedule = () => {
      if (frame === 0) frame = requestAnimationFrame(measure);
    };
    measure();
    el.addEventListener("scroll", schedule, { passive: true });
    const observer = new ResizeObserver(schedule);
    observer.observe(el);
    for (const child of Array.from(el.children)) observer.observe(child);
    return () => {
      el.removeEventListener("scroll", schedule);
      observer.disconnect();
      if (frame !== 0) cancelAnimationFrame(frame);
    };
  }, [ref]);
  return edges;
}
