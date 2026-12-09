import { fixtureId } from "@orvix-ai-crm/config";
import { ENDPOINTS, type EndpointId, type LeadDetail } from "@orvix-ai-crm/contracts";
import { addDays, localDateOf } from "@orvix-ai-crm/core";
import realEstate from "@orvix-ai-crm/vertical-real-estate";
import { ApiError } from "../../api/client";
import { freeSlots } from "../../mocks/availability";
import { createBooking } from "../../mocks/booking";
import { MOCK_ROUTES, type RouteContext } from "../../mocks/routes";
import { MockStore } from "../../mocks/store";
import type { PipelineApi } from "../../pipeline/api";
import type { LeadStage, PipelineSearch } from "../../pipeline/search";
import type { RemoteToast } from "../../realtime/processor";
import type { RealtimeStatus } from "../../realtime/socket";
import { PREVIEW_NOW } from "../chat/fixtures";

/**
 * The pipeline state registry (1.9a; ADR-0019 §12, design-system §15): one entry per board, table
 * and drawer state, each at `/__preview/pipeline/<id>`. The data comes from the real-estate seed
 * through the mock store's own routes at the 1.8a fixed instant, so filters, sorts and times
 * render the same on every run (1.13 gallery, 1.14 baselines). Sample data, labelled Demo.
 *
 * 1.9b adds the live states: the connection capsule, a client arriving, a booking made elsewhere,
 * a stage changed elsewhere (each frozen at the start of its fading tint, with the toast it
 * earns), and client search in the command menu.
 */

export { PREVIEW_NOW };

const lead = (key: string) => fixtureId(realEstate.key, "lead", key);

/** What a state page does right after it renders (an open menu, a move, a scroll position). */
export type StateAction =
  | { kind: "scroll"; to: "middle" | "end" }
  | { kind: "open-menu"; lead: string }
  | { kind: "move"; lead: string; to: LeadStage }
  | { kind: "open-source" };

/** A live change made before the page reads the store (1.9b). */
export interface LiveChange {
  /** Leads shown tinted (frozen at the start of the live fade). */
  tinted: string[];
  /** The toast the change earns, if any. */
  toast: RemoteToast | null;
}

export interface PipelineStateView {
  search: PipelineSearch;
  /** Changes to the store before the page reads it. */
  setup?: (store: MockStore) => void;
  /** 1.9b: the connection capsule in the header ("Live" unless said otherwise). */
  status?: RealtimeStatus;
  /** 1.9b: a change made elsewhere, applied to the store before the page reads it. */
  live?: (store: MockStore) => LiveChange;
  /** 1.9b: the command menu open with this query typed (client search). */
  command?: { query: string };
  /**
   * API calls that hang or fail on purpose; `search-pending` hangs only list reads with a query
   * (the command menu's client search, 1.9b).
   */
  api?: Partial<Record<keyof PipelineApi, "pending" | "error" | "not-found" | "search-pending">>;
  staticDrag?: { itemId: string; overColumnId: LeadStage };
  after?: StateAction;
}

export interface PipelineState {
  id: string;
  title: string;
  description: string;
  build: () => PipelineStateView;
}

export const PIPELINE_STATES: readonly PipelineState[] = [
  {
    id: "board",
    title: "Board",
    description:
      "Every stage as a column, most recent first, with counts. At 1440 px the last column is hidden, so the end edge fades.",
    build: () => ({ search: {} }),
  },
  {
    id: "scroll-middle",
    title: "Board, scrolled to the middle",
    description: "Columns hide on both sides, so both edges fade.",
    build: () => ({ search: {}, after: { kind: "scroll", to: "middle" } }),
  },
  {
    id: "scroll-end",
    title: "Board, scrolled to the end",
    description: "The first columns are hidden, so only the start edge fades.",
    build: () => ({ search: {}, after: { kind: "scroll", to: "end" } }),
  },
  {
    id: "dragging",
    title: "Dragging a card",
    description:
      "A card lifted over another column: its place keeps a dashed outline, the target column tints and says where the card will go.",
    build: () => ({
      search: {},
      staticDrag: { itemId: lead("anna-kowalski"), overColumnId: "qualified" },
    }),
  },
  {
    id: "move-menu",
    title: "Move menu",
    description:
      "The keyboard, screen-reader and single-tap way to move a card: the stages as a radio group, the current one checked.",
    build: () => ({ search: {}, after: { kind: "open-menu", lead: lead("anna-kowalski") } }),
  },
  {
    id: "moved",
    title: "Moved, with Undo",
    description:
      "A card just moved: it sits at the top of its new column, tinted for a moment, and the toast offers Undo for 10 seconds.",
    build: () => ({
      search: {},
      after: { kind: "move", lead: lead("thomas-reed"), to: "qualified" },
    }),
  },
  {
    id: "move-failed",
    title: "Move failed",
    description:
      "The server refused the move: the card returns to its column and the toast offers Retry.",
    build: () => ({
      search: {},
      api: { moveLead: "error" },
      after: { kind: "move", lead: lead("thomas-reed"), to: "qualified" },
    }),
  },
  {
    id: "filtered",
    title: "Filtered",
    description: "High urgency only: counts follow the filter, and Clear filters appears.",
    build: () => ({ search: { urgency: "high" } }),
  },
  {
    id: "no-results",
    title: "No results",
    description: "A search that matches no one, with a way back.",
    build: () => ({ search: { q: "Waterfront penthouse" } }),
  },
  {
    id: "empty",
    title: "Empty",
    description: "A workspace with no clients yet, and what will fill it.",
    build: () => ({ search: {}, setup: (store) => store.leads.clear() }),
  },
  {
    id: "loading",
    title: "Loading",
    description: "Skeleton cards of the final size, so nothing moves when the data arrives.",
    build: () => ({ search: {}, api: { listLeads: "pending" } }),
  },
  {
    id: "error",
    title: "Couldn't load",
    description: "The list failed to load: a plain message and Try again.",
    build: () => ({ search: {}, api: { listLeads: "error" } }),
  },
  {
    id: "table",
    title: "Table",
    description:
      "The same clients as a table, most recently updated first; sortable headers and a Move menu on each row.",
    build: () => ({ search: { view: "table" } }),
  },
  {
    id: "table-score",
    title: "Table by score",
    description: "Sorted by score, highest first; the Score header carries the sort.",
    build: () => ({ search: { view: "table", sort: "score" } }),
  },
  {
    id: "drawer",
    title: "Client drawer",
    description:
      "A client with a booked showing: summary, contact, qualification, showings and the recorded conversation with its sources.",
    build: () => ({ search: { lead: lead("nadia-brooks") } }),
  },
  {
    id: "drawer-source",
    title: "Client drawer, source open",
    description: "A citation chip in the conversation opens its source.",
    build: () => ({ search: { lead: lead("nadia-brooks") }, after: { kind: "open-source" } }),
  },
  {
    id: "drawer-no-conversation",
    title: "Client drawer, no conversation",
    description: "A client without a conversation on file: the drawer says so.",
    build: () => ({ search: { lead: lead("marcus-hill") } }),
  },
  {
    id: "drawer-loading",
    title: "Client drawer, loading",
    description: "The drawer opens at once with placeholders while the client loads.",
    build: () => ({ search: { lead: lead("nadia-brooks") }, api: { getLead: "pending" } }),
  },
  {
    id: "drawer-not-found",
    title: "Client drawer, not found",
    description: "A link to a client that no longer exists.",
    build: () => ({ search: { lead: "00000000-0000-4000-8000-000000000000" } }),
  },
  // ── 1.9b: the live pipeline ──
  {
    id: "live",
    title: "Live",
    description:
      "The board follows changes made elsewhere: the Live capsule with its pulsing dot sits next to the Demo chip.",
    build: () => ({ search: {}, status: "live" }),
  },
  {
    id: "reconnecting",
    title: "Reconnecting",
    description:
      "The connection dropped: the capsule says Reconnecting… until it's back, then everything refreshes.",
    build: () => ({ search: {}, status: "reconnecting" }),
  },
  {
    id: "arrival",
    title: "A new client arrives",
    description:
      "Someone wrote in through the website: their card rises into the first column with a tint that fades, and a toast offers View.",
    build: () => ({
      search: {},
      status: "live",
      live: (store) => {
        const lead = store.addDemoLead();
        return { tinted: [lead.id], toast: { kind: "new-client", lead: detailOf(store, lead.id) } };
      },
    }),
  },
  {
    id: "booked-elsewhere",
    title: "A showing booked elsewhere",
    description:
      "A client booked a showing through the website: their card moves to Showing booked with a fading tint, and the toast names the time.",
    build: () => ({
      search: {},
      status: "live",
      live: (store) => bookElsewhere(store, lead("thomas-reed")),
    }),
  },
  {
    id: "moved-elsewhere",
    title: "A stage changed elsewhere",
    description:
      "A teammate moved a client: the card glides to its new column and its tint fades. Stage changes made elsewhere don't toast.",
    build: () => ({
      search: {},
      status: "live",
      live: (store) => {
        const id = lead("anna-kowalski");
        const row = store.leads.get(id);
        if (row) store.leads.set(id, { ...row, stage: "qualified", updatedAt: store.iso() });
        return { tinted: [id], toast: null };
      },
    }),
  },
  {
    id: "client-search",
    title: "Client search",
    description:
      "Ctrl+K finds clients by name, email or intent: the top five matches under Clients, each opening the client's drawer.",
    build: () => ({ search: {}, status: "live", command: { query: "ma" } }),
  },
  {
    id: "client-search-pending",
    title: "Client search, searching",
    description: "While the search runs, a Searching… row holds the Clients group's place.",
    build: () => ({
      search: {},
      status: "live",
      command: { query: "ma" },
      api: { listLeads: "search-pending" },
    }),
  },
];

function detailOf(store: MockStore, id: string): LeadDetail {
  const detail = store.leadDetail(id);
  if (detail === undefined) throw new Error(`No lead ${id} in the preview store`);
  return detail;
}

/** The website books the client's first free in-person showing (the real mock booking path). */
function bookElsewhere(store: MockStore, id: string): LiveChange {
  const row = store.leads.get(id);
  const service = store.config.services[0];
  const zone = store.config.booking.timezone;
  const from = localDateOf(store.now(), zone);
  const slot =
    service && freeSlots(store, { serviceKey: service.key, from, to: addDays(from, 6) }, 1)?.[0];
  if (!row?.email || !slot) return { tinted: [], toast: null };
  const result = createBooking(store, {
    slotToken: slot.slotToken,
    contact: { name: row.name ?? row.email, email: row.email, phone: row.phone },
    catalogItemId: null,
    channel: "widget",
  });
  if (!result.ok) return { tinted: [], toast: null };
  return {
    tinted: [id],
    toast: { kind: "booking", lead: detailOf(store, id), booking: result.booking },
  };
}

export const pipelineState = (id: string): PipelineState | undefined =>
  PIPELINE_STATES.find((s) => s.id === id);

// ── The store-backed API (the mock routes themselves, no network) ──

async function call(
  store: MockStore,
  id: EndpointId,
  context: { params?: Record<string, string>; query?: object; body?: unknown },
): Promise<unknown> {
  const route = MOCK_ROUTES[id] as (c: RouteContext<EndpointId>) => Response | Promise<Response>;
  const response = await route({
    store,
    request: new Request(`http://preview.invalid${ENDPOINTS[id].path}`),
    params: context.params ?? {},
    query: context.query ?? {},
    body: context.body,
    spec: ENDPOINTS[id],
    delayMs: 0,
  } as unknown as RouteContext<EndpointId>);
  const json = (await response.json()) as { code?: string; title?: string };
  if (!response.ok) {
    throw new ApiError(response.status, json.code ?? "INTERNAL", json.title ?? "Failed");
  }
  return json;
}

const never = <T>() => new Promise<T>(() => undefined);
const internal = () => Promise.reject(new ApiError(500, "INTERNAL", "Something went wrong"));

export function previewStore(view: PipelineStateView): MockStore {
  return previewSetup(view).store;
}

/** The state's store, with its live change (1.9b) applied. */
export function previewSetup(view: PipelineStateView): {
  store: MockStore;
  change: LiveChange | null;
} {
  const store = new MockStore({ now: () => PREVIEW_NOW });
  view.setup?.(store);
  return { store, change: view.live?.(store) ?? null };
}

export function previewApi(store: MockStore, view: PipelineStateView): PipelineApi {
  const mode = (name: keyof PipelineApi) => view.api?.[name];
  return {
    listLeads: (query) =>
      mode("listLeads") === "pending" ||
      (mode("listLeads") === "search-pending" && query.q !== undefined)
        ? never()
        : mode("listLeads") === "error"
          ? internal()
          : (call(store, "leads.list", { query }) as ReturnType<PipelineApi["listLeads"]>),
    getLead: (id) =>
      mode("getLead") === "pending"
        ? never()
        : mode("getLead") === "error"
          ? internal()
          : (call(store, "leads.get", { params: { id } }) as ReturnType<PipelineApi["getLead"]>),
    getTranscript: (id) =>
      call(store, "conversations.get", { params: { id } }) as ReturnType<
        PipelineApi["getTranscript"]
      >,
    moveLead: (id, stage) =>
      mode("moveLead") === "error"
        ? internal()
        : (call(store, "leads.update", { params: { id }, body: { stage } }) as ReturnType<
            PipelineApi["moveLead"]
          >),
  };
}
