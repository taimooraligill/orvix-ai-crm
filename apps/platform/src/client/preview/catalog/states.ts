import { fixtureId } from "@orvix-ai-crm/config";
import { type CatalogItem, ENDPOINTS, type EndpointId } from "@orvix-ai-crm/contracts";
import realEstate from "@orvix-ai-crm/vertical-real-estate";
import { ApiError } from "../../api/client";
import type { CatalogApi } from "../../catalog/api";
import type { EditorPreview } from "../../catalog/editor";
import type { CatalogSearch } from "../../catalog/search";
import { UNSPLASH_ORIGIN, WITHDRAWN_PHOTO } from "../../mocks/image-cache";
import { MOCK_ROUTES, type RouteContext } from "../../mocks/routes";
import { MockStore } from "../../mocks/store";
import { PREVIEW_NOW } from "../chat/fixtures";
import { CATALOG, type CatalogId } from "../gallery/catalog";
import { withBuilders } from "../gallery/types";

/**
 * The catalog state registry (1.10a; ADR-0020, design-system §15): one entry per grid, table,
 * editor, delete and search state, each at `/__preview/catalog/<id>`. The data comes from the
 * real-estate seed through the mock store's own routes at the 1.8a fixed instant, so filters,
 * sorts and prices render the same on every run (1.13 gallery, 1.14 baselines). Sample data,
 * labelled Demo.
 */

export { PREVIEW_NOW };

const item = (key: string) => fixtureId(realEstate.key, "catalog", key);
export const FARMHOUSE = item("decatur-modern-farmhouse");
export const BUNGALOW = item("virginia-highland-bungalow");
export const NEW_LISTING = "4f6d2c1e-8a3b-4c5d-9e7f-0a1b2c3d4e5f";
/** The ID the `new-id` mode gives a saved copy. */
export const COPY_ID = "7a1c3e5f-2b4d-4f6a-8c0e-1d3f5a7b9c2e";

/** What a state page does right after it renders. */
export type StateAction =
  | { kind: "save" }
  /** A save that fails, then someone else's change to the same listing. */
  | { kind: "fail-then-change"; change: (store: MockStore) => void }
  | { kind: "delete"; id: string; flush?: boolean }
  | { kind: "open-filters" }
  | { kind: "scroll-to"; selector: string };

export interface CatalogStateView {
  search: CatalogSearch;
  setup?: (store: MockStore) => void;
  /**
   * API calls that hang or fail on purpose; `new-id` (update only) stores the saved copy under a
   * new ID, as the server may after a copy-on-write edit (PLAN C2.3).
   */
  api?: Partial<Record<keyof CatalogApi, "pending" | "error" | "new-id">>;
  editor?: EditorPreview;
  /** The command menu open with this query typed (property search). */
  command?: { query: string; pending?: boolean };
  after?: StateAction;
}

export interface CatalogState {
  id: string;
  title: string;
  description: string;
  build: () => CatalogStateView;
}

/** A guest's own listing, added without a photo or an address (owner note 8). */
function addNewListing(store: MockStore): void {
  store.touch();
  const now = new Date(PREVIEW_NOW).toISOString();
  store.catalog.set(NEW_LISTING, {
    id: NEW_LISTING,
    origin: "own",
    title: "Garden-level flat near Inman Park",
    subtitle: null,
    category: "apartment",
    priceCents: 1_895_00,
    priceInterval: "month",
    summary: "A one-bedroom garden flat with its own entrance and a small patio.",
    description:
      "A one-bedroom garden flat with its own entrance, a small patio and in-unit laundry.",
    highlights: ["Private entrance", "In-unit laundry"],
    location: null,
    media: { images: [], video: null },
    attributes: {
      bedrooms: 1,
      bathrooms: 1,
      areaSqft: 640,
      yearBuilt: 1962,
      parking: "street",
      neighborhood: "Inman Park",
    },
    active: true,
    currency: "USD",
    createdAt: now,
    updatedAt: now,
  });
}

/** The bungalow's cover answers 404, as a withdrawn photo would (the 1.8a fallback). */
function withdrawCover(store: MockStore): void {
  const row = store.catalog.get(BUNGALOW);
  const cover = row?.media.images[0];
  if (!row || !cover) return;
  const url = `${UNSPLASH_ORIGIN}/${WITHDRAWN_PHOTO}?w=1920`;
  store.catalog.set(BUNGALOW, {
    ...row,
    media: {
      ...row.media,
      images: [
        {
          ...cover,
          url,
          variants: cover.variants.map((v) => ({ ...v, url: `${url}&v=${v.width}${v.type}` })),
        },
        ...row.media.images.slice(1),
      ],
    },
  });
}

/** The farmhouse saved once by the guest: now their own copy. */
function editFarmhouse(store: MockStore): void {
  const row = store.catalog.get(FARMHOUSE);
  if (!row) return;
  store.touch();
  store.catalog.set(FARMHOUSE, { ...row, origin: "own", summary: `${row.summary} Open Saturday.` });
}

const BUILDERS: Readonly<Record<CatalogId, CatalogState["build"]>> = {
  grid: () => ({ search: {} }),
  filtered: () => ({
    search: { interval: "one_time", "f.bedrooms": "3..", price: "500000..1200000" },
  }),
  "no-results": () => ({ search: { q: "lighthouse", interval: "month" } }),
  empty: () => ({ search: {}, setup: (s) => s.catalog.clear() }),
  loading: () => ({ search: {}, api: { search: "pending" } }),
  error: () => ({ search: {}, api: { search: "error" } }),
  table: () => ({ search: { view: "table" } }),
  "table-price": () => ({ search: { view: "table", interval: "one_time", sort: "price_asc" } }),
  "photo-fallback": () => ({ search: { q: "bungalow" }, setup: withdrawCover }),
  "new-listing": () => ({ search: {}, setup: addNewListing }),
  "new-listing-table": () => ({ search: { view: "table" }, setup: addNewListing }),
  editor: () => ({ search: { item: FARMHOUSE } }),
  "editor-own": () => ({ search: { item: FARMHOUSE }, setup: editFarmhouse }),
  "editor-new": () => ({ search: { item: "new" } }),
  "editor-new-own": () => ({ search: { item: NEW_LISTING }, setup: addNewListing }),
  "editor-invalid": () => ({
    search: { item: FARMHOUSE },
    editor: {
      check: true,
      draft: {
        title: "",
        price: "1.2 million",
        attributes: {
          bedrooms: "12",
          bathrooms: "4.5",
          areaSqft: "3450",
          yearBuilt: "2026",
          parking: "garage",
          neighborhood: "Decatur",
          features: ["yard", "basement", "fireplace", "central-air"],
        },
      },
    },
  }),
  "editor-saving": () => ({
    search: { item: FARMHOUSE },
    api: { update: "pending" },
    editor: { draft: { summary: "Open house Saturday, 1–3 PM." } },
    after: { kind: "save" },
  }),
  "editor-save-failed": () => ({
    search: { item: FARMHOUSE },
    api: { update: "error" },
    editor: { draft: { summary: "Open house Saturday, 1–3 PM." } },
    after: { kind: "save" },
  }),
  "editor-unsaved": () => ({
    search: { item: FARMHOUSE },
    editor: { draft: { summary: "Open house Saturday, 1–3 PM." }, prompt: true },
  }),
  "editor-changed": () => ({
    search: { item: FARMHOUSE },
    editor: { draft: { summary: "Open house Saturday, 1–3 PM." }, changed: true },
  }),
  "editor-failed-changed": () => ({
    search: { item: FARMHOUSE },
    api: { update: "error" },
    editor: { draft: { summary: "Open house Saturday, 1–3 PM." } },
    after: {
      kind: "fail-then-change",
      change: (store) => {
        const row = store.catalog.get(FARMHOUSE);
        if (!row) return;
        store.touch();
        store.catalog.set(FARMHOUSE, { ...row, origin: "own", updatedAt: store.iso() });
      },
    },
  }),
  "editor-copy-new-id": () => ({
    search: { item: FARMHOUSE },
    api: { update: "new-id" },
    editor: { draft: { summary: "Open house Saturday, 1–3 PM." } },
  }),
  "editor-not-found": () => ({ search: { item: "00000000-0000-4000-8000-000000000000" } }),
  "editor-loading": () => ({ search: { item: FARMHOUSE }, api: { get: "pending" } }),
  "delete-confirm": () => ({
    search: { item: FARMHOUSE },
    setup: editFarmhouse,
    editor: { confirmDelete: true },
    after: { kind: "scroll-to", selector: '[data-slot="hold-confirm"]' },
  }),
  "delete-holding": () => ({
    search: { item: FARMHOUSE },
    setup: editFarmhouse,
    editor: { hold: 0.55 },
    after: { kind: "scroll-to", selector: '[data-slot="hold-to-confirm"]' },
  }),
  deleted: () => ({ search: {}, after: { kind: "delete", id: FARMHOUSE } }),
  "delete-failed": () => ({
    search: {},
    api: { remove: "error" },
    after: { kind: "delete", id: FARMHOUSE, flush: true },
  }),
  "property-search": () => ({ search: {}, command: { query: "farm" } }),
  "property-search-pending": () => ({ search: {}, command: { query: "farm", pending: true } }),
  "filters-sheet": () => ({ search: { interval: "one_time" }, after: { kind: "open-filters" } }),
};

export const CATALOG_STATES: readonly CatalogState[] = withBuilders<
  (typeof CATALOG)[number],
  CatalogState["build"]
>(CATALOG, BUILDERS);

export const catalogState = (id: string): CatalogState | undefined =>
  CATALOG_STATES.find((s) => s.id === id);

// ── The store-backed API (the mock routes themselves, no network) ──

async function call(
  store: MockStore,
  id: EndpointId,
  context: { params?: Record<string, string>; body?: unknown },
): Promise<unknown> {
  const route = MOCK_ROUTES[id] as (c: RouteContext<EndpointId>) => Response | Promise<Response>;
  const response = await route({
    store,
    request: new Request(`http://preview.invalid${ENDPOINTS[id].path}`),
    params: context.params ?? {},
    query: {},
    body: context.body,
    spec: ENDPOINTS[id],
    delayMs: 0,
  } as unknown as RouteContext<EndpointId>);
  if (response.status === 204) return undefined;
  const json = (await response.json()) as { code?: string; title?: string };
  if (!response.ok) {
    throw new ApiError(response.status, json.code ?? "INTERNAL", json.title ?? "Failed");
  }
  return json;
}

const never = <T>() => new Promise<T>(() => undefined);
const internal = () => Promise.reject(new ApiError(500, "INTERNAL", "Something went wrong"));

export function previewStore(view: CatalogStateView): MockStore {
  const store = new MockStore({ now: () => PREVIEW_NOW });
  view.setup?.(store);
  return store;
}

export function previewCatalogApi(store: MockStore, view: CatalogStateView): CatalogApi {
  const mode = (name: keyof CatalogApi) => view.api?.[name];
  const gate = <T>(name: keyof CatalogApi, run: () => Promise<unknown>): Promise<T> =>
    mode(name) === "pending"
      ? never()
      : mode(name) === "error"
        ? internal()
        : (run() as Promise<T>);
  return {
    search: (body) => gate("search", () => call(store, "catalog.search", { body })),
    get: (id) => gate("get", () => call(store, "catalog.get", { params: { id } })),
    create: (body) => gate("create", () => call(store, "catalog.create", { body })),
    update: (id, patch) =>
      mode("update") === "new-id"
        ? (
            call(store, "catalog.update", { params: { id }, body: patch }) as Promise<CatalogItem>
          ).then((saved) => {
            const copy = { ...saved, id: COPY_ID };
            store.catalog.delete(id);
            store.catalog.set(COPY_ID, copy);
            return copy;
          })
        : gate("update", () => call(store, "catalog.update", { params: { id }, body: patch })),
    remove: (id) => gate("remove", () => call(store, "catalog.delete", { params: { id } })),
  };
}
