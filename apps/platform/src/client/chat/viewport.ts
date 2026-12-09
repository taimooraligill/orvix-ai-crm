import { useEffect, useState } from "react";

/**
 * The on-screen keyboard and the phone sheet (ADR-0018 U4). The viewport meta asks for
 * `interactive-widget=resizes-content`: Chrome on Android then shrinks the layout viewport, so the
 * bottom sheet (`85dvh`, fixed to the bottom) already ends above the keyboard. iOS Safari ignores
 * it (WebKit bug 259770) and only shrinks the visual viewport, so a fixed bottom sheet would sit
 * under the keyboard. The fallback reads `visualViewport` while a field inside the sheet has focus
 * and lifts the sheet by the covered height. The inset is 0 wherever the layout viewport resizes
 * (Android, desktop), and it is dropped on blur, because iOS can leave a stale `offsetTop` after
 * the keyboard closes. Scoped to the chat sheet: no other page or route changes.
 */

export interface ViewportMetrics {
  innerHeight: number;
  height: number;
  offsetTop: number;
}

/** The height a keyboard covers at the bottom of the layout viewport (0 when nothing does). */
export function keyboardInset({ innerHeight, height, offsetTop }: ViewportMetrics): number {
  return Math.max(0, Math.round(innerHeight - height - offsetTop));
}

export interface KeyboardBox {
  /** Lift the sheet by this much (`bottom`). */
  inset: number;
  /** The visible height above the keyboard. */
  height: number;
}

type ViewportLike = Pick<
  VisualViewport,
  "height" | "offsetTop" | "addEventListener" | "removeEventListener"
>;

/** The sheet's box while typing with an overlaying keyboard (iOS), else `null`. */
export function useKeyboardBox(
  /** The sheet element (from a callback ref: Base UI mounts the popup after the host renders). */
  el: HTMLElement | null,
  enabled: boolean,
  viewport: ViewportLike | null = typeof window === "undefined" ? null : window.visualViewport,
): KeyboardBox | null {
  const [box, setBox] = useState<KeyboardBox | null>(null);
  useEffect(() => {
    if (!enabled || viewport === null || el === null) return;
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const active = document.activeElement;
        const typing =
          active !== null && el.contains(active) && active.matches("textarea, input, select");
        const inset = keyboardInset({
          innerHeight: window.innerHeight,
          height: viewport.height,
          offsetTop: viewport.offsetTop,
        });
        setBox(typing && inset > 0 ? { inset, height: Math.round(viewport.height) } : null);
      });
    };
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    el.addEventListener("focusin", update);
    el.addEventListener("focusout", update);
    update();
    return () => {
      cancelAnimationFrame(frame);
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
      el.removeEventListener("focusin", update);
      el.removeEventListener("focusout", update);
      setBox(null);
    };
  }, [el, enabled, viewport]);
  return box;
}
