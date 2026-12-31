import type { Page } from "@playwright/test";

/**
 * Tap areas on touch (design-system §15): somewhere in every control, a 44 px circle must belong to
 * that control. A label counts as its field's target. Links and citations inside a sentence are left
 * out (WCAG 2.5.8's inline exception), and so are disabled controls. Scrolls the page.
 */
export async function tapAreas(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const RADIUS = 21;
    const CONTROLS = [
      'a[href], button, input:not([type="hidden"]), select, textarea, summary',
      ...["button", "tab", "switch", "checkbox", "radio", "option", "menuitem", "combobox"].map(
        (role) => `[role="${role}"]`,
      ),
    ].join(", ");
    // Popovers, menus and lists have a side they open to. The assistant's panel and sheets stay.
    const PASSING = '[data-side]:not([data-slot="side-panel"], [data-slot="sheet-content"])';
    const around = Array.from({ length: 12 }, (_, i) => {
      const angle = (i * Math.PI) / 6;
      return [Math.cos(angle) * RADIUS, Math.sin(angle) * RADIUS] as const;
    });
    const inWindow = (x: number, y: number) =>
      x >= 0 && y >= 0 && x < innerWidth && y < innerHeight;
    const inSentence = (el: HTMLElement) =>
      // Two citations of one sentence stand side by side and share their room.
      el.dataset.slot === "citation-chip" ||
      (el.tagName === "A" &&
        getComputedStyle(el).display === "inline" &&
        [...(el.parentElement?.childNodes ?? [])].some(
          (node) => node.nodeType === Node.TEXT_NODE && (node.textContent ?? "").trim().length > 1,
        ));
    const found = new Set<string>();
    for (const el of document.querySelectorAll<HTMLElement>(CONTROLS)) {
      if (
        !el.checkVisibility({ visibilityProperty: true, opacityProperty: true }) ||
        el.matches(':disabled, [aria-disabled="true"]') ||
        el.closest('[inert], [aria-hidden="true"], .sr-only, [data-base-ui-focus-guard]') ||
        inSentence(el)
      ) {
        continue;
      }
      const label =
        el.closest("label") ??
        (el.id ? document.querySelector(`label[for="${CSS.escape(el.id)}"]`) : null);
      const kind = el.getAttribute("role") ?? el.getAttribute("type") ?? "";
      const small = /^(checkbox|radio|switch)$/.test(kind);
      const target = small && label ? label : el;
      const { width, height } = target.getBoundingClientRect();
      if (width < 2 || height < 2) continue;
      // The edge of a scroller isn't the control's.
      target.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });
      const box = target.getBoundingClientRect();
      const own = (x: number, y: number) => {
        const hit = document.elementFromPoint(x, y);
        if (!hit) return false;
        if (el.contains(hit)) return true;
        // Under an open popover or menu, which goes away with the next tap.
        if (hit.closest(PASSING)?.contains(el) === false) return true;
        if (label === null) return false;
        return hit === label || (label.contains(hit) && !hit.closest("a, button:not([role])"));
      };
      const [x, y] = [box.left + box.width / 2, box.top + box.height / 2];
      // Outside the window, or another layer lies over it.
      if (!inWindow(x, y) || !own(x, y)) continue;
      const inset = Math.min(22, box.width / 2);
      const fits = [x, box.left + inset, box.right - inset].some((from) =>
        around.every(([dx, dy]) => !inWindow(from + dx, y + dy) || own(from + dx, y + dy)),
      );
      if (fits) continue;
      const reach = (dx: number, dy: number) => {
        let steps = 0;
        while (steps < 30 && own(x + dx * (steps + 1), y + dy * (steps + 1))) steps++;
        return steps;
      };
      const wide = reach(-1, 0) + reach(1, 0) + 1;
      const high = reach(0, -1) + reach(0, 1) + 1;
      const text = (el.getAttribute("aria-label") ?? el.textContent ?? "").trim();
      const slot = el.dataset.slot ?? el.tagName.toLowerCase();
      found.add(`tap area: ${slot} “${text.replace(/\s+/g, " ").slice(0, 34)}” ${wide}×${high} px`);
    }
    return [...found];
  });
}
