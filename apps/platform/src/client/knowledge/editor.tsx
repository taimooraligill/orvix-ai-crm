import type { DocumentDetail } from "@orvix-ai-crm/contracts";
import { LIMITS, utf8ByteLength } from "@orvix-ai-crm/contracts/values";
import {
  Button,
  DemoNotice,
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
  HoldToConfirm,
  Input,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
  Skeleton,
  StatusBadge,
  Tabs,
  TabsList,
  TabsPanel,
  TabsTab,
  Textarea,
} from "@orvix-ai-crm/ui";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import CircleAlert from "lucide-react/icons/circle-alert";
import Trash2 from "lucide-react/icons/trash-2";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { ApiError } from "../api/client";
import { useKeyboardBox } from "../chat/viewport";
import { localWrites } from "../realtime/local-writes";
import type { OrvixBrand } from "../shell/brand-types";
import { demoNotice } from "../shell/site";
import { withoutHiddenCharacters } from "../shell/text-rules";
import { type UnsavedPrompt, useEditorGuard } from "../shell/unsaved";
import { useKnowledgeEnv } from "./api";
import { documentQuery, refetchDocuments, writeDocument } from "./queries";
import {
  changedSince,
  chunksText,
  counterAnnouncement,
  counterText,
  type DocumentParts,
  hiddenText,
  joinDocument,
  sentBytes,
  splitDocument,
} from "./text";
import { LIMIT_SENTENCE } from "./upload";
import {
  checkCreate,
  checkPatch,
  contentIssue,
  type DocumentField,
  type DocumentIssue,
  titleIssue,
} from "./validate";

/**
 * The document editor (design-system §11 "Knowledge"; ADR-0020 D9, D11, A1–A4, A6, A8, A11–A13): a
 * wide modal sheet at `?doc=<id>` or `?doc=new`, loaded on intent, with Spotlight tabs **Chunks |
 * Edit**. Chunks shows what the assistant reads (or that it isn't ready yet); Edit holds the title,
 * the Markdown body and the byte counter. A `# <title>` first line is shown in the title field and
 * kept byte for byte (A1), line endings come back as they were (A2), and with no change nothing is
 * sent. Hand-written checks on Save, with "Remove hidden characters" beside a hidden-character
 * error (A4). Saving an inherited document makes the guest's own copy, and the sheet follows the
 * ID the response carries. Every exit asks while changes are unsaved; the delete is
 * hold-to-confirm followed by a delayed send with Undo (the page runs it).
 */

export interface DocumentEditorPreview {
  /** The tab to open on. */
  tab?: "chunks" | "edit";
  /** Open with these changes made (state pages). */
  draft?: { title?: string; view?: string };
  /** Run the checks on open (the error states). */
  check?: boolean;
  /** Show the in-place delete confirm. */
  confirmDelete?: boolean;
  /** Show the unsaved-changes prompt. */
  prompt?: boolean;
  /** Show "changed since you opened it". */
  changed?: boolean;
  /** Show the save failure line. */
  failure?: string;
  /** Show this footer status (for example "Removed 3 hidden characters"). */
  status?: string;
}

export interface DocumentEditorProps {
  brand: OrvixBrand;
  /** A UUID, or `new`. */
  id: string;
  open: boolean;
  phone: boolean;
  /** The guest has added 3 documents: a new one can't be saved (A8). */
  atLimit: boolean;
  onClose: () => void;
  /** A9: before a create, settle a pending upload delete when the slot is needed. */
  beforeCreate: () => Promise<"go" | "at-limit">;
  /** After a save: the stored document (its ID may differ from `id`), whether it was created, and
   * whether it was a demo document before. */
  onSaved: (doc: DocumentDetail, created: boolean, wasInherited: boolean) => void;
  /** Hold-to-confirm completed: the page hides the row and starts the delayed send. */
  onDelete: (doc: DocumentDetail) => void;
  focusAfterClose?: () => HTMLElement | null;
  preview?: DocumentEditorPreview;
}

interface Base {
  title: string;
  content: string;
  updatedAt: string | null;
  parts: DocumentParts;
}

interface Draft {
  title: string;
  view: string;
  /** The title line and its spacing, as they'll be joined (A4 may clean them). */
  parts: DocumentParts;
}

const EMPTY_PARTS = splitDocument("", "");
const baseOf = (doc: Pick<DocumentDetail, "title" | "content" | "updatedAt">): Base => ({
  title: doc.title,
  content: doc.content,
  updatedAt: doc.updatedAt,
  parts: splitDocument(doc.content, doc.title),
});
const draftOf = (base: Base): Draft => ({
  title: base.title,
  view: base.parts.view,
  parts: base.parts,
});

/** What Save would send for a draft. */
const requestOf = (draft: Draft) => {
  const title = draft.title.trim();
  return { title, content: joinDocument(draft.parts, title, draft.view) };
};

// ── The sheet ─────────────────────────────────────────────────────────────────────────────

export default function DocumentEditor(props: DocumentEditorProps) {
  const { brand, id, open, phone, onClose, preview } = props;
  const env = useKnowledgeEnv();
  const isNew = id === "new";
  const detail = useQuery({ ...documentQuery(env, id), enabled: open && !isNew });
  const doc = detail.data;
  const title = useRef<HTMLHeadingElement>(null);
  const [popup, setPopup] = useState<HTMLElement | null>(null);
  const keyboard = useKeyboardBox(popup, phone && open);
  const [tab, setTab] = useState<"chunks" | "edit">(preview?.tab ?? (isNew ? "edit" : "chunks"));

  // The form: the version it was opened on, and the draft.
  const [base, setBase] = useState<Base | null>(() =>
    isNew ? { title: "", content: "", updatedAt: null, parts: EMPTY_PARTS } : null,
  );
  const [draft, setDraft] = useState<Draft | null>(() =>
    isNew
      ? { title: preview?.draft?.title ?? "", view: preview?.draft?.view ?? "", parts: EMPTY_PARTS }
      : null,
  );
  const dirty =
    draft !== null &&
    base !== null &&
    (() => {
      const request = requestOf(draft);
      return isNew
        ? request.title !== "" || draft.view !== ""
        : request.title !== base.title || request.content !== base.content;
    })();
  useEffect(() => {
    if (!doc || isNew) return;
    const moved =
      base === null || changedSince({ ...base, updatedAt: base.updatedAt ?? doc.updatedAt }, doc);
    // A refetch never overwrites unsaved changes (D9); a clean form follows the latest version.
    if (base === null || (moved && !dirty)) {
      const fresh = baseOf(doc);
      setBase(fresh);
      const opened = draftOf(fresh);
      setDraft(
        base === null && preview?.draft
          ? {
              ...opened,
              title: preview.draft.title ?? opened.title,
              view: preview.draft.view ?? opened.view,
            }
          : opened,
      );
    }
  }, [doc, isNew, base, dirty, preview?.draft]);

  // "Changed since you opened it": someone else's save, never this tab's own (LocalWrites) and
  // never the indexing flip (it changes neither the title nor the text; A12).
  const changedElsewhere =
    preview?.changed === true ||
    (dirty &&
      doc !== undefined &&
      base !== null &&
      changedSince({ ...base, updatedAt: base.updatedAt ?? doc.updatedAt }, doc) &&
      localWrites.kindOf(doc.id) === undefined);

  const [issues, setIssues] = useState<DocumentIssue[]>([]);
  const [failure, setFailure] = useState<string | null>(preview?.failure ?? null);
  const [status, setStatus] = useState(preview?.status ?? "");
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const summary = useRef<HTMLDivElement>(null);
  const client = useQueryClient();
  const guard = useEditorGuard({ dirty: dirty && !deleting, param: "doc" });
  const prompt: UnsavedPrompt | null =
    guard.prompt ?? (preview?.prompt ? { keep: () => undefined, discard: () => undefined } : null);

  // "Indexing finished: 5 chunks", politely, when this document becomes ready (A12).
  const lastStatus = useRef(doc?.status);
  useEffect(() => {
    if (doc?.status === "ready" && lastStatus.current === "pending") {
      setStatus(`Indexing finished: ${chunksText(doc.chunkCount, brand.locale)}`);
    }
    lastStatus.current = doc?.status;
  }, [doc?.status, doc?.chunkCount, brand.locale]);

  // Focus the title when the sheet opens and when the loading title is replaced (1.9b drawer rule).
  const shown = doc || isNew ? "loaded" : detail.isError ? "missing" : "loading";
  // biome-ignore lint/correctness/useExhaustiveDependencies: `shown` re-applies focus when the title element is replaced.
  useEffect(() => {
    if (!open) return;
    let frames = 0;
    let frame = 0;
    const attempt = () => {
      const heading = title.current;
      const sheet = heading?.closest<HTMLElement>('[data-slot="document-editor"]');
      if (!heading || !sheet) {
        if (frames++ < 60) frame = requestAnimationFrame(attempt);
        return;
      }
      const active = document.activeElement;
      const onControl =
        active !== null && active !== sheet && active !== heading && sheet.contains(active);
      if (!onControl) heading.focus({ preventScroll: true });
    };
    frame = requestAnimationFrame(attempt);
    return () => cancelAnimationFrame(frame);
  }, [open, shown]);

  // State pages: run the checks once the draft is ready.
  const ready = draft !== null;
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, when the draft first exists.
  useEffect(() => {
    if (preview?.check && draft) setIssues(checkFor(draft));
  }, [preview?.check, ready]);

  function checkFor(current: Draft): DocumentIssue[] {
    const request = requestOf(current);
    if (isNew) return checkCreate(request, current.view);
    const patch = patchOf(current);
    const found = checkPatch(patch, current.view);
    return found === "empty" ? [] : found;
  }

  function patchOf(current: Draft): { title?: string; content?: string } {
    if (!base) return {};
    const request = requestOf(current);
    return {
      ...(request.title !== base.title ? { title: request.title } : {}),
      ...(request.content !== base.content ? { content: request.content } : {}),
    };
  }

  const set = (patch: Partial<Draft>) => {
    setDraft((d) => (d ? { ...d, ...patch } : d));
    setStatus("");
  };

  /** A4: remove what the rules ban from one field, say how many, and put focus in the field. */
  const removeHidden = (field: DocumentField) => {
    if (!draft) return;
    // Focus first: the button leaves with the error, and the dialog's focus trap would otherwise
    // take focus back to the sheet itself (the 1.9b finding).
    document.getElementById(`field-${field}`)?.focus();
    const before = requestOf(draft);
    const next: Draft =
      field === "title"
        ? { ...draft, title: withoutHiddenCharacters(draft.title) }
        : {
            ...draft,
            view: withoutHiddenCharacters(draft.view, { multiline: true }),
            parts: {
              ...draft.parts,
              titleLine: withoutHiddenCharacters(draft.parts.titleLine, { multiline: true }),
              gap: withoutHiddenCharacters(draft.parts.gap, { multiline: true }),
            },
          };
    const after = requestOf(next);
    const removed =
      field === "title"
        ? Array.from(before.title).length - Array.from(after.title).length
        : Array.from(before.content).length - Array.from(after.content).length;
    setDraft(next);
    setIssues((list) => {
      const rest = list.filter((issue) => issue.field !== field);
      const again =
        field === "title" ? titleIssue(after.title) : contentIssue(after.content, next.view);
      return again ? [...rest, again] : rest;
    });
    setStatus(`Removed ${hiddenText(removed)}`);
  };

  const save = async () => {
    if (!draft || !base) return;
    setFailure(null);
    if (!isNew && !dirty) {
      setIssues([]);
      setStatus("No changes to save");
      return;
    }
    const found = checkFor(draft);
    if (found.length > 0) {
      setIssues(found);
      setTab("edit");
      requestAnimationFrame(() => summary.current?.focus());
      return;
    }
    setIssues([]);
    setSaving(true);
    const wasInherited = doc?.origin === "inherited";
    try {
      let saved: DocumentDetail;
      if (isNew) {
        if ((await props.beforeCreate()) === "at-limit") {
          setSaving(false);
          setFailure(LIMIT_SENTENCE);
          return;
        }
        saved = await env.api.create(requestOf(draft));
      } else {
        localWrites.add("tab", [id]);
        saved = await env.api.update(id, patchOf(draft));
      }
      localWrites.add("tab", [saved.id]);
      writeDocument(client, saved);
      const fresh = baseOf(saved);
      setBase(fresh);
      setDraft(draftOf(fresh));
      setSaving(false);
      lastStatus.current = saved.status;
      void refetchDocuments(client);
      // The page may follow a new ID now, before this clean form re-renders: stop guarding.
      guard.release();
      props.onSaved(saved, isNew, wasInherited);
    } catch (error) {
      setSaving(false);
      const code = error instanceof ApiError ? error.code : undefined;
      if (code === "VALIDATION_FAILED" || code === "PAYLOAD_TOO_LARGE") {
        const request = requestOf(draft);
        const problem = error instanceof ApiError ? error.problem : undefined;
        const paths =
          problem?.code === "VALIDATION_FAILED" ? problem.issues.map((i) => i.path.join(".")) : [];
        const mapped: DocumentIssue[] = [];
        if (code === "PAYLOAD_TOO_LARGE" || paths.some((p) => p.startsWith("body.content"))) {
          mapped.push(
            contentIssue(request.content, draft.view) ?? {
              field: "content",
              message: "The document must be 20 KB or less",
            },
          );
        }
        if (paths.some((p) => p.startsWith("body.title"))) {
          mapped.push(
            titleIssue(request.title) ?? {
              field: "title",
              message: "Check the title and try again",
            },
          );
        }
        if (mapped.length > 0) {
          setIssues(mapped);
          setTab("edit");
          requestAnimationFrame(() => summary.current?.focus());
          return;
        }
      }
      setFailure(
        code === "UPLOAD_LIMIT_REACHED"
          ? LIMIT_SENTENCE
          : code === "NETWORK"
            ? "Your changes weren't saved: check your connection and try again."
            : code === "NOT_FOUND"
              ? "This document was removed, so your changes couldn't be saved."
              : code === "RATE_LIMITED"
                ? "Too many saves in a short time. Try again in a moment."
                : "Your changes weren't saved. Try again in a moment.",
      );
    }
  };

  const reload = () => {
    if (!doc) return;
    const fresh = baseOf(doc);
    setBase(fresh);
    setDraft(draftOf(fresh));
    setIssues([]);
  };

  const inherited = doc?.origin === "inherited";
  const heading = isNew ? "New document" : (doc?.title ?? draft?.title ?? "Document");
  const tooLarge = doc !== undefined && utf8ByteLength(doc.content) > LIMITS.documentBytes;
  // At the limit a new document shows the sentence instead of the form (A8), unless text was
  // already typed (the limit was reached elsewhere meanwhile): Save then says why, keeping it.
  const blockedNew = isNew && props.atLimit && !dirty;
  const issueOf = (field: DocumentField) => issues.find((issue) => issue.field === field);

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (next) return;
        // Esc, the backdrop or the close button while the prompt shows: keep editing.
        if (prompt) {
          prompt.keep();
          return;
        }
        onClose();
      }}
    >
      <SheetContent
        ref={setPopup}
        side={phone ? "bottom" : "end"}
        closeLabel="Close editor"
        initialFocus={title}
        finalFocus={() =>
          props.focusAfterClose?.() ??
          document.querySelector<HTMLElement>(`[data-open-for="${CSS.escape(id)}"]`) ??
          document.querySelector<HTMLElement>("main h1") ??
          true
        }
        data-slot="document-editor"
        // Toasts avoid this sheet while it's open (the toast area, 1.10b; attributes since 1.11a,
        // U4), and a delete closes it: toasts stop avoiding it at once.
        data-toast-avoid=""
        data-closing={deleting ? "" : undefined}
        data-document-id={id}
        style={keyboard ? { bottom: keyboard.inset, maxHeight: keyboard.height } : undefined}
        className={
          // A fixed height: a sheet that grew as its content loaded would move (no shift).
          phone
            ? "h-[100dvh] max-h-[100dvh] gap-0 p-0"
            : "inset-y-3 w-[min(45rem,calc(100vw-1.5rem))] gap-0 p-0"
        }
      >
        <div className="grid gap-1 border-hairline border-b bg-surface px-5 pt-5 pb-4 pe-14">
          <SheetTitle
            ref={title}
            tabIndex={-1}
            // biome-ignore lint/a11y/useHeadingContent: Base UI renders the title's children into this heading.
            render={<h2 />}
            className={`m-0 line-clamp-2 font-[640] text-[1.0625rem] outline-none ${isNew ? "" : "min-h-[2lh]"}`}
          >
            {heading}
          </SheetTitle>
          {isNew ? null : (
            <div data-slot="editor-badges" className="flex min-h-6 flex-wrap items-center gap-1.5">
              {inherited ? <StatusBadge tone="demo">From demo</StatusBadge> : null}
            </div>
          )}
          <SheetDescription className="sr-only">
            {isNew
              ? "Add a document the assistant can answer from."
              : "Read this document's chunks, or edit it."}
          </SheetDescription>
        </div>
        <div
          data-slot="editor-body"
          className="relative grid min-h-0 flex-1 content-start gap-5 overflow-y-auto overscroll-contain bg-surface px-5 py-5"
        >
          {prompt ? <PromptBar prompt={prompt} /> : null}
          {changedElsewhere && !prompt ? (
            <Notice
              action={
                <Button size="sm" variant="smoked" onClick={reload}>
                  Reload
                </Button>
              }
            >
              This document changed since you opened it. Reload to see the latest version (your
              changes here will be lost).
            </Notice>
          ) : null}
          {blockedNew ? (
            <Notice>{LIMIT_SENTENCE}</Notice>
          ) : !isNew && !doc ? (
            detail.isError ? (
              <Missing error={detail.error} onRetry={() => void detail.refetch()} />
            ) : (
              <EditorSkeleton />
            )
          ) : draft ? (
            <>
              {inherited ? (
                <Notice>
                  This document comes from the shared demo. Saving creates your own copy; other
                  visitors keep seeing the original.
                </Notice>
              ) : null}
              {tooLarge ? (
                <Notice>
                  This document is larger than 20 KB, so it can't be saved in this demo.
                </Notice>
              ) : null}
              <Tabs value={tab} onValueChange={(next) => setTab(next as "chunks" | "edit")}>
                <TabsList aria-label="Document views">
                  <TabsTab value="chunks">Chunks</TabsTab>
                  <TabsTab value="edit">Edit</TabsTab>
                </TabsList>
                <TabsPanel value="chunks" data-slot="chunks-panel">
                  <Chunks brand={brand} doc={doc} isNew={isNew} dirty={dirty} />
                </TabsPanel>
                <TabsPanel value="edit" data-slot="edit-panel" className="grid gap-5">
                  {issues.length > 0 ? <Summary ref={summary} issues={issues} /> : null}
                  <EditForm
                    brand={brand}
                    draft={draft}
                    issueOf={issueOf}
                    set={set}
                    onRemoveHidden={removeHidden}
                  />
                  {!isNew && doc ? (
                    <section
                      aria-labelledby="delete-heading"
                      className="grid gap-2 border-hairline border-t pt-5"
                    >
                      <h3
                        id="delete-heading"
                        className="m-0 flex items-center gap-2 font-[620] text-foreground text-ui"
                      >
                        <Trash2 aria-hidden="true" className="size-4 text-danger-text" />
                        Delete document
                      </h3>
                      <p className="m-0 text-muted-foreground text-small">
                        {inherited
                          ? "Hides this demo document for you only; other visitors still see it."
                          : "Removes this document and its chunks; the assistant stops answering from it."}
                      </p>
                      <HoldToConfirm
                        label="Delete document"
                        question={`Delete ${doc.title}?`}
                        hint="Hold to delete now, or press once to confirm."
                        previewConfirm={preview?.confirmDelete}
                        onConfirm={() => {
                          setDeleting(true);
                          props.onDelete(doc);
                        }}
                      />
                    </section>
                  ) : null}
                </TabsPanel>
              </Tabs>
            </>
          ) : null}
        </div>
        {blockedNew ? (
          <div className="flex flex-wrap items-center gap-2 border-hairline border-t bg-surface px-5 py-3">
            <Button variant="smoked" onClick={onClose}>
              Close
            </Button>
          </div>
        ) : draft && (isNew || doc) ? (
          <div
            data-toast-footer=""
            className="flex flex-wrap items-center gap-2 border-hairline border-t bg-surface px-5 py-3"
          >
            <Button onClick={() => void save()} loading={saving} data-slot="editor-save">
              {inherited ? "Save as my copy" : isNew ? "Add document" : "Save"}
            </Button>
            <Button variant="ghost" onClick={() => (prompt ? prompt.keep() : onClose())}>
              Cancel
            </Button>
            <p
              role="status"
              data-slot="editor-status"
              className="m-0 ms-auto text-muted-foreground text-small"
            >
              {failure ? "" : status}
            </p>
            {failure ? (
              <p
                role="alert"
                data-slot="editor-failure"
                className="m-0 flex basis-full items-start gap-1.5 font-[520] text-danger-text text-small"
              >
                <CircleAlert aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
                {failure}
              </p>
            ) : null}
          </div>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

// ── Parts ─────────────────────────────────────────────────────────────────────────────────

function Chunks({
  brand,
  doc,
  isNew,
  dirty,
}: {
  brand: OrvixBrand;
  doc: DocumentDetail | undefined;
  isNew: boolean;
  dirty: boolean;
}) {
  if (isNew || !doc) {
    return (
      <p className="m-0 text-muted-foreground text-ui">
        No chunks yet. Save the document to see how the assistant reads it.
      </p>
    );
  }
  if (doc.status === "pending") {
    return (
      <p data-slot="chunks-indexing" className="m-0 text-foreground text-ui">
        Indexing… The chunks appear here when they're ready.
      </p>
    );
  }
  if (doc.status === "failed") {
    return (
      <div
        data-slot="chunks-failed"
        className="grid gap-2 rounded-control border border-danger-text bg-surface p-3 text-small"
      >
        <p className="m-0 flex items-start gap-1.5 font-[560] text-danger-text">
          <CircleAlert aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
          Couldn't index this document. Edit and save it to try again, or delete it.
        </p>
      </div>
    );
  }
  const n = doc.chunks.length;
  const tokens = doc.chunks.reduce((sum, chunk) => sum + chunk.tokenCount, 0);
  const number = new Intl.NumberFormat(brand.locale);
  return (
    <div className="grid gap-3">
      {dirty ? (
        <p
          data-slot="saved-chunks-note"
          className="m-0 rounded-control bg-soft p-3 text-small text-soft-foreground"
        >
          These are the saved chunks. Save to see your changes here.
        </p>
      ) : null}
      <div className="grid gap-1">
        <p data-slot="chunks-summary" className="m-0 font-[620] text-foreground text-ui">
          {n === 0
            ? "No chunks: there's no text under the title yet."
            : `${chunksText(n, brand.locale)} · ≈ ${number.format(tokens)} tokens (estimate)`}
        </p>
        <p className="m-0 text-muted-foreground text-small">
          The assistant searches these chunks. Each keeps the headings above it, so answers can
          point to the section. Token counts are estimates.
        </p>
      </div>
      <ol className="m-0 grid list-none gap-3 p-0" aria-label="Chunks">
        {doc.chunks.map((chunk, i) => (
          <li
            key={chunk.id}
            data-slot="chunk"
            className="grid gap-2 rounded-control border border-border bg-surface-2 p-3"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <p className="m-0 font-[600] text-foreground text-small">
                Chunk {number.format(i + 1)} of {number.format(n)}
              </p>
              <p className="m-0 text-muted-foreground text-small tabular-nums">
                ≈ {number.format(chunk.tokenCount)} tokens
              </p>
            </div>
            <ol
              aria-label="Heading path"
              className="m-0 flex list-none flex-wrap items-center gap-1 p-0 text-muted-foreground text-small"
            >
              {chunk.headingPath.map((part, at) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: a heading path is positional.
                <li key={at} className="flex items-center gap-1">
                  {at > 0 ? (
                    <span aria-hidden="true" className="rtl:-scale-x-100">
                      ›
                    </span>
                  ) : null}
                  <span>{part}</span>
                </li>
              ))}
            </ol>
            <pre className="m-0 whitespace-pre-wrap break-words font-mono text-[0.8125rem] text-foreground leading-relaxed">
              {chunk.content}
            </pre>
          </li>
        ))}
      </ol>
    </div>
  );
}

function EditForm({
  brand,
  draft,
  issueOf,
  set,
  onRemoveHidden,
}: {
  brand: OrvixBrand;
  draft: Draft;
  issueOf: (field: DocumentField) => DocumentIssue | undefined;
  set: (patch: Partial<Draft>) => void;
  onRemoveHidden: (field: DocumentField) => void;
}) {
  const bytes = sentBytes(draft.parts, draft.title, draft.view);
  const over = bytes > LIMITS.documentBytes;
  // Announced once typing pauses (GOV.UK character count).
  const [spoken, setSpoken] = useState("");
  useEffect(() => {
    const timer = window.setTimeout(
      () => setSpoken(counterAnnouncement(bytes, brand.locale)),
      1000,
    );
    return () => window.clearTimeout(timer);
  }, [bytes, brand.locale]);
  const title = issueOf("title");
  const content = issueOf("content");
  const notice = demoNotice(brand, "record");
  return (
    <div className="grid gap-4">
      {notice ? <DemoNotice id="document-notice">{notice}</DemoNotice> : null}
      <Field invalid={title !== undefined}>
        <FieldLabel>Title</FieldLabel>
        <Input
          id="field-title"
          value={draft.title}
          onChange={(event) => set({ title: event.currentTarget.value })}
          autoComplete="off"
          aria-describedby={notice ? "document-notice" : undefined}
        />
        {title ? <FieldError match>{title.message}</FieldError> : null}
        {title?.hidden ? <RemoveHidden onClick={() => onRemoveHidden("title")} /> : null}
      </Field>
      <Field invalid={content !== undefined}>
        <FieldLabel className="flex items-center gap-2">
          Text (Markdown)
          <span
            aria-hidden="true"
            data-slot="byte-counter"
            data-over={over ? "" : undefined}
            className={`ms-auto font-[500] tabular-nums ${over ? "text-danger-text" : "text-muted-foreground"}`}
          >
            {counterText(bytes, brand.locale)}
          </span>
        </FieldLabel>
        <FieldDescription>
          Start a section with <code className="font-mono">## Heading</code>
        </FieldDescription>
        <Textarea
          id="field-content"
          value={draft.view}
          rows={14}
          spellCheck
          onChange={(event) => set({ view: event.currentTarget.value })}
          className="font-mono text-[0.8125rem] leading-relaxed"
        />
        {content ? <FieldError match>{content.message}</FieldError> : null}
        {content?.hidden ? <RemoveHidden onClick={() => onRemoveHidden("content")} /> : null}
      </Field>
      <p role="status" data-slot="byte-counter-status" className="sr-only">
        {spoken}
      </p>
    </div>
  );
}

function RemoveHidden({ onClick }: { onClick: () => void }) {
  return (
    <Button
      variant="smoked"
      size="sm"
      onClick={onClick}
      data-slot="remove-hidden"
      className="justify-self-start"
    >
      Remove hidden characters
    </Button>
  );
}

function PromptBar({ prompt }: { prompt: UnsavedPrompt }) {
  const keep = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    keep.current?.focus();
  }, []);
  return (
    <div
      role="alertdialog"
      aria-labelledby="unsaved-title"
      data-slot="unsaved-prompt"
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.stopPropagation();
          prompt.keep();
        }
      }}
      className="grid gap-2 rounded-control border border-warning bg-surface-2 p-3"
    >
      <p id="unsaved-title" className="m-0 font-[600] text-foreground text-ui">
        You have unsaved changes.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button ref={keep} size="sm" onClick={prompt.keep}>
          Keep editing
        </Button>
        <Button size="sm" variant="ghost" onClick={prompt.discard}>
          Discard changes
        </Button>
      </div>
    </div>
  );
}

function Notice({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div
      data-slot="editor-notice"
      className="grid gap-2 rounded-control border border-border bg-soft p-3 text-soft-foreground text-small"
    >
      <p className="m-0">{children}</p>
      {action ? <div>{action}</div> : null}
    </div>
  );
}

function Summary({ issues, ref }: { issues: DocumentIssue[]; ref: React.Ref<HTMLDivElement> }) {
  return (
    <div
      ref={ref}
      tabIndex={-1}
      role="alert"
      data-slot="error-summary"
      className="grid gap-2 rounded-control border border-danger-text bg-surface p-3 outline-none focus-visible:outline-2"
    >
      <p className="m-0 flex items-center gap-1.5 font-[620] text-danger-text text-ui">
        <CircleAlert aria-hidden="true" className="size-4" />
        {issues.length === 1
          ? "Fix 1 thing before saving"
          : `Fix ${issues.length} things before saving`}
      </p>
      <ul className="m-0 grid gap-1 ps-5 text-small">
        {issues.map((issue) => (
          <li
            key={issue.field}
            className="pointer-coarse:flex pointer-coarse:min-h-11 pointer-coarse:items-center"
          >
            <a
              href={`#field-${issue.field}`}
              onClick={(event) => {
                event.preventDefault();
                document.getElementById(`field-${issue.field}`)?.focus();
              }}
              className="hit-area rounded-[4px] text-link underline underline-offset-2"
            >
              {issue.message}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Missing({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const gone = error instanceof ApiError && error.code === "NOT_FOUND";
  return (
    <div role="alert" className="grid gap-2 py-6 text-center">
      <p className="m-0 font-[620] text-foreground text-section">
        {gone ? "This document isn't in your knowledge base" : "We couldn't load this document"}
      </p>
      <p className="m-0 text-muted-foreground text-ui">
        {gone
          ? "It may have been deleted. Close this panel to see the others."
          : "Try again in a moment."}
      </p>
      {gone ? null : (
        <Button variant="smoked" size="sm" onClick={onRetry} className="justify-self-center">
          Try again
        </Button>
      )}
    </div>
  );
}

function EditorSkeleton() {
  return (
    <div aria-hidden="true" className="grid gap-4">
      <Skeleton className="h-9 w-48 rounded-control" />
      {["a", "b", "c"].map((k) => (
        <div key={k} className="grid gap-2 rounded-control border border-border p-3">
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-3 w-40" />
          <Skeleton className="h-16 w-full" />
        </div>
      ))}
    </div>
  );
}
