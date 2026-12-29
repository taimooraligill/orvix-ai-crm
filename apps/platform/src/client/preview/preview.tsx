import "@orvix-ai-crm/ui/styles/fonts-compare.css";
import "./preview.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { CalendarPreview } from "./calendar/calendar-page";
import { CatalogPreview } from "./catalog/catalog-page";
import { ChatPreview } from "./chat/chat-page";
import { InsightsPreview } from "./insights/insights-page";
import { KnowledgePreview } from "./knowledge/knowledge-page";
import { OgPage } from "./og-page";
import { PipelinePreview } from "./pipeline/pipeline-page";
import { PrimitivesPage } from "./primitives-page";
import { TokensPage } from "./tokens-page";

/** `/__preview/*` (dev and `ORVIX_PREVIEW=1` builds only; ADR-0016 U6). 1.13 adds the gallery; the
 * chat states (1.8a) sit under `/__preview/chat/<state>`, the pipeline states (1.9a) under
 * `/__preview/pipeline/<state>`, the catalog states (1.10a) under `/__preview/catalog/<state>`, the
 * knowledge states (1.10b) under `/__preview/knowledge/<state>`, the calendar states (1.11a) under
 * `/__preview/calendar/<state>`, the Insights states (1.12) under `/__preview/insights/<state>`. */
const PAGES: Record<string, { title: string; render: () => React.ReactNode }> = {
  "/__preview/tokens": { title: "Tokens, theming and type (1.5a)", render: () => <TokensPage /> },
  "/__preview/primitives": {
    title: "Primitives and craft layer (1.5b)",
    render: () => <PrimitivesPage />,
  },
  "/__preview/og": { title: "Open Graph image, 1200×630 (1.7)", render: () => <OgPage /> },
  "/__preview/chat": { title: "Chat states (1.8a)", render: () => <ChatPreview id={null} /> },
  "/__preview/pipeline": {
    title: "Pipeline states (1.9a)",
    render: () => <PipelinePreview id={null} />,
  },
  "/__preview/catalog": {
    title: "Catalog states (1.10a)",
    render: () => <CatalogPreview id={null} />,
  },
  "/__preview/knowledge": {
    title: "Knowledge states (1.10b)",
    render: () => <KnowledgePreview id={null} />,
  },
  "/__preview/calendar": {
    title: "Calendar states (1.11a)",
    render: () => <CalendarPreview id={null} />,
  },
  "/__preview/insights": {
    title: "Insights states (1.12)",
    render: () => <InsightsPreview id={null} />,
  },
};

function PreviewIndex() {
  return (
    <main data-orvix-preview="" className="mx-auto grid max-w-[60ch] gap-4 px-6 py-16">
      <h1 className="display text-page-title">Preview pages</h1>
      <ul className="grid gap-2">
        {Object.entries(PAGES).map(([path, page]) => (
          <li key={path}>
            <a href={path} className="text-link underline-offset-4 hover:underline">
              {page.title}
            </a>
          </li>
        ))}
      </ul>
    </main>
  );
}

export function renderPreview(root: HTMLElement): void {
  const path = location.pathname.replace(/\/+$/, "");
  // `/__preview/chat/<state>`: one page per chat state (1.8a; ADR-0018 §9).
  const chat = /^\/__preview\/chat\/([a-z-]+)$/.exec(path);
  if (chat) {
    createRoot(root).render(
      <StrictMode>
        <ChatPreview id={chat[1] ?? null} />
      </StrictMode>,
    );
    return;
  }
  // `/__preview/pipeline/<state>`: one page per pipeline state (1.9a; ADR-0019 §12).
  const pipeline = /^\/__preview\/pipeline\/([a-z-]+)$/.exec(path);
  if (pipeline) {
    createRoot(root).render(
      <StrictMode>
        <PipelinePreview id={pipeline[1] ?? null} />
      </StrictMode>,
    );
    return;
  }
  // `/__preview/catalog/<state>`: one page per catalog state (1.10a; ADR-0020).
  const catalog = /^\/__preview\/catalog\/([a-z-]+)$/.exec(path);
  if (catalog) {
    createRoot(root).render(
      <StrictMode>
        <CatalogPreview id={catalog[1] ?? null} />
      </StrictMode>,
    );
    return;
  }
  // `/__preview/calendar/<state>`: one page per calendar state (1.11a; ADR-0021).
  const calendar = /^\/__preview\/calendar\/([a-z-]+)$/.exec(path);
  if (calendar) {
    createRoot(root).render(
      <StrictMode>
        <CalendarPreview id={calendar[1] ?? null} />
      </StrictMode>,
    );
    return;
  }
  // `/__preview/knowledge/<state>`: one page per knowledge state (1.10b; ADR-0020).
  const knowledge = /^\/__preview\/knowledge\/([a-z-]+)$/.exec(path);
  if (knowledge) {
    createRoot(root).render(
      <StrictMode>
        <KnowledgePreview id={knowledge[1] ?? null} />
      </StrictMode>,
    );
    return;
  }
  // `/__preview/insights/<state>`: one page per Insights state (1.12; ADR-0022).
  const insights = /^\/__preview\/insights\/([a-z-]+)$/.exec(path);
  if (insights) {
    createRoot(root).render(
      <StrictMode>
        <InsightsPreview id={insights[1] ?? null} />
      </StrictMode>,
    );
    return;
  }
  const page = PAGES[path];
  document.title = page ? `${page.title} · preview` : "Preview pages";
  createRoot(root).render(<StrictMode>{page ? page.render() : <PreviewIndex />}</StrictMode>);
}
