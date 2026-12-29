import { chatState } from "../chat/states";
import type { ClientSiteId } from "../gallery/client-site";
import { knowledgeState } from "../knowledge/states";

/** A client's site shows the demo's own states with one field changed (`previewBrand`). */
type Drawn =
  | { page: "chat"; state: NonNullable<ReturnType<typeof chatState>> }
  | { page: "knowledge"; state: NonNullable<ReturnType<typeof knowledgeState>> };

const chat = (id: string): Drawn => {
  const state = chatState(id);
  if (!state) throw new Error(`Preview: no chat state called ${id}.`);
  return { page: "chat", state };
};
const knowledge = (id: string): Drawn => {
  const state = knowledgeState(id);
  if (!state) throw new Error(`Preview: no knowledge state called ${id}.`);
  return { page: "knowledge", state };
};

export const CLIENT_SITE_STATES: Readonly<Record<ClientSiteId, () => Drawn>> = {
  chat: () => chat("idle"),
  "booking-form": () => chat("approval"),
  uploads: () => knowledge("list"),
};
