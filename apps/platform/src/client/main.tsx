import "@orvix-ai-crm/ui/styles/fonts.css";
import "./styles.css";
import "virtual:orvix-theme.css";
import { startAppearance } from "@orvix-ai-crm/ui";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

function App() {
  return (
    <main>
      <h1>Orvix AI CRM</h1>
      <p>
        Hello from Cloudflare Workers. API health: <code>/api/health</code>
      </p>
    </main>
  );
}

startAppearance();

const rootElement = document.getElementById("root");
if (!rootElement) throw new Error("#root element not found");

// `/__preview/*` exists only in dev and `ORVIX_PREVIEW=1` builds (ADR-0016, U6); in production
// `__ORVIX_PREVIEW__` is the literal `false`, so the import below is dropped from the bundle.
if (__ORVIX_PREVIEW__ && location.pathname.startsWith("/__preview")) {
  void import("./preview/preview").then(({ renderPreview }) => renderPreview(rootElement));
} else {
  createRoot(rootElement).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
