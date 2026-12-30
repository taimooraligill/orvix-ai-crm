import type { DocumentSummary } from "@orvix-ai-crm/contracts";
import {
  Button,
  prefersReducedMotion,
  Skeleton,
  StatusBadge,
  springEasing,
} from "@orvix-ai-crm/ui";
import FileText from "lucide-react/icons/file-text";
import { type ReactNode, type RefObject, useLayoutEffect, useRef } from "react";
import { ApiError } from "../api/client";
import { absoluteTime, relativeTime } from "../pipeline/format";
import type { OrvixBrand } from "../shell/brand-types";
import { useFlip } from "../shell/flip";
import { chunksText, kilobytes, sourceLabel } from "./text";

/**
 * The knowledge list (design-system §11 "Knowledge"; ADR-0020 D10, A10, A11): one row per
 * document in a card, the whole row opening the editor: title, source, status (no fake progress;
 * "—" for chunks while indexing), chunk count, size, last update and the From demo badge. Rows
 * glide when documents leave or come back (FLIP, as the catalog's cards), and a new one rises in at
 * the top; none of it under reduced motion. Rendered whole once its data is in, over a skeleton of
 * the same row height (no shift).
 */

export interface DocumentListProps {
  brand: OrvixBrand;
  rows: readonly DocumentSummary[];
  now: number;
  onOpen: (id: string) => void;
  onIntent: (id: string) => void;
  hasMore: boolean;
  loadingMore: boolean;
  onMore: () => void;
}

/** A row that wasn't there a moment ago rises in once its neighbours have made room (1.9b). */
function useArrivals(container: RefObject<HTMLElement | null>, ids: readonly string[]): void {
  const seen = useRef<Set<string> | null>(null);
  useLayoutEffect(() => {
    const before = seen.current;
    seen.current = new Set(ids);
    if (before === null || prefersReducedMotion()) return;
    const easing = springEasing("spring-soft", container.current ?? undefined);
    for (const el of container.current?.querySelectorAll<HTMLElement>("[data-flip-key]") ?? []) {
      if (before.has(el.dataset.flipKey as string)) continue;
      el.animate(
        [
          { opacity: 0, transform: "translateY(0.5rem)" },
          { opacity: 1, transform: "none" },
        ],
        { duration: 420, delay: 220, easing, fill: "backwards" },
      );
    }
  });
}

export function DocumentList({
  brand,
  rows,
  now,
  onOpen,
  onIntent,
  hasMore,
  loadingMore,
  onMore,
}: DocumentListProps) {
  const list = useRef<HTMLUListElement>(null);
  const ids = rows.map((row) => row.id);
  useFlip(list, ids);
  useArrivals(list, ids);
  return (
    <div className="grid gap-3">
      <ul
        ref={list}
        data-slot="document-list"
        aria-label="Documents"
        className="card m-0 list-none divide-y divide-border p-0"
      >
        {rows.map((doc) => (
          <DocumentRow
            key={doc.id}
            brand={brand}
            doc={doc}
            now={now}
            onOpen={onOpen}
            onIntent={onIntent}
          />
        ))}
      </ul>
      {hasMore ? (
        <Button
          variant="smoked"
          size="sm"
          loading={loadingMore}
          onClick={onMore}
          className="justify-self-center"
        >
          Load more
        </Button>
      ) : null}
    </div>
  );
}

function Status({ doc }: { doc: DocumentSummary }) {
  const [label, dot] =
    doc.status === "ready"
      ? ["Ready", "bg-success"]
      : doc.status === "pending"
        ? ["Indexing…", "bg-warning"]
        : ["Couldn't index", "bg-danger"];
  return (
    <span
      data-slot="document-status"
      data-status={doc.status}
      className={`inline-flex items-center gap-1.5 ${doc.status === "failed" ? "font-[560] text-danger-text" : ""}`}
    >
      <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${dot}`} />
      {label}
    </span>
  );
}

/**
 * The row's facts in two groups (source and status; chunks, size and update), so a narrow row
 * wraps between groups and a line never starts with a separator.
 */
function Meta({ groups }: { groups: ReactNode[][] }) {
  return (
    <p className="m-0 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-muted-foreground text-small">
      {groups.map((group, g) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: two fixed, positional groups.
        <span key={g} className="inline-flex flex-wrap items-center gap-x-2">
          {group.map((child, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: a fixed, positional list of facts.
            <span key={i} className="inline-flex items-center gap-2">
              {i > 0 ? <span aria-hidden="true">·</span> : null}
              {child}
            </span>
          ))}
          {g < groups.length - 1 ? (
            <span aria-hidden="true" className="hidden sm:inline">
              ·
            </span>
          ) : null}
        </span>
      ))}
    </p>
  );
}

function DocumentRow({
  brand,
  doc,
  now,
  onOpen,
  onIntent,
}: {
  brand: OrvixBrand;
  doc: DocumentSummary;
  now: number;
  onOpen: (id: string) => void;
  onIntent: (id: string) => void;
}) {
  const ready = doc.status === "ready";
  return (
    <li
      data-flip-key={doc.id}
      data-slot="document-row"
      className="relative flex items-start gap-3 px-4 py-3.5 transition-[background-color] duration-(--d1) ease-standard hover:bg-neutral-2"
    >
      <span
        aria-hidden="true"
        className="mt-0.5 inline-flex size-9 shrink-0 items-center justify-center rounded-control bg-soft text-soft-foreground [&_svg]:size-4"
      >
        <FileText />
      </span>
      <div className="grid min-w-0 flex-1 gap-1">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <button
            type="button"
            data-open-for={doc.id}
            onClick={() => onOpen(doc.id)}
            onPointerEnter={() => onIntent(doc.id)}
            onFocus={() => onIntent(doc.id)}
            className="min-w-0 rounded-[4px] text-start font-[600] text-foreground text-ui after:absolute after:inset-0 after:content-['']"
          >
            {doc.title}
          </button>
          {doc.origin === "inherited" ? <StatusBadge tone="demo">From demo</StatusBadge> : null}
        </div>
        <Meta
          groups={[
            [
              <span key="source">{sourceLabel(brand, doc)}</span>,
              <Status key="status" doc={doc} />,
            ],
            [
              <span key="chunks">
                {ready || doc.chunkCount > 0 ? (
                  chunksText(doc.chunkCount, brand.locale)
                ) : (
                  <>
                    <span aria-hidden="true">—</span>
                    <span className="sr-only">chunks not ready</span>
                  </>
                )}
              </span>,
              <span key="size">{kilobytes(doc.bytes, brand.locale)}</span>,
              <time
                key="updated"
                dateTime={doc.updatedAt}
                title={absoluteTime(brand.locale, doc.updatedAt)}
              >
                Updated {relativeTime(brand.locale, doc.updatedAt, now)}
              </time>,
            ],
          ]}
        />
      </div>
    </li>
  );
}

/** The skeleton: the rows' own geometry, so the loaded list doesn't move anything. */
export function DocumentListSkeleton({ rows = 8 }: { rows?: number }) {
  return (
    <div
      aria-hidden="true"
      data-slot="document-list-skeleton"
      className="card divide-y divide-border p-0"
    >
      {Array.from({ length: rows }, (_, n) => n).map((n) => (
        <div key={n} className="flex items-start gap-3 px-4 py-3.5">
          <Skeleton className="mt-0.5 size-9 shrink-0 rounded-control" />
          <div className="grid flex-1 gap-1">
            <div className="flex h-[1lh] items-center text-ui">
              <Skeleton className="h-4 w-1/3" />
            </div>
            <div className="flex h-[1lh] items-center text-small">
              <Skeleton className="h-3 w-2/3" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

export function DocumentListEmpty({ onNew, canAdd }: { onNew: () => void; canAdd: boolean }) {
  return (
    <div
      data-slot="documents-empty"
      className="card grid justify-items-center gap-2 px-6 py-12 text-center"
    >
      <p className="m-0 font-[620] text-[1.375rem] text-foreground leading-snug">
        No documents yet
      </p>
      <p className="m-0 max-w-[48ch] text-muted-foreground text-ui">
        Add one with New document, or choose a Markdown or text file. The assistant answers from
        what you add here.
      </p>
      {canAdd ? (
        <Button variant="smoked" size="sm" onClick={onNew}>
          New document
        </Button>
      ) : null}
    </div>
  );
}

export function DocumentListError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const offline = error instanceof ApiError && error.code === "NETWORK";
  return (
    <div
      role="alert"
      data-slot="documents-error"
      className="card grid justify-items-center gap-2 px-6 py-12 text-center"
    >
      <p className="m-0 font-[620] text-[1.375rem] text-foreground leading-snug">
        We couldn't load your documents
      </p>
      <p className="m-0 text-muted-foreground text-ui">
        {offline ? "Check your connection and try again." : "Try again in a moment."}
      </p>
      <Button variant="smoked" size="sm" onClick={onRetry}>
        Try again
      </Button>
    </div>
  );
}
