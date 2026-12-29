import "@orvix-ai-crm/ui/styles/fonts-compare.css";
import "./preview.css";
import { type ReactNode, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { AppPreview } from "./app/app-page";
import { ERRORS_STATES, FRAME_STATES, LANDING_STATES } from "./app/states";
import { CalendarPreview } from "./calendar/calendar-page";
import { calendarState } from "./calendar/states";
import { CatalogPreview } from "./catalog/catalog-page";
import { catalogState } from "./catalog/states";
import { ChatPreview } from "./chat/chat-page";
import { chatState } from "./chat/states";
import { CLIENT_SITE_STATES } from "./client-site/states";
import { type PageId, resolveAddress } from "./gallery";
import type { ClientSiteId } from "./gallery/client-site";
import type { ErrorsId } from "./gallery/errors";
import type { FrameId } from "./gallery/frame";
import type { LandingId } from "./gallery/landing";
import { GalleryIndex, UnknownAddress } from "./gallery-page";
import { InsightsPreview } from "./insights/insights-page";
import { insightsState } from "./insights/states";
import { KnowledgePreview } from "./knowledge/knowledge-page";
import { knowledgeState } from "./knowledge/states";
import { OgPage } from "./og-page";
import { PipelinePreview } from "./pipeline/pipeline-page";
import { pipelineState } from "./pipeline/states";
import { PrimitivesPage } from "./primitives-page";
import { type StateProps, useDrawn } from "./state-page";
import { TokensPage } from "./tokens-page";

/**
 * `/__preview/*` (dev and `ORVIX_PREVIEW=1` builds only; ADR-0016 U6, ADR-0023): the gallery, and one
 * page per state. The gallery's lists say what exists; an address they don't have is an error.
 */

function found<T>(state: T | undefined, { key }: { key: string }): T {
  if (state === undefined) throw new Error(`Preview: nothing draws ${key}.`);
  return state;
}

function ClientSite(props: StateProps) {
  const drawn = CLIENT_SITE_STATES[props.entry.id as ClientSiteId]();
  return drawn.page === "chat" ? (
    <ChatPreview {...props} state={drawn.state} site="business" />
  ) : (
    <KnowledgePreview {...props} state={drawn.state} site="business" />
  );
}

const DESIGN_PAGES: Record<string, () => ReactNode> = {
  tokens: () => <TokensPage />,
  primitives: () => <PrimitivesPage />,
  og: () => <OgPage />,
};
function DesignPage({ entry }: StateProps) {
  useDrawn(entry);
  return found(DESIGN_PAGES[entry.id], entry)();
}

const PAGES: Record<PageId, (props: StateProps) => ReactNode> = {
  landing: (props) => <AppPreview {...props} state={LANDING_STATES[props.entry.id as LandingId]} />,
  frame: (props) => <AppPreview {...props} state={FRAME_STATES[props.entry.id as FrameId]} />,
  errors: (props) => <AppPreview {...props} state={ERRORS_STATES[props.entry.id as ErrorsId]} />,
  chat: (props) => <ChatPreview {...props} state={found(chatState(props.entry.id), props.entry)} />,
  pipeline: (props) => (
    <PipelinePreview {...props} state={found(pipelineState(props.entry.id), props.entry)} />
  ),
  catalog: (props) => (
    <CatalogPreview {...props} state={found(catalogState(props.entry.id), props.entry)} />
  ),
  knowledge: (props) => (
    <KnowledgePreview {...props} state={found(knowledgeState(props.entry.id), props.entry)} />
  ),
  calendar: (props) => (
    <CalendarPreview {...props} state={found(calendarState(props.entry.id), props.entry)} />
  ),
  insights: (props) => (
    <InsightsPreview {...props} state={found(insightsState(props.entry.id), props.entry)} />
  ),
  "client-site": (props) => <ClientSite {...props} />,
  design: (props) => <DesignPage {...props} />,
};

export function renderPreview(root: HTMLElement): void {
  const at = resolveAddress(location.href);
  const render = (page: ReactNode) => createRoot(root).render(<StrictMode>{page}</StrictMode>);
  if (at.kind === "gallery") {
    document.title = `${at.page?.title ?? "Gallery"} · preview`;
    render(<GalleryIndex only={at.page} />);
  } else if (at.kind === "entry") {
    render(PAGES[at.entry.page]({ entry: at.entry, look: at.look }));
  } else {
    document.title = "No such preview page";
    render(<UnknownAddress problem={at.problem} />);
    throw new Error(`Preview: ${at.problem}`);
  }
}
