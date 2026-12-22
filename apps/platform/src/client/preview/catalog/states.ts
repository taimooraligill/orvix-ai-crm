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

export const CATALOG_STATES: readonly CatalogState[] = [
  {
    id: "grid",
    title: "Grid",
    description:
      "Every listing, newest first, with demo badges, hidden listings and the page note.",
    build: () => ({ search: {} }),
  },
  {
    id: "filtered",
    title: "Filtered",
    description:
      "For sale, 3+ bedrooms and a price range: the chips, the count and the price fields.",
    build: () => ({
      search: { interval: "one_time", "f.bedrooms": "3..", price: "500000..1200000" },
    }),
  },
  {
    id: "no-results",
    title: "No results",
    description: "Nothing matches the filters: one plain line and Clear filters.",
    build: () => ({ search: { q: "lighthouse", interval: "month" } }),
  },
  {
    id: "empty",
    title: "Empty",
    description: "No listings at all: a first-listing prompt.",
    build: () => ({ search: {}, setup: (s) => s.catalog.clear() }),
  },
  {
    id: "loading",
    title: "Loading",
    description: "Placeholder cards of the final size, so nothing shifts when the data arrives.",
    build: () => ({ search: {}, api: { search: "pending" } }),
  },
  {
    id: "error",
    title: "Couldn't load",
    description: "The list failed to load: one plain line and Try again.",
    build: () => ({ search: {}, api: { search: "error" } }),
  },
  {
    id: "table",
    title: "Table",
    description: "The same listings as a table, with the vertical's card fields as columns.",
    build: () => ({ search: { view: "table" } }),
  },
  {
    id: "table-price",
    title: "Table, for sale by price",
    description: "Once For sale is chosen, the price header sorts low to high.",
    build: () => ({ search: { view: "table", interval: "one_time", sort: "price_asc" } }),
  },
  {
    id: "photo-fallback",
    title: "A withdrawn photo",
    description:
      "A cover the CDN no longer serves shows the brand-tinted fallback with its alt text.",
    build: () => ({ search: { q: "bungalow" }, setup: withdrawCover }),
  },
  {
    id: "new-listing",
    title: "A guest's own listing",
    description:
      "Added by the guest: no photo and no address in this demo, and no From demo badge.",
    build: () => ({ search: {}, setup: addNewListing }),
  },
  {
    id: "new-listing-table",
    title: "A guest's own listing, table",
    description:
      "The same listing as a table row with the small fallback thumbnail and No address.",
    build: () => ({ search: { view: "table" }, setup: addNewListing }),
  },
  {
    id: "editor",
    title: "Editor, a demo listing",
    description: "Saving creates the guest's own copy: the notice, and Save as my copy.",
    build: () => ({ search: { item: FARMHOUSE } }),
  },
  {
    id: "editor-own",
    title: "Editor, the guest's copy",
    description:
      "A listing the guest saved before: no notice, a plain Save, and the delete section.",
    build: () => ({ search: { item: FARMHOUSE }, setup: editFarmhouse }),
  },
  {
    id: "editor-new",
    title: "New listing",
    description: "The empty form: no photo and no address in this demo, said in one sentence.",
    build: () => ({ search: { item: "new" } }),
  },
  {
    id: "editor-new-own",
    title: "Editor, a listing without a photo",
    description: "A guest's listing with no photo or address, opened again.",
    build: () => ({ search: { item: NEW_LISTING }, setup: addNewListing }),
  },
  {
    id: "editor-invalid",
    title: "Editor, invalid",
    description:
      "Checks on Save: an error summary linking to each field, and each field's message.",
    build: () => ({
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
  },
  {
    id: "editor-saving",
    title: "Editor, saving",
    description: "Save waits for the server: a busy button that stays focusable.",
    build: () => ({
      search: { item: FARMHOUSE },
      api: { update: "pending" },
      editor: { draft: { summary: "Open house Saturday, 1–3 PM." } },
      after: { kind: "save" },
    }),
  },
  {
    id: "editor-save-failed",
    title: "Editor, save failed",
    description: "The save didn't go through: the changes stay, with one line saying so.",
    build: () => ({
      search: { item: FARMHOUSE },
      api: { update: "error" },
      editor: { draft: { summary: "Open house Saturday, 1–3 PM." } },
      after: { kind: "save" },
    }),
  },
  {
    id: "editor-unsaved",
    title: "Editor, unsaved changes",
    description:
      "Leaving with changes asks first, inside the sheet: Keep editing or Discard changes.",
    build: () => ({
      search: { item: FARMHOUSE },
      editor: { draft: { summary: "Open house Saturday, 1–3 PM." }, prompt: true },
    }),
  },
  {
    id: "editor-changed",
    title: "Editor, changed elsewhere",
    description: "Someone saved this listing while changes were open: Reload or keep typing.",
    build: () => ({
      search: { item: FARMHOUSE },
      editor: { draft: { summary: "Open house Saturday, 1–3 PM." }, changed: true },
    }),
  },
  {
    id: "editor-copy-new-id",
    title: "Editor, the copy gets a new ID",
    description:
      "The server may store the guest's copy under a new ID: the editor follows it after Save.",
    build: () => ({
      search: { item: FARMHOUSE },
      api: { update: "new-id" },
      editor: { draft: { summary: "Open house Saturday, 1–3 PM." } },
    }),
  },
  {
    id: "editor-not-found",
    title: "Editor, not found",
    description: "A link to a listing that isn't in the catalog.",
    build: () => ({ search: { item: "00000000-0000-4000-8000-000000000000" } }),
  },
  {
    id: "editor-loading",
    title: "Editor, loading",
    description: "The listing is on its way: placeholders of the final size.",
    build: () => ({ search: { item: FARMHOUSE }, api: { get: "pending" } }),
  },
  {
    id: "delete-confirm",
    title: "Delete, confirm",
    description:
      "A plain press (or Enter, or a screen reader) asks in place: Cancel or Delete property.",
    build: () => ({
      search: { item: FARMHOUSE },
      setup: editFarmhouse,
      editor: { confirmDelete: true },
      after: { kind: "scroll-to", selector: '[data-slot="hold-confirm"]' },
    }),
  },
  {
    id: "delete-holding",
    title: "Delete, holding",
    description: "A pointer hold fills the button; releasing once full deletes. Frozen half way.",
    build: () => ({
      search: { item: FARMHOUSE },
      setup: editFarmhouse,
      editor: { hold: 0.55 },
      after: { kind: "scroll-to", selector: '[data-slot="hold-to-confirm"]' },
    }),
  },
  {
    id: "deleted",
    title: "Deleted, with Undo",
    description: "The listing leaves at once and the toast offers Undo for 10 seconds.",
    build: () => ({ search: {}, after: { kind: "delete", id: FARMHOUSE } }),
  },
  {
    id: "delete-failed",
    title: "Delete failed",
    description: "The delete didn't go through: the listing is back, and the toast offers Retry.",
    build: () => ({
      search: {},
      api: { remove: "error" },
      after: { kind: "delete", id: FARMHOUSE, flush: true },
    }),
  },
  {
    id: "property-search",
    title: "Property search",
    description:
      "Ctrl+K with a few letters: matching properties after the clients, the price as the hint.",
    build: () => ({ search: {}, command: { query: "farm" } }),
  },
  {
    id: "property-search-pending",
    title: "Property search, waiting",
    description: "Until the server answers, the group shows Searching….",
    build: () => ({ search: {}, command: { query: "farm", pending: true } }),
  },
  {
    id: "filters-sheet",
    title: "Filters on a phone",
    description: "Below 768 px the filters open in a bottom sheet with Show N properties.",
    build: () => ({ search: { interval: "one_time" }, after: { kind: "open-filters" } }),
  },
];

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
