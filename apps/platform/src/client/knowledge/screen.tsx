import type { DocumentDetail } from "@orvix-ai-crm/contracts";
import { LIMITS } from "@orvix-ai-crm/contracts/values";
import { Button, DemoNotice, UploadCapsule, type UploadPhase, useToast } from "@orvix-ai-crm/ui";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import CircleAlert from "lucide-react/icons/circle-alert";
import Plus from "lucide-react/icons/plus";
import { lazy, type ReactNode, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "../api/client";
import { localWrites } from "../realtime/local-writes";
import type { OrvixBrand } from "../shell/brand-types";
import { useDelayedDeletes } from "../shell/delayed-delete";
import { useMediaQuery } from "../shell/hooks";
import { demoNotice } from "../shell/site";
import { toastTitle } from "../shell/text-rules";
import { useKnowledgeEnv } from "./api";
import type { DocumentEditorPreview } from "./editor";
import { DocumentList, DocumentListEmpty, DocumentListError, DocumentListSkeleton } from "./list";
import {
  type DocumentPages,
  documentKeys,
  documentListQuery,
  documentQuery,
  heldUploads,
  refetchDocuments,
  rowsOf,
  settleForCreate,
  uploadsOf,
  writeDocument,
} from "./queries";
import type { KnowledgeSearch } from "./search";
import { chunksText } from "./text";
import {
  LIMIT_SENTENCE,
  readUpload,
  type UploadProblem,
  type UploadRead,
  uploadMessage,
  withoutHidden,
} from "./upload";

/**
 * The knowledge page body (design-system §11 "Knowledge"; ADR-0020 D10–D12, A7–A11),
 * router-agnostic so the state pages render it too: "New document" (into the header's actions),
 * the upload capsule with its counter and its message line (a hint, an error or the limit
 * sentence, always the same height, so nothing moves when one appears), the page note, the list
 * and the document editor (loaded on intent, kept mounted while it animates out). Deletes are
 * delayed with Undo (D7). While the page is open a file dropped outside the capsule is cancelled
 * instead of opening (A7).
 */

const DocumentEditor = lazy(() => import("./editor"));
export const prefetchDocumentEditor = (): void => void import("./editor");

/** "Uploaded" stays this long before the capsule returns to idle (A10; the Copy capsule's time). */
export const UPLOADED_MS = 1_800;

export const UPLOAD_HINT = "Markdown or text, 20 KB or less.";

export interface UploadPreview {
  phase?: UploadPhase;
  fileName?: string;
  problem?: UploadProblem | "limit" | "rate-limited";
  dragOver?: boolean;
}

export interface KnowledgeScreenProps {
  brand: OrvixBrand;
  search: KnowledgeSearch;
  /** Opens `?doc=<id>` (or `new`). */
  onOpenDoc: (id: string) => void;
  onCloseDoc: () => void;
  /** After a save that changed the ID (a copy-on-write edit) or created a document: replace `doc`. */
  onFollowDoc: (id: string) => void;
  header: (actions: ReactNode) => ReactNode;
  /** State pages: the editor or the capsule in a fixed state. */
  editorPreview?: DocumentEditorPreview;
  uploadPreview?: UploadPreview;
}

/** Focus a row's open button, or the fallback, once the list has re-rendered. */
function focusLater(selector: string, fallback?: string) {
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      const target =
        document.querySelector<HTMLElement>(selector) ??
        (fallback ? document.querySelector<HTMLElement>(fallback) : null);
      target?.focus();
    }),
  );
}

const isFileDrag = (event: DragEvent) =>
  Array.from(event.dataTransfer?.types ?? []).includes("Files");
const outsideCapsule = (event: DragEvent) =>
  !(event.target instanceof Element && event.target.closest('[data-slot="upload-capsule"]'));

/** `RATE_LIMITED` says when to try again (D12). */
function rateLimitText(error: unknown): string {
  const problem = error instanceof ApiError ? error.problem : undefined;
  const seconds = problem?.code === "RATE_LIMITED" ? problem.retryAfterSec : 30;
  return `You've added files too quickly. Try again in ${seconds} ${seconds === 1 ? "second" : "seconds"}.`;
}

type Message =
  | { kind: "hint" }
  | { kind: "limit" }
  | { kind: "error"; text: string; action?: { label: string; run: () => void } };

export function KnowledgeScreen({
  brand,
  search,
  onOpenDoc,
  onCloseDoc,
  onFollowDoc,
  header,
  editorPreview,
  uploadPreview,
}: KnowledgeScreenProps) {
  const phone = !useMediaQuery("(min-width: 768px)");
  const env = useKnowledgeEnv();
  const client = useQueryClient();
  const toast = useToast();
  const deletes = useDelayedDeletes();
  const list = useInfiniteQuery(documentListQuery(env, deletes));
  const rows = list.data ? rowsOf(list.data) : undefined;
  const more = list.hasNextPage === true;
  const added = rows ? uploadsOf(rows).length : undefined;
  const atLimit = added !== undefined && added >= LIMITS.documentsPerSandbox;
  const now = env.now();

  // ── The upload capsule ──
  const [phase, setPhase] = useState<UploadPhase>(uploadPreview?.phase ?? "idle");
  const [busyName, setBusyName] = useState(uploadPreview?.fileName ?? "");
  const [problem, setProblem] = useState<Message | null>(null);
  const [said, setSaid] = useState("");
  const capsule = useRef<HTMLButtonElement>(null);
  const timers = useRef<number[]>([]);
  useEffect(
    () => () => {
      for (const timer of timers.current) window.clearTimeout(timer);
    },
    [],
  );

  /** One polite status message; the same words again are announced again. */
  const announce = useCallback((text: string) => {
    setSaid("");
    requestAnimationFrame(() => setSaid(text));
  }, []);

  const showError = (text: string, action?: { label: string; run: () => void }) => {
    setProblem({ kind: "error", text, ...(action ? { action } : {}) });
    announce(text);
  };
  const showProblem = (found: UploadProblem) =>
    showError(
      uploadMessage(found),
      found.kind === "hidden"
        ? {
            label: "Remove them and add the file",
            run: () => {
              const next = withoutHidden(found, brand.locale);
              if (next.ok) void add(next);
              else showProblem(next.problem);
            },
          }
        : undefined,
    );
  const limitReached = () => {
    setProblem({ kind: "limit" });
    announce(LIMIT_SENTENCE);
  };

  const visibleUploads = () =>
    uploadsOf(deletes.without(rowsOf(client.getQueryData<DocumentPages>(documentKeys.list()))))
      .length;

  async function add(read: Extract<UploadRead, { ok: true }>) {
    setProblem(null);
    setBusyName(read.fileName);
    setPhase("busy");
    announce(`Adding ${read.fileName}…`);
    try {
      // A9: a create that needs the slot a pending upload delete frees settles it first.
      if ((await settleForCreate(heldUploads(client), deletes)) === "at-limit") {
        setPhase("idle");
        limitReached();
        return;
      }
      const created = await env.api.create({ title: read.title, content: read.content });
      localWrites.add("tab", [created.id]);
      writeDocument(client, created);
      await refetchDocuments(client);
      setPhase("done");
      announce(
        `Added ${created.title}. ${visibleUploads()} of ${LIMITS.documentsPerSandbox} documents added.`,
      );
      timers.current.push(window.setTimeout(() => setPhase("idle"), UPLOADED_MS));
    } catch (error) {
      setPhase("idle");
      const code = error instanceof ApiError ? error.code : undefined;
      if (code === "UPLOAD_LIMIT_REACHED") limitReached();
      else if (code === "PAYLOAD_TOO_LARGE") showProblem({ kind: "size" });
      else if (code === "RATE_LIMITED") showError(rateLimitText(error));
      else showProblem({ kind: "unreadable" });
    }
  }

  const onFiles = async (files: File[]) => {
    if (phase !== "idle") return;
    if (atLimit) {
      limitReached();
      return;
    }
    setProblem(null);
    const read = await readUpload(files, brand.locale);
    if (read.ok) await add(read);
    else showProblem(read.problem);
  };

  // A7: a near miss never opens the file and leaves the app (this page only).
  useEffect(() => {
    const onOver = (event: DragEvent) => {
      if (!isFileDrag(event) || !outsideCapsule(event)) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "none";
    };
    const onDrop = (event: DragEvent) => {
      if (isFileDrag(event) && outsideCapsule(event)) event.preventDefault();
    };
    window.addEventListener("dragover", onOver);
    window.addEventListener("drop", onDrop);
    return () => {
      window.removeEventListener("dragover", onOver);
      window.removeEventListener("drop", onDrop);
    };
  }, []);

  // The state pages force a capsule message.
  const forced: Message | null = !uploadPreview?.problem
    ? null
    : uploadPreview.problem === "limit"
      ? { kind: "limit" }
      : uploadPreview.problem === "rate-limited"
        ? { kind: "error", text: rateLimitText(undefined) }
        : {
            kind: "error",
            text: uploadMessage(uploadPreview.problem),
            ...(uploadPreview.problem.kind === "hidden"
              ? { action: { label: "Remove them and add the file", run: () => undefined } }
              : {}),
          };
  const message: Message = forced ?? problem ?? (atLimit ? { kind: "limit" } : { kind: "hint" });

  // ── The editor and deletes ──
  const onIntent = useCallback(
    (id: string) => {
      prefetchDocumentEditor();
      void client.prefetchQuery(documentQuery(env, id));
    },
    [client, env],
  );
  const [editorId, setEditorId] = useState(search.doc);
  useEffect(() => {
    if (search.doc) setEditorId(search.doc);
  }, [search.doc]);

  const afterClose = useRef<string | null>(null);
  const focusAfterClose = useCallback(() => {
    const selector = afterClose.current;
    afterClose.current = null;
    return selector ? document.querySelector<HTMLElement>(selector) : null;
  }, []);
  const onDelete = useCallback(
    (doc: DocumentDetail) => {
      const order = rows?.map((row) => row.id) ?? [];
      const at = order.indexOf(doc.id);
      const next = order[at + 1] ?? order[at - 1];
      deletes.start(
        {
          id: doc.id,
          deleted: `Deleted ${toastTitle(doc.title)}`,
          failed: `Couldn't delete ${toastTitle(doc.title)}`,
          send: ({ keepalive }) => env.api.remove(doc.id, { keepalive }),
          settle: () => refetchDocuments(client),
          onUndo: () => focusLater(`[data-open-for="${CSS.escape(doc.id)}"]`),
        },
        toast,
      );
      const target = next ? `[data-open-for="${CSS.escape(next)}"]` : "[data-new-document]";
      afterClose.current = target;
      onCloseDoc();
      focusLater(target, "main h1");
    },
    [rows, deletes, env, client, toast, onCloseDoc],
  );

  const onNew = () => {
    if (atLimit) limitReached();
    else onOpenDoc("new");
  };
  const anyInherited = rows?.some((row) => row.origin === "inherited") ?? false;

  let body: ReactNode;
  if (list.isError && list.data === undefined) {
    body = <DocumentListError error={list.error} onRetry={() => void list.refetch()} />;
  } else if (rows === undefined) {
    body = <DocumentListSkeleton />;
  } else if (rows.length === 0) {
    body = <DocumentListEmpty onNew={onNew} canAdd={!atLimit} />;
  } else {
    body = (
      <DocumentList
        brand={brand}
        rows={rows}
        now={now}
        onOpen={onOpenDoc}
        onIntent={onIntent}
        hasMore={more}
        loadingMore={list.isFetchingNextPage}
        onMore={() => void list.fetchNextPage()}
      />
    );
  }

  const notice = demoNotice(brand, "upload");
  return (
    <div data-knowledge="" className="grid gap-5">
      {header(
        <Button
          size="sm"
          variant="smoked"
          onClick={onNew}
          aria-disabled={atLimit ? true : undefined}
          aria-describedby={atLimit ? "upload-message" : undefined}
          data-new-document=""
          className={atLimit ? "cursor-not-allowed opacity-60" : undefined}
        >
          <Plus aria-hidden="true" />
          New document
        </Button>,
      )}
      <section aria-label="Add a file" data-slot="upload-area" className="grid gap-2">
        {notice ? <DemoNotice id="upload-notice">{notice}</DemoNotice> : null}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <UploadCapsule
            ref={capsule}
            label="Choose a file"
            dropHint="or drop it here"
            busyLabel={`Adding ${busyName}…`}
            doneLabel="Uploaded"
            phase={phase}
            unavailable={atLimit}
            onFiles={(files) => void onFiles(files)}
            onUnavailable={limitReached}
            aria-describedby={notice ? "upload-notice upload-message" : "upload-message"}
            previewDragOver={uploadPreview?.dragOver}
          />
          {/* The same words and width before and after the list arrives (tabular digits), so the
              count never moves anything, in either direction of text. */}
          <p
            data-slot="upload-count"
            aria-hidden={added === undefined ? true : undefined}
            className={`m-0 text-muted-foreground text-small tabular-nums ${added === undefined ? "invisible" : ""}`}
          >
            {`${added ?? 0} of ${LIMITS.documentsPerSandbox} documents added`}
          </p>
        </div>
        <div
          id="upload-message"
          data-slot="upload-message"
          data-kind={message.kind}
          className="min-h-[2lh] text-small md:min-h-[1lh]"
        >
          {/* One element per message (keyed): a new message replaces the line instead of
              rewriting it, which a right-to-left layout would count as a shift. */}
          {rows === undefined && !forced ? null : message.kind === "hint" ? (
            <p key="hint" className="m-0 text-muted-foreground">
              {UPLOAD_HINT}
            </p>
          ) : message.kind === "limit" ? (
            <p key="limit" className="m-0 text-foreground">
              {LIMIT_SENTENCE}
            </p>
          ) : (
            <p key={`error:${message.text}`} className="m-0 font-[520] text-danger-text">
              <CircleAlert aria-hidden="true" className="me-1.5 inline size-3.5 align-[-0.125em]" />
              <span className="sr-only">Error: </span>
              {message.text}
              {message.action ? (
                <>
                  {" "}
                  <button
                    type="button"
                    data-slot="upload-remove-hidden"
                    onClick={message.action.run}
                    className="hit-area rounded-[4px] font-[600] text-link underline underline-offset-2"
                  >
                    {message.action.label}
                  </button>
                </>
              ) : null}
            </p>
          )}
        </div>
        <p role="status" data-slot="upload-status" className="sr-only">
          {said}
        </p>
      </section>
      {anyInherited ? (
        <p data-slot="knowledge-note" className="-mt-2 m-0 text-muted-foreground text-small">
          From demo marks shared sample documents. Editing one saves your own copy; deleting one
          hides it for you only.
        </p>
      ) : null}
      {body}
      {editorId ? (
        <Suspense fallback={null}>
          <DocumentEditor
            key={editorId}
            brand={brand}
            id={editorId}
            open={search.doc !== undefined}
            phone={phone}
            atLimit={atLimit}
            onClose={onCloseDoc}
            beforeCreate={() => settleForCreate(heldUploads(client), deletes)}
            onSaved={(doc, created, wasInherited) => {
              const indexing = doc.status === "pending";
              const count = chunksText(doc.chunkCount, brand.locale);
              toast.add({
                title: created
                  ? `Added ${toastTitle(doc.title)}${indexing ? "" : ` · ${count}`}`
                  : wasInherited
                    ? `Saved your copy${indexing ? "" : ` · ${count}`}`
                    : `Saved${indexing ? "" : ` · ${count}`}`,
                ...(indexing
                  ? { description: "Indexing… the chunks appear when they're ready." }
                  : wasInherited
                    ? { description: "Other visitors still see the demo original." }
                    : {}),
                type: "success",
              });
              if (doc.id !== editorId) {
                setEditorId(doc.id);
                onFollowDoc(doc.id);
              }
            }}
            onDelete={onDelete}
            focusAfterClose={focusAfterClose}
            preview={editorPreview}
          />
        </Suspense>
      ) : null}
    </div>
  );
}
