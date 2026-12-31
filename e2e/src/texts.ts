import type { Page } from "@playwright/test";

/**
 * Larger text (design-system §15): every visible line of text, judged by its own box. Cut off by
 * something that hides its overflow, over another line, out of its button or cell, or a page that
 * scrolls sideways. A line that ends in "…" on purpose isn't cut.
 */
export async function textProblems(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    interface Line {
      left: number;
      right: number;
      top: number;
      bottom: number;
      el: Element;
      layer: Element;
      text: string;
    }
    const LAYERS =
      '[role="dialog"], [data-slot="toast"], [data-slot="dock"], [data-slot="rail"], [data-slot="mobile-top-bar"], header';
    const NOT_READ =
      '.sr-only, script, style, noscript, [inert], [data-header-ruler], svg, [data-slot="ambient-light"]';
    const found = new Set<string>();
    const lines: Line[] = [];
    const px = (n: number) => `${Math.round(n)} px`;
    const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = texts.nextNode(); node; node = texts.nextNode()) {
      const el = node.parentElement;
      const text = (node.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 32);
      if (!el || !text || el.closest(NOT_READ)) continue;
      if (!el.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue;
      const size = Number.parseFloat(getComputedStyle(el).fontSize);
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const line of range.getClientRects()) {
        if (line.width < 2 || line.height < 4) continue;
        let hidden = false;
        let shortened = false;
        let scrolled = false;
        // What can be seen of it: a line half scrolled away doesn't lie over the header above it.
        let { left, right, top, bottom } = line;
        for (
          let up: HTMLElement | null = el;
          up && up !== document.documentElement;
          up = up.parentElement
        ) {
          const style = getComputedStyle(up);
          if (style.clipPath !== "none" && up.offsetWidth <= 2) hidden = true;
          if (hidden) break;
          shortened ||= style.textOverflow === "ellipsis" || style.webkitLineClamp !== "none";
          const box = up.getBoundingClientRect();
          const clipsX = /hidden|clip/.test(style.overflowX);
          const clipsY = /hidden|clip/.test(style.overflowY);
          const scrolls = /auto|scroll/.test(`${style.overflowX} ${style.overflowY}`);
          if (clipsX || /auto|scroll/.test(style.overflowX)) {
            left = Math.max(left, box.left);
            right = Math.min(right, box.right);
          }
          if (clipsY || /auto|scroll/.test(style.overflowY)) {
            top = Math.max(top, box.top);
            bottom = Math.min(bottom, box.bottom);
          }
          const outside = (by: number) =>
            line.bottom <= box.top + by ||
            line.top >= box.bottom - by ||
            line.right <= box.left + by ||
            line.left >= box.right - by;
          if ((scrolls && outside(0)) || ((clipsX || clipsY) && outside(1))) {
            hidden = true;
            break;
          }
          // What scrolls may be cut, by its own area and by those around it: more can be scrolled to.
          scrolled ||= scrolls;
          if (scrolled && style.position !== "fixed") continue;
          if (scrolled) break;
          // A line's box is higher than its letters, more above them than below.
          const below = line.bottom - box.bottom;
          const above = box.top - line.top;
          if (clipsY && (below > size * 0.06 + 0.6 || above > size * 0.24 + 0.6)) {
            found.add(`cut: “${text}” by ${px(Math.max(below, above))} of ${px(line.height)}`);
            break;
          }
          const beside = Math.max(line.right - box.right, box.left - line.left);
          if (clipsX && !shortened && beside > 1.2) {
            found.add(`cut: “${text}” by ${px(beside)} at the side`);
            break;
          }
          if (style.position === "fixed") break;
        }
        if (hidden) continue;
        const own = el.closest('button, a, [data-slot="status-badge"], td, th, [role="tab"]');
        if (own && !shortened) {
          const box = own.getBoundingClientRect();
          const beside = Math.max(line.right - box.right, box.left - line.left);
          if (beside > 1.2) found.add(`out of its box: “${text}” by ${px(beside)}`);
        }
        const layer = el.closest(LAYERS) ?? document.body;
        // Without the room above and below the letters.
        top = Math.max(top, line.top + size * 0.24);
        bottom = Math.min(bottom, line.bottom - size * 0.24);
        lines.push({ left, right, top, bottom, el, layer, text });
      }
    }
    lines.sort((a, b) => a.top - b.top);
    for (const [i, a] of lines.entries()) {
      for (const b of lines.slice(i + 1)) {
        if (b.top >= a.bottom) break;
        if (a.el === b.el || a.layer !== b.layer || a.text === b.text) continue;
        const wide = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const high = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (wide > 2 && high > 2) found.add(`overlapping: “${a.text}” and “${b.text}”`);
      }
    }
    const sideways = document.documentElement.scrollWidth - innerWidth;
    if (sideways > 1) found.add(`the page scrolls sideways by ${px(sideways)}`);
    return [...found];
  });
}
