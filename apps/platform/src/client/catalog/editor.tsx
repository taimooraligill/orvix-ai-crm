import type { CatalogItem } from "@orvix-ai-crm/contracts";
import {
  Button,
  Checkbox,
  DemoNotice,
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
  HoldToConfirm,
  IconButton,
  Input,
  ListingCover,
  PhotoCredit,
  Radio,
  RadioGroup,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
  Skeleton,
  StatusBadge,
  Stepper,
  Switch,
  Textarea,
} from "@orvix-ai-crm/ui";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import CircleAlert from "lucide-react/icons/circle-alert";
import Plus from "lucide-react/icons/plus";
import Trash2 from "lucide-react/icons/trash-2";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { ApiError } from "../api/client";
import { useKeyboardBox } from "../chat/viewport";
import { localWrites } from "../realtime/local-writes";
import type { OrvixBrand } from "../shell/brand-types";
import { term } from "../shell/brands";
import { demoNotice } from "../shell/site";
import { type UnsavedPrompt, useEditorGuard } from "../shell/unsaved";
import { useCatalogEnv } from "./api";
import { blankDraft, changedFields, draftOf, fieldOfPath, sameDraft } from "./draft";
import { noun } from "./format";
import { catalogItemQuery, refetchCatalog, writeItem } from "./queries";
import type { PriceInterval } from "./search";
import type { CatalogFieldSpec, CatalogSpec } from "./spec";
import {
  type AttributeDraft,
  attributeMessage,
  checkDraft,
  codePoints,
  type FormIssue,
  ITEM_LIMITS,
  type ItemDraft,
} from "./validate";

/**
 * The listing editor (design-system §11 "Catalog"; ADR-0020 D5–D9): a modal sheet at `?item=<id>`
 * or `?item=new`, loaded on intent. Explicit Save (never disabled; nothing is sent without a
 * change); hand-written checks on submit with an error summary; the server's field issues mapped
 * back by path. Saving an inherited row says first that it makes the guest's own copy, and the
 * sheet follows the ID the response carries (C2.3 may give the copy a new one). Photos and the
 * address are read-only. Every exit asks while changes are unsaved (`useUnsavedGuard`), and the
 * delete is hold-to-confirm followed by a delayed send with Undo (the page runs it).
 */

export interface EditorPreview {
  /** Open with these changes made (state pages). */
  draft?: Partial<ItemDraft>;
  /** Run the checks on open (the "invalid" state). */
  check?: boolean;
  /** Show the in-place delete confirm. */
  confirmDelete?: boolean;
  /** Show the unsaved-changes prompt. */
  prompt?: boolean;
  /** Freeze the delete hold at this progress (0–1). */
  hold?: number;
  /** Show "changed since you opened it". */
  changed?: boolean;
}

export interface ListingEditorProps {
  brand: OrvixBrand;
  spec: CatalogSpec;
  /** A UUID, or `new`. */
  id: string;
  open: boolean;
  phone: boolean;
  onClose: () => void;
  /**
   * After a save: the stored item (its ID may differ from `id` after a copy-on-write edit), whether
   * it was created, and whether it was a demo row before (the save made the guest's own copy).
   */
  onSaved: (item: CatalogItem, created: boolean, wasInherited: boolean) => void;
  /** Hold-to-confirm completed: the page hides the row and starts the delayed send. */
  onDelete: (item: CatalogItem) => void;
  /** Where focus goes when the sheet closes, if the page knows better (after a delete). */
  focusAfterClose?: () => HTMLElement | null;
  preview?: EditorPreview;
}

// ── The sheet ─────────────────────────────────────────────────────────────────────────────

export default function ListingEditor(props: ListingEditorProps) {
  const { brand, spec, id, open, phone, onClose, preview } = props;
  const env = useCatalogEnv();
  const isNew = id === "new";
  const detail = useQuery({ ...catalogItemQuery(env, id), enabled: open && !isNew });
  const item = detail.data;
  const one = noun(brand, 1);
  const title = useRef<HTMLHeadingElement>(null);
  const [popup, setPopup] = useState<HTMLElement | null>(null);
  const keyboard = useKeyboardBox(popup, phone && open);

  // The form: the draft, and the version it was opened on (for "changed elsewhere").
  const [base, setBase] = useState<{ draft: ItemDraft; updatedAt: string | null } | null>(() =>
    isNew ? { draft: blankDraft(spec), updatedAt: null } : null,
  );
  const [draft, setDraft] = useState<ItemDraft | null>(() =>
    isNew ? { ...blankDraft(spec), ...preview?.draft } : null,
  );
  useEffect(() => {
    if (!item || isNew) return;
    if (
      base === null ||
      draft === null ||
      (sameDraft(draft, base.draft) && base.updatedAt !== item.updatedAt)
    ) {
      const fresh = draftOf(item, spec);
      setBase({ draft: fresh, updatedAt: item.updatedAt });
      setDraft(base === null ? { ...fresh, ...preview?.draft } : fresh);
    }
  }, [item, isNew, base, draft, spec, preview?.draft]);

  const dirty = draft !== null && base !== null && !sameDraft(draft, base.draft);
  const changedElsewhere =
    preview?.changed === true ||
    (dirty &&
      item !== undefined &&
      base?.updatedAt !== null &&
      base?.updatedAt !== undefined &&
      item.updatedAt !== base.updatedAt &&
      localWrites.kindOf(item.id) === undefined);

  const [issues, setIssues] = useState<FormIssue[]>([]);
  const [failure, setFailure] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const summary = useRef<HTMLDivElement>(null);
  const client = useQueryClient();
  const guard = useEditorGuard({ dirty: dirty && !deleting, param: "item" });
  const prompt: UnsavedPrompt | null =
    guard.prompt ?? (preview?.prompt ? { keep: () => undefined, discard: () => undefined } : null);

  // Focus the title when the sheet opens and when the loading title is replaced (1.9b drawer rule).
  const shown = item || isNew ? "loaded" : detail.isError ? "missing" : "loading";
  // biome-ignore lint/correctness/useExhaustiveDependencies: `shown` re-applies focus when the title element is replaced.
  useEffect(() => {
    if (!open) return;
    let frames = 0;
    let frame = 0;
    const attempt = () => {
      const heading = title.current;
      const sheet = heading?.closest<HTMLElement>('[data-slot="listing-editor"]');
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

  // State pages: run the checks once the preview's draft is ready.
  const ready = draft !== null;
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, when the draft first exists.
  useEffect(() => {
    if (preview?.check && draft) {
      const result = checkDraft(draft, spec);
      if (!result.ok) setIssues(result.issues);
    }
  }, [preview?.check, ready]);

  const issueOf = (field: string) => issues.find((i) => i.field === field)?.message;
  const set = (patch: Partial<ItemDraft>) => {
    setDraft((d) => (d ? { ...d, ...patch } : d));
    setStatus("");
  };
  const setAttribute = (key: string, value: AttributeDraft) =>
    setDraft((d) => (d ? { ...d, attributes: { ...d.attributes, [key]: value } } : d));

  const save = async () => {
    if (!draft || !base) return;
    setFailure(null);
    const result = checkDraft(draft, spec);
    if (!result.ok) {
      setIssues(result.issues);
      requestAnimationFrame(() => summary.current?.focus());
      return;
    }
    setIssues([]);
    if (!dirty && !isNew) {
      setStatus("No changes to save");
      return;
    }
    setSaving(true);
    try {
      let saved: CatalogItem;
      if (isNew) {
        saved = await env.api.create({
          ...result.body,
          media: { images: [], video: null },
          location: null,
        });
      } else {
        const before = checkDraft(base.draft, spec);
        const patch = before.ok ? changedFields(before.body, result.body) : result.body;
        if (Object.keys(patch).length === 0) {
          setStatus("No changes to save");
          setSaving(false);
          return;
        }
        localWrites.add("tab", [id]);
        saved = await env.api.update(id, patch);
      }
      localWrites.add("tab", [saved.id]);
      writeItem(client, saved);
      const fresh = draftOf(saved, spec);
      setBase({ draft: fresh, updatedAt: saved.updatedAt });
      setDraft(fresh);
      setSaving(false);
      void refetchCatalog(client);
      // The page may follow a new ID now, before this clean form re-renders: stop guarding.
      guard.release();
      props.onSaved(saved, isNew, item?.origin === "inherited");
    } catch (error) {
      setSaving(false);
      if (error instanceof ApiError && error.code === "VALIDATION_FAILED") {
        const problem = error.problem;
        const raw = problem && problem.code === "VALIDATION_FAILED" ? problem.issues : [];
        const mapped = raw.flatMap((issue): FormIssue[] => {
          const field = fieldOfPath(issue.path);
          if (!field) return [];
          const attr = field.startsWith("attr.")
            ? spec.attributes.find((f) => `attr.${f.key}` === field)
            : undefined;
          return [
            {
              field,
              message: attr
                ? attributeMessage(attr, "type", spec.locale)
                : "Check this field and try again",
            },
          ];
        });
        if (mapped.length > 0) {
          setIssues(mapped);
          requestAnimationFrame(() => summary.current?.focus());
          return;
        }
      }
      setFailure(
        error instanceof ApiError && error.code === "NETWORK"
          ? "Your changes weren't saved: check your connection and try again."
          : error instanceof ApiError && error.code === "NOT_FOUND"
            ? `This ${one} was removed, so your changes couldn't be saved.`
            : "Your changes weren't saved. Try again in a moment.",
      );
    }
  };

  const reload = () => {
    if (!item) return;
    const fresh = draftOf(item, spec);
    setBase({ draft: fresh, updatedAt: item.updatedAt });
    setDraft(fresh);
    setIssues([]);
  };

  const heading = isNew
    ? `New ${one}`
    : (item?.title ?? draft?.title ?? `${term(brand, "catalogItem", 1)}`);
  const inherited = item?.origin === "inherited";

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
        data-slot="listing-editor"
        // Toasts avoid this sheet while it's open (the toast area, 1.10b; attributes since 1.11a,
        // U4), and a delete closes it: toasts stop avoiding it at once.
        data-toast-avoid=""
        data-closing={deleting ? "" : undefined}
        data-item-id={id}
        style={keyboard ? { bottom: keyboard.inset, maxHeight: keyboard.height } : undefined}
        className={
          // A fixed height on phones: a bottom sheet that grew as its content loaded would move its top.
          phone
            ? "h-[90dvh] max-h-[90dvh] gap-0 p-0"
            : "inset-y-3 w-[min(35rem,calc(100vw-1.5rem))] gap-0 p-0"
        }
      >
        <div className="grid gap-1 border-hairline border-b bg-surface px-5 pt-5 pb-4 pe-14">
          <SheetTitle
            ref={title}
            tabIndex={-1}
            // biome-ignore lint/a11y/useHeadingContent: Base UI renders the title's children into this heading.
            render={<h2 />}
            // Two lines reserved: the loading title is short, the listing's may wrap (no shift).
            className={`m-0 line-clamp-2 font-[640] text-[1.0625rem] outline-none ${isNew ? "" : "min-h-[2lh]"}`}
          >
            {heading}
          </SheetTitle>
          {isNew ? null : (
            <div data-slot="editor-badges" className="flex min-h-6 flex-wrap items-center gap-1.5">
              {inherited ? <StatusBadge tone="demo">From demo</StatusBadge> : null}
              {item && !item.active ? (
                <StatusBadge tone="neutral">Hidden from visitors</StatusBadge>
              ) : null}
            </div>
          )}
          <SheetDescription className="sr-only">
            {isNew ? `Add a ${one} to your catalog.` : `Edit this ${one}.`}
          </SheetDescription>
        </div>
        <div
          data-slot="editor-body"
          className="relative grid min-h-0 flex-1 content-start gap-5 overflow-y-auto overscroll-contain bg-surface px-5 py-5"
        >
          {prompt ? <PromptBar prompt={prompt} /> : null}
          {changedElsewhere && !prompt ? (
            <Notice
              tone="info"
              action={
                <Button size="sm" variant="smoked" onClick={reload}>
                  Reload
                </Button>
              }
            >
              This {one} changed since you opened it. Reload to see the latest version (your changes
              here will be lost).
            </Notice>
          ) : null}
          {!isNew && !item ? (
            detail.isError ? (
              <Missing error={detail.error} one={one} onRetry={() => void detail.refetch()} />
            ) : (
              <EditorSkeleton />
            )
          ) : draft ? (
            <>
              {inherited ? (
                <Notice tone="info">
                  This {one} comes from the shared demo. Saving creates your own copy; other
                  visitors keep seeing the original.
                </Notice>
              ) : null}
              {issues.length > 0 ? <Summary ref={summary} issues={issues} /> : null}
              <Photos item={item} />
              <Form
                notice={demoNotice(brand, "record")}
                spec={spec}
                draft={draft}
                item={item}
                issueOf={issueOf}
                set={set}
                setAttribute={setAttribute}
              />
              {!isNew && item ? (
                <section
                  aria-labelledby="delete-heading"
                  className="grid gap-2 border-hairline border-t pt-5"
                >
                  <h3
                    id="delete-heading"
                    className="m-0 flex items-center gap-2 font-[620] text-foreground text-ui"
                  >
                    <Trash2 aria-hidden="true" className="size-4 text-danger-text" />
                    Delete {one}
                  </h3>
                  <p className="m-0 text-muted-foreground text-small">
                    {inherited
                      ? `Hides this demo ${one} for you only; other visitors still see it.`
                      : `Removes this ${one} and the details the assistant quotes from it.`}
                  </p>
                  <HoldToConfirm
                    label={`Delete ${one}`}
                    question={`Delete ${item.title}?`}
                    hint="Hold to delete now, or press once to confirm."
                    previewProgress={preview?.hold}
                    previewConfirm={preview?.confirmDelete}
                    onConfirm={() => {
                      setDeleting(true);
                      props.onDelete(item);
                    }}
                  />
                </section>
              ) : null}
            </>
          ) : null}
        </div>
        {draft && (isNew || item) ? (
          <div
            data-toast-footer=""
            className="flex flex-wrap items-center gap-2 border-hairline border-t bg-surface px-5 py-3"
          >
            <Button onClick={() => void save()} loading={saving} data-slot="editor-save">
              {inherited ? "Save as my copy" : isNew ? `Add ${one}` : "Save"}
            </Button>
            <Button variant="ghost" onClick={() => (prompt ? prompt.keep() : onClose())}>
              Cancel
            </Button>
            <p role="status" className="m-0 ms-auto text-muted-foreground text-small">
              {failure ? "" : status}
            </p>
            {failure ? (
              <p
                role="alert"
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

function Notice({
  children,
  action,
  tone,
}: {
  children: ReactNode;
  action?: ReactNode;
  tone: "info";
}) {
  return (
    <div
      data-slot="editor-notice"
      data-tone={tone}
      className="grid gap-2 rounded-control border border-border bg-soft p-3 text-soft-foreground text-small"
    >
      <p className="m-0">{children}</p>
      {action ? <div>{action}</div> : null}
    </div>
  );
}

function Summary({ issues, ref }: { issues: FormIssue[]; ref: React.Ref<HTMLDivElement> }) {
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
          <li key={issue.field}>
            <a
              href={`#field-${issue.field}`}
              onClick={(event) => {
                event.preventDefault();
                document.getElementById(`field-${issue.field}`)?.focus();
              }}
              className="text-link underline underline-offset-2"
            >
              {issue.message}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Missing({ error, one, onRetry }: { error: unknown; one: string; onRetry: () => void }) {
  const gone = error instanceof ApiError && error.code === "NOT_FOUND";
  return (
    <div role="alert" className="grid gap-2 py-6 text-center">
      <p className="m-0 font-[620] text-foreground text-section">
        {gone ? `This ${one} isn't in your catalog` : `We couldn't load this ${one}`}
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
      <Skeleton className="aspect-[3/2] w-full rounded-control" />
      {["a", "b", "c", "d"].map((k) => (
        <div key={k} className="grid gap-2">
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-10 w-full rounded-control" />
        </div>
      ))}
    </div>
  );
}

function Photos({ item }: { item: CatalogItem | undefined }) {
  const images = item?.media.images ?? [];
  const [cover, ...rest] = images;
  return (
    <section aria-label="Photos" className="grid gap-2">
      <ListingCover
        image={cover ?? null}
        hasVideo={item?.media.video != null}
        sizes="34rem"
        className="rounded-control"
      />
      {rest.length > 0 ? (
        <ul className="m-0 flex list-none gap-2 overflow-x-auto p-0 pb-1">
          {rest.slice(0, 8).map((image) => (
            <li key={image.url} className="w-20 shrink-0">
              <ListingCover image={image} hasVideo={false} variant="thumb" sizes="5rem" />
            </li>
          ))}
        </ul>
      ) : null}
      {cover ? <PhotoCredit image={cover} /> : null}
      <p className="m-0 text-muted-foreground text-small">
        {images.length === 0
          ? "Photos and an address can't be added in this demo."
          : `Photos come from the demo's photo library and can't be changed in this demo (${images.length} ${images.length === 1 ? "photo" : "photos"}).`}
      </p>
      <p className="m-0 text-small">
        <span className="text-muted-foreground">Address: </span>
        {item?.location?.label ?? <span className="text-muted-foreground">Not set</span>}
      </p>
    </section>
  );
}

function Counter({ value, max, locale }: { value: string; max: number; locale: string }) {
  const used = codePoints(value);
  return (
    <span
      aria-hidden="true"
      className={`ms-auto tabular-nums ${used > max ? "text-danger-text" : ""}`}
    >
      {used.toLocaleString(locale)} / {max.toLocaleString(locale)}
    </span>
  );
}

function Form({
  spec,
  draft,
  item,
  issueOf,
  set,
  setAttribute,
  notice,
}: {
  /** A demo's notice about personal data, read with the first text field (ADR-0023). */
  notice: string | null;
  spec: CatalogSpec;
  draft: ItemDraft;
  item: CatalogItem | undefined;
  issueOf: (field: string) => string | undefined;
  set: (patch: Partial<ItemDraft>) => void;
  setAttribute: (key: string, value: AttributeDraft) => void;
}) {
  const symbol = useMemo(
    () =>
      new Intl.NumberFormat(spec.locale, {
        style: "currency",
        currency: item?.currency ?? spec.currency,
      })
        .formatToParts(0)
        .find((p) => p.type === "currency")?.value ?? spec.currency,
    [spec, item?.currency],
  );
  const text = (
    field: "title" | "subtitle" | "summary",
    label: string,
    max: number,
    help?: string,
  ) => (
    <Field invalid={issueOf(field) !== undefined}>
      <FieldLabel className="flex items-center gap-2">
        {label}
        <Counter value={draft[field]} max={max} locale={spec.locale} />
      </FieldLabel>
      <Input
        id={`field-${field}`}
        value={draft[field]}
        onChange={(event) => set({ [field]: event.currentTarget.value })}
        autoComplete="off"
        aria-describedby={notice && field === "title" ? "property-notice" : undefined}
      />
      {help ? <FieldDescription>{help}</FieldDescription> : null}
      {issueOf(field) ? <FieldError match>{issueOf(field)}</FieldError> : null}
    </Field>
  );
  return (
    <div className="grid gap-4">
      {notice ? <DemoNotice id="property-notice">{notice}</DemoNotice> : null}
      {text("title", "Title", ITEM_LIMITS.title)}
      {text("subtitle", "Subtitle (optional)", ITEM_LIMITS.subtitle)}
      <Field invalid={issueOf("category") !== undefined}>
        <FieldLabel>Type</FieldLabel>
        <Select
          value={draft.category}
          items={Object.fromEntries(spec.categories.map((c) => [c.key, c.label]))}
          onValueChange={(next) => typeof next === "string" && set({ category: next })}
        >
          <SelectTrigger id="field-category">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {spec.categories.map((c) => (
              <SelectItem key={c.key} value={c.key}>
                {c.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {issueOf("category") ? <FieldError match>{issueOf("category")}</FieldError> : null}
      </Field>
      <fieldset className="m-0 grid gap-2 border-0 p-0">
        <legend className="mb-1.5 p-0 font-[560] text-foreground text-small">Price</legend>
        <RadioGroup
          aria-label="Price type"
          value={draft.priceInterval}
          onValueChange={(next) => set({ priceInterval: next as PriceInterval })}
          className="flex flex-wrap gap-4"
        >
          {(["one_time", "month"] as const).map((interval) => (
            // biome-ignore lint/a11y/noLabelWithoutControl: Base UI's radio is the label's control.
            <label
              key={interval}
              className="flex items-center gap-2 text-ui pointer-coarse:min-h-11"
            >
              <Radio value={interval} /> {spec.priceIntervals[interval]}
            </label>
          ))}
        </RadioGroup>
        <Field invalid={issueOf("price") !== undefined}>
          <FieldLabel className="sr-only">Price amount</FieldLabel>
          <div className="relative w-[min(100%,14rem)]">
            <span
              aria-hidden="true"
              className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-muted-foreground text-small"
            >
              {symbol}
            </span>
            <Input
              id="field-price"
              inputMode="numeric"
              autoComplete="off"
              spellCheck={false}
              value={draft.price}
              onChange={(event) => set({ price: event.currentTarget.value })}
              className="ps-7! tabular-nums"
            />
          </div>
          <FieldDescription>
            {draft.priceInterval === "month"
              ? "Per month, in whole units."
              : "In whole units, without cents."}
          </FieldDescription>
          {issueOf("price") ? <FieldError match>{issueOf("price")}</FieldError> : null}
        </Field>
      </fieldset>
      {text("summary", "Summary", ITEM_LIMITS.summary, "One line the assistant can quote.")}
      <Field invalid={issueOf("description") !== undefined}>
        <FieldLabel className="flex items-center gap-2">
          Description
          <Counter value={draft.description} max={ITEM_LIMITS.description} locale={spec.locale} />
        </FieldLabel>
        <Textarea
          id="field-description"
          rows={5}
          value={draft.description}
          onChange={(event) => set({ description: event.currentTarget.value })}
        />
        <FieldDescription>Plain text paragraphs.</FieldDescription>
        {issueOf("description") ? <FieldError match>{issueOf("description")}</FieldError> : null}
      </Field>
      <Highlights draft={draft} issueOf={issueOf} set={set} />
      <fieldset className="m-0 grid gap-4 border-0 p-0">
        <legend className="mb-2 p-0 font-[620] text-foreground text-ui">Details</legend>
        {spec.attributes.map((field) => (
          <AttributeInput
            key={field.key}
            field={field}
            locale={spec.locale}
            value={draft.attributes[field.key]}
            issue={issueOf(`attr.${field.key}`)}
            onChange={(value) => setAttribute(field.key, value)}
          />
        ))}
      </fieldset>
      {/* biome-ignore lint/a11y/noLabelWithoutControl: Base UI's switch is the label's control. */}
      <label className="flex items-center justify-between gap-3 text-ui">
        <span className="grid">
          Shown to visitors
          <span className="text-muted-foreground text-small">
            Hidden listings stay out of the assistant's answers.
          </span>
        </span>
        <Switch checked={draft.active} onCheckedChange={(next) => set({ active: next })} />
      </label>
    </div>
  );
}

function Highlights({
  draft,
  issueOf,
  set,
}: {
  draft: ItemDraft;
  issueOf: (field: string) => string | undefined;
  set: (patch: Partial<ItemDraft>) => void;
}) {
  const list = draft.highlights;
  const update = (index: number, value: string) =>
    set({ highlights: list.map((h, i) => (i === index ? value : h)) });
  return (
    <fieldset
      id="field-highlights"
      tabIndex={-1}
      className="m-0 grid gap-2 border-0 p-0 outline-none"
    >
      <legend className="mb-1.5 p-0 font-[560] text-foreground text-small">
        Highlights ({list.length} of {ITEM_LIMITS.highlights})
      </legend>
      {list.map((highlight, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: highlights are edited in place by position.
        <Field key={index} invalid={issueOf(`highlights.${index}`) !== undefined}>
          <FieldLabel className="sr-only">{`Highlight ${index + 1}`}</FieldLabel>
          <div className="flex items-center gap-1.5">
            <Input
              id={`field-highlights.${index}`}
              value={highlight}
              onChange={(event) => update(index, event.currentTarget.value)}
              autoComplete="off"
            />
            <IconButton
              label={`Remove highlight ${index + 1}`}
              onClick={() => set({ highlights: list.filter((_, i) => i !== index) })}
            >
              <Trash2 aria-hidden="true" />
            </IconButton>
          </div>
          {issueOf(`highlights.${index}`) ? (
            <FieldError match>{issueOf(`highlights.${index}`)}</FieldError>
          ) : null}
        </Field>
      ))}
      {issueOf("highlights") ? (
        <p className="m-0 font-[520] text-danger-text text-small">{issueOf("highlights")}</p>
      ) : null}
      {list.length < ITEM_LIMITS.highlights ? (
        <Button
          variant="ghost"
          size="sm"
          className="justify-self-start"
          onClick={() => set({ highlights: [...list, ""] })}
        >
          <Plus aria-hidden="true" />
          Add a highlight
        </Button>
      ) : null}
    </fieldset>
  );
}

function AttributeInput({
  field,
  locale,
  value,
  issue,
  onChange,
}: {
  field: CatalogFieldSpec;
  locale: string;
  value: AttributeDraft | undefined;
  issue: string | undefined;
  onChange: (value: AttributeDraft) => void;
}) {
  const id = `field-attr.${field.key}`;
  const label = field.optional ? `${field.label} (optional)` : field.label;
  const error = issue ? <FieldError match>{issue}</FieldError> : null;
  switch (field.type) {
    case "integer":
    case "number": {
      const help = `${field.min.toLocaleString(locale)}–${field.max.toLocaleString(locale)}${field.unit ? ` ${field.unit}` : ""}`;
      const small = field.type === "integer" && field.max - field.min <= 20;
      return (
        <Field invalid={issue !== undefined}>
          <FieldLabel>{label}</FieldLabel>
          {small ? (
            <Stepper
              id={id}
              label={field.label}
              min={field.min}
              max={field.max}
              value={typeof value === "string" ? value : ""}
              onValueChange={onChange}
              className="w-[min(100%,12rem)]"
            />
          ) : (
            <div className="relative w-[min(100%,14rem)]">
              <Input
                id={id}
                inputMode={field.type === "number" ? "decimal" : "numeric"}
                autoComplete="off"
                spellCheck={false}
                value={typeof value === "string" ? value : ""}
                onChange={(event) => onChange(event.currentTarget.value)}
                className={`tabular-nums ${field.unit ? "pe-14!" : ""}`}
              />
              {field.unit ? (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-muted-foreground text-small"
                >
                  {field.unit}
                </span>
              ) : null}
            </div>
          )}
          <FieldDescription>{help}</FieldDescription>
          {error}
        </Field>
      );
    }
    case "text":
      return (
        <Field invalid={issue !== undefined}>
          <FieldLabel>{label}</FieldLabel>
          <Input
            id={id}
            value={typeof value === "string" ? value : ""}
            maxLength={field.maxLength * 2}
            onChange={(event) => onChange(event.currentTarget.value)}
            autoComplete="off"
          />
          <FieldDescription>Up to {field.maxLength} characters.</FieldDescription>
          {error}
        </Field>
      );
    case "date":
      return (
        <Field invalid={issue !== undefined}>
          <FieldLabel>{label}</FieldLabel>
          <Input
            id={id}
            type="date"
            value={typeof value === "string" ? value : ""}
            onChange={(event) => onChange(event.currentTarget.value)}
          />
          {error}
        </Field>
      );
    case "boolean":
      return (
        <Field invalid={issue !== undefined}>
          {/* biome-ignore lint/a11y/noLabelWithoutControl: Base UI's switch is the label's control. */}
          <label className="flex items-center justify-between gap-3 text-ui">
            {label}
            <Switch id={id} checked={value === true} onCheckedChange={(next) => onChange(next)} />
          </label>
          {error}
        </Field>
      );
    case "enum": {
      const items: Record<string, string> = {
        ...(field.optional ? { "": "Not set" } : {}),
        ...Object.fromEntries(field.options.map((o) => [o.value, o.label])),
      };
      return (
        <Field invalid={issue !== undefined}>
          <FieldLabel>{label}</FieldLabel>
          <Select
            value={typeof value === "string" ? value : ""}
            items={items}
            onValueChange={(next) => onChange(typeof next === "string" ? next : "")}
          >
            <SelectTrigger id={id} className="w-[min(100%,14rem)]">
              <SelectValue placeholder="Choose one" />
            </SelectTrigger>
            <SelectContent>
              {Object.entries(items).map(([key, text]) => (
                <SelectItem key={key || "none"} value={key}>
                  {text}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {error}
        </Field>
      );
    }
    case "multiEnum": {
      const chosen = Array.isArray(value) ? value : [];
      return (
        <fieldset id={id} tabIndex={-1} className="m-0 grid gap-2 border-0 p-0 outline-none">
          <legend className="mb-1.5 p-0 font-[560] text-foreground text-small">
            {field.label} ({field.optional ? "optional, " : ""}up to {field.maxItems})
          </legend>
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            {field.options.map((option) => (
              // biome-ignore lint/a11y/noLabelWithoutControl: Base UI's checkbox is the label's control.
              <label
                key={option.value}
                className="flex items-center gap-2 text-ui pointer-coarse:min-h-11"
              >
                <Checkbox
                  checked={chosen.includes(option.value)}
                  onCheckedChange={(next) =>
                    onChange(
                      next ? [...chosen, option.value] : chosen.filter((v) => v !== option.value),
                    )
                  }
                />
                {option.label}
              </label>
            ))}
          </div>
          {issue ? <p className="m-0 font-[520] text-danger-text text-small">{issue}</p> : null}
        </fieldset>
      );
    }
  }
}
