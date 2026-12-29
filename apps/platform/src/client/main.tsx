import "@orvix-ai-crm/ui/styles/fonts.css";
import "./styles.css";
import "virtual:orvix-theme.css";
import { startAppearance } from "@orvix-ai-crm/ui";
import { createRoot, hydrateRoot } from "react-dom/client";
import { App, createAppRouter, markHydrating } from "./router";

startAppearance();

const rootElement = document.getElementById("root");
if (!rootElement) throw new Error("#root element not found");
const root = rootElement;

/**
 * Boot order (ADR-0017 §7): the appearance runtime (the head script already painted the stored
 * mode), then, in dev and `ORVIX_PREVIEW=1` builds only, the MSW service worker (it also serves the
 * preview pages' cached images, ADR-0018 D6), the ready mark for pictures (ADR-0023) and either a
 * `/__preview/*` page (outside the router, ADR-0016 U6) or the router. In production
 * `__ORVIX_PREVIEW__` is the literal `false`, so these dynamic imports are dropped from the bundle
 * (`check:bundle` fails otherwise).
 */
async function boot(): Promise<void> {
  if (__ORVIX_PREVIEW__) {
    const { startMocks } = await import("./mocks/browser");
    await startMocks();
    const { watchPage } = await import("./preview/watch");
    watchPage();
    if (location.pathname.startsWith("/__preview")) {
      const { renderPreview } = await import("./preview/preview");
      renderPreview(root);
      return;
    }
  }
  // Nothing fetches until the router renders, so the mocks are ready before the first request.
  const router = createAppRouter();
  // `/` arrives prerendered (ADR-0017 "Revision 1.7"): resolve its route chunk first, so the first
  // client render matches the markup and React adopts it. Every other path starts from the empty
  // route shell.
  if (root.firstElementChild && location.pathname === "/") {
    markHydrating(router);
    await router.load();
    hydrateRoot(root, <App router={router} />);
  } else {
    createRoot(root).render(<App router={router} />);
  }
}

void boot();
