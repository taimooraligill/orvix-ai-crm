import { type CSSProperties, useEffect, useState } from "react";
import { flushSync } from "react-dom";

/**
 * Where workspace toasts sit (design-system §11 "Toast"; the 1.9b audit, editor sheets since 1.10b).
 * Its own module, imported by the workspace only: `shell/hooks.ts` rides the landing page's first
 * load (the landing reads `useDocumentTitle`), and exports used anywhere stay in their module (the
 * 1.10a gotcha), so this code would ship to the landing from there.
 */

// ── Where toasts may sit (1.9b audit) ───────────────────────────────────────────────────────

/** The toast's width cap (26rem) and its gap to what it must not cover. */
const TOAST_MAX_PX = 416;
const TOAST_GAP_PX = 8;
/** Less free width than this beside an editor sheet, and the toast sits above its footer instead. */
const TOAST_MIN_PX = 280;
/**
 * Sheets toasts must not cover carry `data-toast-avoid`, and the part toasts lift above (their
 * footer, with Save) `data-toast-footer` (1.11a, ADR-0021 U4; the listing and document editors since
 * 1.10b, the booking sheet since 1.11a). `data-open` and `data-closing` say when they count.
 */
const AVOID_SLOTS = "[data-toast-avoid]";
/** An open sheet to avoid, unless a delete is closing it (its toast mustn't start beside it). */
const AVOID_SHEETS = "[data-toast-avoid][data-open]:not([data-closing])";

/**
 * Toasts stay at the bottom centre, but of the area that's free (design-system §11 "Toast"):
 * just above an open assistant sheet's composer and the notices over it, which people must read
 * (1.13), across the composer's width (tablets and phones); over the main column while a desktop
 * side panel is open, so the panel and its composer stay uncovered; above the floating dock on
 * phones. An open editor sheet (the listing or document editor, 1.10b)
 * is covered too: the toast sits over the main column beside it, or just above the sheet's footer
 * where it leaves too little room, so it never covers Save. `undefined` keeps the default (the
 * viewport's bottom centre).
 */
export function measureToastArea(sidePanelOpen: boolean): CSSProperties | undefined {
  const vw = document.documentElement.clientWidth;
  const vh = window.innerHeight;
  const editor = document.querySelector<HTMLElement>(AVOID_SHEETS);
  if (editor) {
    const sheet = editor.getBoundingClientRect();
    const main = document.getElementById("main")?.getBoundingClientRect();
    const start = Math.max(0, main?.left ?? 0);
    const end = Math.min(vw, main?.right ?? vw);
    // The free strip beside a side sheet: the sheet's `data-side` and the text direction say where
    // it is (an end sheet sits right in LTR, left in RTL); a bottom sheet leaves no strip.
    const side = editor.getAttribute("data-side");
    if (side === "end" || side === "start") {
      const right = (side === "end") === (getComputedStyle(editor).direction !== "rtl");
      const free = right
        ? { left: start, right: Math.min(end, sheet.left - TOAST_GAP_PX) }
        : { left: Math.max(start, sheet.right + TOAST_GAP_PX), right: end };
      if (free.right - free.left >= TOAST_MIN_PX + 32) {
        return {
          left: Math.round(free.left),
          right: Math.round(vw - free.right),
          width: Math.round(Math.min(TOAST_MAX_PX, free.right - free.left - 32)),
        };
      }
    }
    const footer = editor.querySelector("[data-toast-footer]");
    const top = footer?.getBoundingClientRect().top ?? sheet.bottom;
    return {
      left: Math.round(sheet.left),
      right: Math.round(vw - sheet.right),
      bottom: Math.round(vh - top + TOAST_GAP_PX),
      width: Math.round(Math.min(TOAST_MAX_PX, sheet.width - 32)),
    };
  }
  const composer = document.querySelector<HTMLElement>(
    '[role="dialog"][data-open] [data-slot="composer"]',
  );
  if (composer) {
    const r = composer.getBoundingClientRect();
    // The foot starts with 8 px of its own padding: that's the gap to its first notice.
    const foot = composer.closest('[data-slot="chat-foot"]')?.getBoundingClientRect().top;
    return {
      left: Math.round(r.left),
      right: Math.round(vw - r.right),
      bottom: Math.round(vh - (foot ?? r.top - TOAST_GAP_PX)),
      width: Math.round(Math.min(TOAST_MAX_PX, r.width)),
    };
  }
  const dock = document.querySelector<HTMLElement>('[data-slot="dock"]');
  const main = document.getElementById("main");
  if (!dock && !(sidePanelOpen && main)) return undefined;
  const area: CSSProperties = {};
  if (dock) area.bottom = Math.round(vh - dock.getBoundingClientRect().top + TOAST_GAP_PX);
  if (sidePanelOpen && main) {
    const m = main.getBoundingClientRect();
    area.left = Math.round(Math.max(0, m.left));
    area.right = Math.round(Math.max(0, vw - m.right));
    area.width = Math.round(Math.min(TOAST_MAX_PX, m.width - 32));
  }
  return area;
}

const sameArea = (a: CSSProperties | undefined, b: CSSProperties | undefined) =>
  JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** The toasts on the page, without those that are leaving. */
const TOASTS = '[data-slot="toast"]:not([data-ending-style])';
const toastsNow = () => [...document.querySelectorAll<HTMLElement>(TOASTS)];
/**
 * The toasts drawn at least once. Until its first frame a toast may still take a better place: a
 * delete adds its toast and closes the sheet in one go.
 */
const seen = new WeakSet<Element>();
/** What no toast may cover: an editor sheet, the foot of an open assistant sheet, the phone's dock. */
const COVERABLE = `${AVOID_SHEETS}, [role="dialog"][data-open] [data-slot="chat-foot"], [data-slot="dock"]`;

type Box = Pick<DOMRect, "left" | "right" | "top" | "bottom">;

/**
 * May the toasts people can already see stay where they are (1.14a)? When a sheet closes, the middle
 * of the free area moves by up to 192 px, and a toast someone is reading would jump there. It stays,
 * unless it stands on something no toast may cover (`others`), or outside the main column (`column`)
 * beside an open side panel.
 */
export function mayStay(toasts: Box, column: Box | null, others: readonly Box[]): boolean {
  if (column && (toasts.left < column.left || toasts.right > column.right)) return false;
  return others.every(
    (box) =>
      toasts.right <= box.left ||
      toasts.left >= box.right ||
      toasts.bottom <= box.top ||
      toasts.top >= box.bottom,
  );
}

/** The same for the page as it is. At rest, so a toast that is still rising counts where it's going. */
function toastsMayStay(sidePanelOpen: boolean): boolean {
  const drawn = toastsNow().filter((toast) => seen.has(toast));
  const place = drawn[0]?.closest('[data-slot="toaster"]')?.getBoundingClientRect();
  if (!place) return false;
  const top = place.bottom - Math.max(...drawn.map((toast) => toast.offsetHeight));
  const main = sidePanelOpen ? document.getElementById("main") : null;
  return mayStay(
    { left: place.left, right: place.right, top, bottom: place.bottom },
    main ? main.getBoundingClientRect() : null,
    [...document.querySelectorAll(COVERABLE)].map((other) => other.getBoundingClientRect()),
  );
}

/**
 * `measureToastArea`, kept current: on resize, when panels open or close, while a sheet slides in
 * (transition ends), and as the composer grows with a draft or a notice arrives above it. Toasts
 * that are showing keep their place where they can (`toastsMayStay`): only a new window size, or the
 * main column moving beside a side panel, takes them along.
 */
export function useToastArea(
  sidePanelOpen: boolean,
  sheetOpen: boolean,
): CSSProperties | undefined {
  const [area, setArea] = useState<CSSProperties | undefined>(undefined);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `sheetOpen` restarts the short poll for a sheet's lazily loaded composer.
  useEffect(() => {
    let frame = 0;
    let watched: Element | null = null;
    let resized = false;
    let column = "";
    const resize = new ResizeObserver(() => schedule());
    const measure = () => {
      const box = document.getElementById("main")?.getBoundingClientRect();
      const now = `${box?.left} ${box?.right}`;
      const carried = resized || (sidePanelOpen && column !== "" && column !== now);
      resized = false;
      column = now;
      if (carried || !toastsMayStay(sidePanelOpen)) {
        const next = measureToastArea(sidePanelOpen);
        setArea((prev) => (sameArea(prev, next) ? prev : next));
      }
      const foot = document.querySelector('[role="dialog"][data-open] [data-slot="chat-foot"]');
      if (foot !== watched) {
        if (watched) resize.unobserve(watched);
        if (foot) resize.observe(foot);
        watched = foot;
      }
    };
    const schedule = () => {
      if (frame !== 0) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        measure();
        for (const toast of toastsNow()) seen.add(toast);
      });
    };
    // A sheet's chat loads on demand: look for its composer for a moment after it opens.
    let tries = 0;
    const poll = window.setInterval(() => {
      schedule();
      if (++tries >= 20) window.clearInterval(poll);
    }, 100);
    const main = document.getElementById("main");
    if (main) resize.observe(main);
    const onResize = () => {
      resized = true;
      schedule();
    };
    window.addEventListener("resize", onResize);
    document.addEventListener("transitionend", schedule, true);
    // Editor sheets open and close inside portals on <body> (1.10b): re-measure when they do. A
    // sheet that opens, closes or starts closing (a delete) is measured at once, before the next
    // paint, so a toast added in the same commit never shows at the old place.
    const portals = new MutationObserver((records) => {
      const sheet = records.some(
        (record) =>
          record.type === "attributes" &&
          record.target instanceof Element &&
          record.target.matches(AVOID_SLOTS),
      );
      if (!sheet) {
        schedule();
        return;
      }
      flushSync(measure);
      schedule();
    });
    portals.observe(document.body, {
      childList: true,
      subtree: true,
      attributeFilter: ["data-open", "data-closing", "data-toast-avoid"],
    });
    schedule();
    return () => {
      portals.disconnect();
      window.clearInterval(poll);
      window.removeEventListener("resize", onResize);
      document.removeEventListener("transitionend", schedule, true);
      resize.disconnect();
      if (frame !== 0) cancelAnimationFrame(frame);
    };
  }, [sidePanelOpen, sheetOpen]);
  return area;
}
