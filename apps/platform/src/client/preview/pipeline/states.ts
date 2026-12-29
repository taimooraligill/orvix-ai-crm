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
import { PIPELINE, type PipelineId } from "../gallery/pipeline";
import { withBuilders } from "../gallery/types";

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

const BUILDERS: Readonly<Record<PipelineId, PipelineState["build"]>> = {
  board: () => ({ search: {} }),
  "scroll-middle": () => ({ search: {}, after: { kind: "scroll", to: "middle" } }),
  "scroll-end": () => ({ search: {}, after: { kind: "scroll", to: "end" } }),
  dragging: () => ({
    search: {},
    staticDrag: { itemId: lead("anna-kowalski"), overColumnId: "qualified" },
  }),
  "move-menu": () => ({ search: {}, after: { kind: "open-menu", lead: lead("anna-kowalski") } }),
  moved: () => ({
    search: {},
    after: { kind: "move", lead: lead("thomas-reed"), to: "qualified" },
  }),
  "move-failed": () => ({
    search: {},
    api: { moveLead: "error" },
    after: { kind: "move", lead: lead("thomas-reed"), to: "qualified" },
  }),
  filtered: () => ({ search: { urgency: "high" } }),
  "no-results": () => ({ search: { q: "Waterfront penthouse" } }),
  empty: () => ({ search: {}, setup: (store) => store.leads.clear() }),
  loading: () => ({ search: {}, api: { listLeads: "pending" } }),
  error: () => ({ search: {}, api: { listLeads: "error" } }),
  table: () => ({ search: { view: "table" } }),
  "table-score": () => ({ search: { view: "table", sort: "score" } }),
  drawer: () => ({ search: { lead: lead("nadia-brooks") } }),
  "drawer-source": () => ({
    search: { lead: lead("nadia-brooks") },
    after: { kind: "open-source" },
  }),
  "drawer-no-conversation": () => ({ search: { lead: lead("marcus-hill") } }),
  "drawer-loading": () => ({ search: { lead: lead("nadia-brooks") }, api: { getLead: "pending" } }),
  "drawer-not-found": () => ({ search: { lead: "00000000-0000-4000-8000-000000000000" } }),
  // ── 1.9b: the live pipeline ──
  live: () => ({ search: {}, status: "live" }),
  reconnecting: () => ({ search: {}, status: "reconnecting" }),
  arrival: () => ({
    search: {},
    status: "live",
    live: (store) => {
      const lead = store.addDemoLead();
      return { tinted: [lead.id], toast: { kind: "new-client", lead: detailOf(store, lead.id) } };
    },
  }),
  "booked-elsewhere": () => ({
    search: {},
    status: "live",
    live: (store) => bookElsewhere(store, lead("thomas-reed")),
  }),
  "moved-elsewhere": () => ({
    search: {},
    status: "live",
    live: (store) => {
      const id = lead("anna-kowalski");
      const row = store.leads.get(id);
      if (row) store.leads.set(id, { ...row, stage: "qualified", updatedAt: store.iso() });
      return { tinted: [id], toast: null };
    },
  }),
  "client-search": () => ({ search: {}, status: "live", command: { query: "ma" } }),
  "client-search-pending": () => ({
    search: {},
    status: "live",
    command: { query: "ma" },
    api: { listLeads: "search-pending" },
  }),
};

export const PIPELINE_STATES: readonly PipelineState[] = withBuilders<
  (typeof PIPELINE)[number],
  PipelineState["build"]
>(PIPELINE, BUILDERS);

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
