import { fixtureId } from "@orvix-ai-crm/config";
import { type DocumentDetail, ENDPOINTS, type EndpointId } from "@orvix-ai-crm/contracts";
import realEstate from "@orvix-ai-crm/vertical-real-estate";
import { ApiError } from "../../api/client";
import type { KnowledgeApi } from "../../knowledge/api";
import type { DocumentEditorPreview } from "../../knowledge/editor";
import type { UploadPreview } from "../../knowledge/screen";
import type { KnowledgeSearch } from "../../knowledge/search";
import { previewChunks } from "../../mocks/chunker";
import { MOCK_ROUTES, type RouteContext } from "../../mocks/routes";
import { MockStore } from "../../mocks/store";
import { PREVIEW_NOW } from "../chat/fixtures";

/**
 * The knowledge state registry (1.10b; ADR-0020 D10–D12, A1–A14; design-system §15): one entry per
 * list, upload and editor state, each at `/__preview/knowledge/<id>`. The data comes from the
 * real-estate seed through the mock store's own routes at the 1.8a fixed instant, so the list, the
 * chunks and the sizes render the same on every run (1.13 gallery, 1.14 baselines). Sample data,
 * labelled Demo; the guest's own documents here are synthetic.
 */

export { PREVIEW_NOW };

const seedDoc = (stem: string) => fixtureId(realEstate.key, "document", stem);
export const SHOWINGS = seedDoc("showings");
export const RENTING = seedDoc("renting-with-us");
export const VIRTUAL = seedDoc("virtual-showings");
export const PET_POLICY = "3b8f6c2a-1d4e-4f5a-9b6c-7d8e9f0a1b2c";
export const CHECKLIST = "5c9a7d3b-2e5f-4a6b-8c7d-9e0f1a2b3c4d";
export const AREA_GUIDE = "6d0b8e4c-3f6a-4b7c-9d8e-0f1a2b3c4d5e";
export const PARKING = "7e1c9f5d-4a7b-4c8d-8e9f-1a2b3c4d5e6f";
/** The ID the `new-id` mode gives a saved copy. */
export const COPY_ID = "8f2d0a6e-5b8c-4d9e-9f0a-2b3c4d5e6f70";

/** What a state page does right after it renders. */
export type StateAction = { kind: "delete"; id: string; flush?: boolean };

export interface KnowledgeStateView {
  search: KnowledgeSearch;
  setup?: (store: MockStore) => void;
  /**
   * API calls that hang or fail on purpose; `new-id` (update only) stores the saved copy under a
   * new ID, as the server may after a copy-on-write edit (PLAN C2.3); `more` (list only) answers
   * with a next page.
   */
  api?: Partial<Record<keyof KnowledgeApi, "pending" | "error" | "new-id" | "more">>;
  editor?: DocumentEditorPreview;
  upload?: UploadPreview;
  after?: StateAction;
}

export interface KnowledgeState {
  id: string;
  title: string;
  description: string;
  build: () => KnowledgeStateView;
}

// ── The guest's own documents (synthetic) ──

const PET_POLICY_TEXT = `# Pet policy

Most of our rentals welcome pets, and each listing says which ones it allows. Ask the assistant before you apply if you're unsure.

## Deposits

A refundable pet deposit of one month's rent applies to cats and dogs. Small caged pets need no deposit.

## Assistance animals

Assistance animals are not pets. No pet deposit, pet fee or pet rent applies to them, in any of our homes.
`;

const CHECKLIST_TEXT = `Open house checklist

Confirm the time with the seller two days ahead, and again on the morning.
Put signs out 30 minutes before the start. Bring the sign-in sheet and the printed floor plans.
Walk every room first: lights on, blinds open, doors unlocked where visitors may go.
After the last visitor, lock up, collect the signs and send the seller a short note.
`;

/** A long section, so the preview windows it into several chunks with one heading path (U4). */
function areaGuideText(): string {
  const places = [
    "the farmers market on the square opens on Saturday mornings, with stalls from local growers and bakers",
    "the library branch keeps long evening hours and has quiet rooms you can book for an hour",
    "the trail that follows the old rail line runs east to the park and west toward the shops",
    "two bus routes stop on the main avenue, and the train station is a short walk from the square",
    "the community pool opens in late May, and the tennis courts take bookings a week ahead",
    "the hardware store on the corner cuts keys and lends out ladders to neighbors",
  ];
  const paragraph = (n: number) =>
    Array.from({ length: 6 }, (_, i) => {
      const place = places[(n + i) % places.length];
      return `In this part of town, ${place}; most errands take ten minutes or less on foot.`;
    }).join(" ");
  const walking = Array.from({ length: 9 }, (_, n) => paragraph(n)).join("\n\n");
  return `# Area guide: around the square\n\nWhat the blocks around the square offer day to day.\n\n## Walking and transit\n\n${walking}\n\n## Parks\n\nThe park east of the square has a playground, a dog run and shaded benches.\n`;
}

/** Over 20 KB: another vertical's seed may be this large (A13). */
function largeText(title: string): string {
  const body = areaGuideText().split("\n").slice(2).join("\n");
  let text = `# ${title}\n\n`;
  while (new TextEncoder().encode(text).length <= 24_000) text += `${body}\n`;
  return text;
}

const HOUR = 3_600_000;
const iso = (ms: number) => new Date(ms).toISOString();

function addDocument(
  store: MockStore,
  doc: {
    id: string;
    title: string;
    content: string;
    status?: DocumentDetail["status"];
    ageHours?: number;
  },
): void {
  store.touch();
  const chunks = doc.status === "pending" ? [] : previewChunks(doc.title, doc.content);
  const at = iso(PREVIEW_NOW - (doc.ageHours ?? 2) * HOUR);
  store.documents.set(doc.id, {
    id: doc.id,
    origin: "own",
    title: doc.title,
    sourceType: "upload",
    catalogItemId: null,
    status: doc.status ?? "ready",
    chunkCount: chunks.length,
    bytes: new TextEncoder().encode(doc.content).length,
    createdAt: at,
    updatedAt: at,
    content: doc.content,
    chunks,
  });
}

const addPetPolicy = (store: MockStore, ageHours = 2) =>
  addDocument(store, { id: PET_POLICY, title: "Pet policy", content: PET_POLICY_TEXT, ageHours });
const addChecklist = (store: MockStore, status?: DocumentDetail["status"]) =>
  addDocument(store, {
    id: CHECKLIST,
    title: "Open house checklist",
    content: CHECKLIST_TEXT,
    status,
    ageHours: 5,
  });
const addAreaGuide = (store: MockStore, status?: DocumentDetail["status"]) =>
  addDocument(store, {
    id: AREA_GUIDE,
    title: "Area guide: around the square",
    content: areaGuideText(),
    status,
    ageHours: 26,
  });

/** The guest saved the renting guide as their own copy: "Edited demo document" (A11). */
function editRenting(store: MockStore): void {
  const doc = store.documents.get(RENTING);
  if (!doc) return;
  store.touch();
  const content = doc.content.replace(
    "## Lease terms",
    "## Lease terms\n\nAsk about a 6-month lease on furnished homes.\n",
  );
  const chunks = previewChunks(doc.title, content);
  store.documents.set(RENTING, {
    ...doc,
    origin: "own",
    content,
    chunks,
    chunkCount: chunks.length,
    bytes: new TextEncoder().encode(content).length,
    updatedAt: iso(PREVIEW_NOW - 40 * 60_000),
  });
}

/** Three of the guest's documents: the limit (A8). */
function atLimit(store: MockStore): void {
  addPetPolicy(store);
  addChecklist(store);
  addAreaGuide(store);
}

const edit: DocumentEditorPreview = { tab: "edit" };

export const KNOWLEDGE_STATES: readonly KnowledgeState[] = [
  // ── The page ──
  {
    id: "list",
    title: "List",
    description:
      "The 8 demo documents, newest first: source, status, chunks, size, last update and the From demo badge.",
    build: () => ({ search: {} }),
  },
  {
    id: "list-loading",
    title: "Loading",
    description: "Until the list arrives, a skeleton with the rows' own height (no shift).",
    build: () => ({ search: {}, api: { list: "pending" } }),
  },
  {
    id: "list-error",
    title: "Couldn't load",
    description: "The list didn't load: Try again.",
    build: () => ({ search: {}, api: { list: "error" } }),
  },
  {
    id: "list-mixed",
    title: "Yours and the demo's",
    description:
      "Two of the guest's documents (one Indexing…, one Couldn't index) and an Edited demo document.",
    build: () => ({
      search: {},
      setup: (store) => {
        addChecklist(store, "failed");
        addPetPolicy(store, 0.2);
        const pet = store.documents.get(PET_POLICY);
        if (pet)
          store.documents.set(PET_POLICY, { ...pet, status: "pending", chunks: [], chunkCount: 0 });
        editRenting(store);
      },
    }),
  },
  {
    id: "list-at-limit",
    title: "At the limit",
    description:
      "3 of 3 documents added: the sentence under the capsule; New document and Choose a file say why on a press.",
    build: () => ({ search: {}, setup: atLimit }),
  },
  {
    id: "list-more",
    title: "Load more",
    description: "A page with a next cursor ends with Load more (a guest's list fits one page).",
    build: () => ({ search: {}, api: { list: "more" } }),
  },
  {
    id: "list-empty",
    title: "No documents",
    description: "Every document deleted or hidden: what the page says, and New document.",
    build: () => ({ search: {}, setup: (store) => store.documents.clear() }),
  },
  {
    id: "delete-undo",
    title: "Deleted, with Undo",
    description: "The document leaves at once and the toast offers Undo for 10 seconds.",
    build: () => ({
      search: { doc: SHOWINGS },
      editor: edit,
      after: { kind: "delete", id: SHOWINGS },
    }),
  },
  {
    id: "delete-failed",
    title: "Delete failed",
    description: "The delete didn't go through: the document is back, and the toast offers Retry.",
    build: () => ({
      search: { doc: SHOWINGS },
      editor: edit,
      api: { remove: "error" },
      after: { kind: "delete", id: SHOWINGS, flush: true },
    }),
  },
  // ── The upload capsule ──
  {
    id: "upload-idle",
    title: "Upload, idle",
    description:
      "Choose a file, with or drop it here for mouse and trackpad; the counter and the hint.",
    build: () => ({ search: {}, setup: (store) => addPetPolicy(store, 30) }),
  },
  {
    id: "upload-drag-over",
    title: "A file over the capsule",
    description: "While a file is held over the capsule, it shows where to drop it.",
    build: () => ({ search: {}, upload: { dragOver: true } }),
  },
  {
    id: "upload-busy",
    title: "Adding a file",
    description: "The file chip and the real step, with no percentage (U6).",
    build: () => ({ search: {}, upload: { phase: "busy", fileName: "pet-policy.md" } }),
  },
  {
    id: "upload-done",
    title: "Uploaded",
    description:
      "The capsule narrows inside its slot into a green Uploaded badge for 1.8 seconds; the new row is at the top.",
    build: () => ({
      search: {},
      setup: (store) => addPetPolicy(store, 0),
      upload: { phase: "done", fileName: "pet-policy.md" },
    }),
  },
  {
    id: "upload-error-size",
    title: "Upload error: too big",
    description: "GOV.UK's pattern: The selected file must be 20 KB or less.",
    build: () => ({ search: {}, upload: { problem: { kind: "size" } } }),
  },
  {
    id: "upload-error-type",
    title: "Upload error: wrong type",
    description: "Only .md and .txt files (any case); the MIME type is ignored.",
    build: () => ({ search: {}, upload: { problem: { kind: "type" } } }),
  },
  {
    id: "upload-error-empty",
    title: "Upload error: empty",
    description: "An empty file, or one with only spaces or a byte-order mark.",
    build: () => ({ search: {}, upload: { problem: { kind: "empty" } } }),
  },
  {
    id: "upload-error-encoding",
    title: "Upload error: not UTF-8",
    description: "The file isn't valid UTF-8 (strict decoding).",
    build: () => ({ search: {}, upload: { problem: { kind: "encoding" } } }),
  },
  {
    id: "upload-error-control",
    title: "Upload error: hidden characters",
    description: "Hidden characters in the file, with Remove them and add the file (A4).",
    build: () => ({
      search: {},
      upload: { problem: { kind: "hidden", count: 3, text: "", fileName: "notes.md" } },
    }),
  },
  {
    id: "upload-error-several",
    title: "Upload error: several files",
    description: "Several files dropped at once: one at a time.",
    build: () => ({ search: {}, upload: { problem: { kind: "several" } } }),
  },
  {
    id: "upload-rate-limited",
    title: "Upload: too quickly",
    description: "The server's rate limit says when to try again.",
    build: () => ({ search: {}, upload: { problem: "rate-limited" } }),
  },
  // ── The document editor ──
  {
    id: "doc-loading",
    title: "Editor, loading",
    description: "The sheet before the document arrives.",
    build: () => ({ search: { doc: SHOWINGS }, api: { get: "pending" } }),
  },
  {
    id: "doc-missing",
    title: "Editor, not found",
    description: "A link to a document that isn't there any more.",
    build: () => ({ search: { doc: "9a3e1b7f-6c9d-4e0f-8a1b-3c4d5e6f7a8b" } }),
  },
  {
    id: "doc-chunks",
    title: "Chunks",
    description:
      "A demo document's chunks: the count and token estimate, each chunk's heading path and the exact text.",
    build: () => ({ search: { doc: SHOWINGS } }),
  },
  {
    id: "doc-chunks-windowed",
    title: "Chunks, a long section",
    description:
      "A section over 4,000 characters, windowed into chunks with the same heading path.",
    build: () => ({ search: { doc: AREA_GUIDE }, setup: (store) => addAreaGuide(store) }),
  },
  {
    id: "doc-edit-demo",
    title: "Edit a demo document",
    description:
      "The title, the Markdown body, the hint and the counter; Save as my copy, with the notice first.",
    build: () => ({ search: { doc: SHOWINGS }, editor: edit }),
  },
  {
    id: "doc-edit-own",
    title: "Edit your document",
    description: "One of the guest's own documents: Save, and the delete section at the end.",
    build: () => ({
      search: { doc: PET_POLICY },
      setup: (store) => addPetPolicy(store),
      editor: edit,
    }),
  },
  {
    id: "doc-edit-no-title-line",
    title: "Edit a text file",
    description: "A .txt upload has no # title line: the body shows the whole text (A1).",
    build: () => ({
      search: { doc: CHECKLIST },
      setup: (store) => addChecklist(store),
      editor: edit,
    }),
  },
  {
    id: "doc-edit-dirty-chunks",
    title: "Chunks with unsaved changes",
    description: "These are the saved chunks: Save to see your changes here.",
    build: () => ({
      search: { doc: PET_POLICY },
      setup: (store) => addPetPolicy(store),
      editor: {
        tab: "chunks",
        draft: {
          view: PET_POLICY_TEXT.split("\n")
            .slice(2)
            .join("\n")
            .replace("one month's rent", "half a month's rent"),
        },
      },
    }),
  },
  {
    id: "doc-new",
    title: "New document",
    description: "An empty document opens on Edit.",
    build: () => ({ search: { doc: "new" } }),
  },
  {
    id: "doc-new-at-limit",
    title: "New document at the limit",
    description: "At 3 of 3 the sheet shows the sentence and Close instead of the form (A8).",
    build: () => ({ search: { doc: "new" }, setup: atLimit }),
  },
  {
    id: "doc-errors",
    title: "Errors",
    description:
      "Save with nothing filled in: the summary links to each field (GOV.UK's patterns).",
    build: () => ({ search: { doc: "new" }, editor: { tab: "edit", check: true } }),
  },
  {
    id: "doc-hidden-characters",
    title: "Hidden characters",
    description:
      "Hidden characters in the text: where the first is, and Remove hidden characters (A4).",
    build: () => ({
      search: { doc: PET_POLICY },
      setup: (store) => addPetPolicy(store),
      editor: {
        tab: "edit",
        check: true,
        draft: {
          view: PET_POLICY_TEXT.split("\n")
            .slice(2)
            .join("\n")
            .replace("Most of our", "Most\u000c of our")
            .replace("A refundable", "A‮ refundable"),
        },
      },
    }),
  },
  {
    id: "doc-hidden-removed",
    title: "Hidden characters removed",
    description: "After Remove hidden characters: how many went, and focus back in the field.",
    build: () => ({
      search: { doc: PET_POLICY },
      setup: (store) => addPetPolicy(store),
      editor: {
        tab: "edit",
        status: "Removed 2 hidden characters",
        draft: {
          view: PET_POLICY_TEXT.split("\n")
            .slice(2)
            .join("\n")
            .replace("Small caged", "Small, caged"),
        },
      },
    }),
  },
  {
    id: "doc-over-limit",
    title: "Over 20 KB",
    description:
      "Typing past the limit is allowed; the counter says by how much and Save explains (A6).",
    build: () => ({
      search: { doc: PET_POLICY },
      setup: (store) => addPetPolicy(store),
      editor: {
        tab: "edit",
        check: true,
        draft: {
          view: `${PET_POLICY_TEXT.split("\n").slice(2).join("\n")}\n${"Pets are welcome in most homes. ".repeat(660)}`,
        },
      },
    }),
  },
  {
    id: "doc-large-demo",
    title: "A demo document over 20 KB",
    description:
      "Another vertical's seed may be larger than a guest may save: said when it opens (A13).",
    build: () => ({
      search: { doc: VIRTUAL },
      setup: (store) => {
        const doc = store.documents.get(VIRTUAL);
        if (!doc) return;
        const content = largeText(doc.title);
        const chunks = previewChunks(doc.title, content);
        store.documents.set(VIRTUAL, {
          ...doc,
          content,
          chunks,
          chunkCount: chunks.length,
          bytes: new TextEncoder().encode(content).length,
        });
      },
    }),
  },
  {
    id: "doc-indexing",
    title: "Indexing",
    description: "Saved and indexing: no count and no old chunks until they're ready (A12).",
    build: () => ({
      search: { doc: PET_POLICY },
      setup: (store) =>
        addDocument(store, {
          id: PET_POLICY,
          title: "Pet policy",
          content: PET_POLICY_TEXT,
          status: "pending",
          ageHours: 0,
        }),
    }),
  },
  {
    id: "doc-failed",
    title: "Couldn't index",
    description: "No re-index action exists: edit and save it to try again, or delete it.",
    build: () => ({ search: { doc: CHECKLIST }, setup: (store) => addChecklist(store, "failed") }),
  },
  {
    id: "doc-unsaved",
    title: "Unsaved changes",
    description:
      "Any way out with changes asks first, inside the sheet: Keep editing or Discard changes.",
    build: () => ({
      search: { doc: SHOWINGS },
      editor: { tab: "edit", prompt: true, draft: { title: "How our showings work" } },
    }),
  },
  {
    id: "doc-changed",
    title: "Changed elsewhere",
    description: "Someone else saved this document while it had changes here: Reload.",
    build: () => ({
      search: { doc: SHOWINGS },
      editor: { tab: "edit", changed: true, draft: { title: "How our showings work" } },
    }),
  },
  {
    id: "doc-save-failed",
    title: "Save failed",
    description: "The save didn't go through: the text stays, with an error line.",
    build: () => ({
      search: { doc: PET_POLICY },
      setup: (store) => addPetPolicy(store),
      editor: {
        tab: "edit",
        failure: "Your changes weren't saved. Try again in a moment.",
        draft: { title: "Pet policy (updated)" },
      },
    }),
  },
  {
    id: "doc-copy-new-id",
    title: "A saved copy with a new ID",
    description:
      "The server may give a demo document's saved copy a new ID (C2.3): Save, and the editor follows it.",
    build: () => ({
      search: { doc: SHOWINGS },
      api: { update: "new-id" },
      editor: { tab: "edit", draft: { title: "How our showings work" } },
    }),
  },
  {
    id: "doc-delete-confirm",
    title: "Delete, confirm",
    description: "A plain press on Delete document swaps in Cancel and Delete document.",
    build: () => ({
      search: { doc: PET_POLICY },
      setup: (store) => addPetPolicy(store),
      editor: { tab: "edit", confirmDelete: true },
    }),
  },
];

export const knowledgeState = (id: string): KnowledgeState | undefined =>
  KNOWLEDGE_STATES.find((s) => s.id === id);

// ── The store-backed API (the mock routes themselves, no network) ──

async function call(
  store: MockStore,
  id: EndpointId,
  context: { params?: Record<string, string>; body?: unknown; query?: Record<string, unknown> },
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
  if (response.status === 204) return undefined;
  const json = (await response.json()) as { code?: string; title?: string };
  if (!response.ok) {
    throw new ApiError(response.status, json.code ?? "INTERNAL", json.title ?? "Failed");
  }
  return json;
}

const never = <T>() => new Promise<T>(() => undefined);
const internal = () => Promise.reject(new ApiError(500, "INTERNAL", "Something went wrong"));

export function previewStore(view: KnowledgeStateView): MockStore {
  const store = new MockStore({ now: () => PREVIEW_NOW });
  view.setup?.(store);
  return store;
}

export function previewKnowledgeApi(store: MockStore, view: KnowledgeStateView): KnowledgeApi {
  const mode = (name: keyof KnowledgeApi) => view.api?.[name];
  const gate = <T>(name: keyof KnowledgeApi, run: () => Promise<unknown>): Promise<T> =>
    mode(name) === "pending"
      ? never()
      : mode(name) === "error"
        ? internal()
        : (run() as Promise<T>);
  return {
    list: (cursor) =>
      gate("list", async () => {
        const page = (await call(store, "documents.list", {
          query: cursor ? { cursor } : {},
        })) as { items: unknown[]; nextCursor: string | null };
        return mode("list") === "more" && cursor === null ? { ...page, nextCursor: "o50" } : page;
      }),
    get: (id) => gate("get", () => call(store, "documents.get", { params: { id } })),
    create: (body) => gate("create", () => call(store, "documents.create", { body })),
    update: (id, patch) =>
      mode("update") === "new-id"
        ? (
            call(store, "documents.update", {
              params: { id },
              body: patch,
            }) as Promise<DocumentDetail>
          ).then((saved) => {
            const copy = { ...saved, id: COPY_ID };
            store.documents.delete(id);
            store.documents.set(COPY_ID, copy);
            return copy;
          })
        : gate("update", () => call(store, "documents.update", { params: { id }, body: patch })),
    remove: (id) => gate("remove", () => call(store, "documents.delete", { params: { id } })),
  };
}
