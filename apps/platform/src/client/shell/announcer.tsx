import { useRouter } from "@tanstack/react-router";
import { useEffect, useState } from "react";

/**
 * Route-change focus and announcement (ADR-0017 U6; the router has neither). After a navigation
 * that changes the path (not the first load, not a search-only change), focus moves to the new
 * page's `<h1>` and a polite live region names it. Pages are lazy, so the heading is looked for over
 * a few frames. A page that arrives with a modal dialog open (a client's drawer opened from another
 * page, 1.9b) keeps focus in the dialog: the heading is only announced.
 */
export function RouteAnnouncer() {
  const router = useRouter();
  const [message, setMessage] = useState("");
  useEffect(
    () =>
      router.subscribe("onRendered", (event) => {
        if (!event.fromLocation || !event.pathChanged) return;
        let frames = 0;
        const attempt = () => {
          const heading = document.querySelector<HTMLElement>("main h1");
          if (heading) {
            if (!heading.hasAttribute("tabindex")) heading.tabIndex = -1;
            const modal = document.querySelector('[role="dialog"][data-open]');
            if (modal === null) heading.focus({ preventScroll: true });
            setMessage(heading.textContent?.trim() ?? "");
          } else if (frames++ < 30) {
            requestAnimationFrame(attempt);
          }
        };
        requestAnimationFrame(attempt);
      }),
    [router],
  );
  return (
    <p role="status" aria-live="polite" aria-atomic="true" className="sr-only">
      {message}
    </p>
  );
}
