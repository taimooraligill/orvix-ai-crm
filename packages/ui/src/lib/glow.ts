/**
 * Glow budget (design-system §9, ADR-0016 §3): the underglow is opt-in (`glow` → `data-glow`) and a
 * view shows at most one glowing action. A view is the nearest `[data-view]` ancestor (dialogs and
 * sheets are their own views), else the whole document. Development builds warn in the console;
 * the browser tests and the preview gate assert it.
 */

export const GLOW_LIMIT = 1;
const GLOW = "[data-glow]";
const VIEW = "[data-view]";

/** The view an element belongs to: its nearest `[data-view]`, or the document element. */
export function glowViewOf(el: Element): Element {
  return el.closest(VIEW) ?? el.ownerDocument.documentElement;
}

function visible(el: Element): boolean {
  return typeof el.checkVisibility === "function" ? el.checkVisibility() : true;
}

/** Visible glowing actions per view under `root` (views without any are omitted). */
export function glowCounts(root: ParentNode = document): Map<Element, number> {
  const counts = new Map<Element, number>();
  for (const el of root.querySelectorAll(GLOW)) {
    if (!visible(el)) continue;
    const view = glowViewOf(el);
    counts.set(view, (counts.get(view) ?? 0) + 1);
  }
  return counts;
}

/** Views over the budget. */
export function glowViolations(root: ParentNode = document): { view: Element; count: number }[] {
  return [...glowCounts(root)]
    .filter(([, count]) => count > GLOW_LIMIT)
    .map(([view, count]) => ({ view, count }));
}

const warned = new WeakMap<Element, number>();

/** Development-only check, run after a glowing action mounts (once per view and count). */
export function reportGlowBudget(el: Element): void {
  queueMicrotask(() => {
    if (!el.isConnected) return;
    const view = glowViewOf(el);
    const count = glowCounts(view.ownerDocument).get(view) ?? 0;
    if (count > GLOW_LIMIT && warned.get(view) !== count) {
      warned.set(view, count);
      console.warn(
        `[orvix-ui] Glow budget: ${count} glowing actions in one view (at most ${GLOW_LIMIT}; design-system §9). Keep \`glow\` on the single primary action, or mark separate views with data-view.`,
        view,
      );
    }
  });
}
