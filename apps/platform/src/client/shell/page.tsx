import { PageHeader, Skeleton, StatusBadge } from "@orvix-ai-crm/ui";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useDocumentTitle } from "./hooks";
import { type NavId, navEntry } from "./nav";
import { useWorkspace } from "./workspace";

/**
 * A workspace page: title, breadcrumb and description from the nav registry, the Demo chip, and a
 * body. Until 1.10–1.12 fill them, bodies are layout previews, labelled as such (no invented data).
 */
export function WorkspacePage({ id, children }: { id: NavId; children: ReactNode }) {
  return (
    <div className="grid gap-6">
      <WorkspaceHeader id={id} preview />
      {children}
    </div>
  );
}

/**
 * The page header of a workspace page: breadcrumb, `<h1>`, description, the Demo chip and the
 * page's actions. `preview` adds the "Layout preview" chip for pages still awaiting their step;
 * `status` follows the chips (the pipeline's "Live" capsule, 1.9b).
 */
export function WorkspaceHeader({
  id,
  actions,
  status,
  preview = false,
}: {
  id: NavId;
  actions?: ReactNode;
  status?: ReactNode;
  preview?: boolean;
}) {
  const { brand } = useWorkspace();
  const entry = navEntry(id);
  const title = entry.label(brand);
  useDocumentTitle(`${title} · ${brand.name}`);
  return (
    <PageHeader
      title={title}
      crumbs={[
        <Link key="workspace" to="/app" className="hit-area rounded-[4px] hover:text-foreground">
          {brand.name}
        </Link>,
        title,
      ]}
      description={entry.description(brand)}
      meta={
        <>
          <StatusBadge tone="demo">Demo</StatusBadge>
          {preview ? <StatusBadge tone="neutral">Layout preview</StatusBadge> : null}
          {status}
        </>
      }
      actions={actions}
    />
  );
}

const range = (n: number) => Array.from({ length: n }, (_, i) => i);

export function CatalogPreview() {
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {range(9).map((n) => (
        <div key={n} className="card grid gap-3 overflow-hidden p-0">
          <Skeleton className="aspect-[3/2] w-full rounded-none" />
          <div className="grid gap-2 px-4 pb-4">
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-3 w-1/2" />
            <Skeleton className="h-3 w-5/6" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function KnowledgePreview() {
  return (
    <div className="card divide-y divide-border p-0">
      {range(8).map((n) => (
        <div key={n} className="flex items-center gap-4 px-4 py-3.5">
          <Skeleton className="size-9 shrink-0 rounded-control" />
          <div className="grid flex-1 gap-2">
            <Skeleton className="h-4 w-1/3" />
            <Skeleton className="h-3 w-2/3" />
          </div>
          <Skeleton className="hidden h-6 w-20 rounded-capsule sm:block" />
        </div>
      ))}
    </div>
  );
}

export function CalendarPreview() {
  return (
    <>
      <div className="card hidden grid-cols-7 gap-px overflow-hidden p-0 md:grid">
        {range(7).map((d) => (
          <div key={d} className="grid content-start gap-2 p-3">
            <Skeleton className="h-3 w-10" />
            {range(2 + (d % 3)).map((n) => (
              <Skeleton key={n} className="h-14 w-full" />
            ))}
          </div>
        ))}
      </div>
      <div className="grid gap-3 md:hidden">
        {range(5).map((n) => (
          <div key={n} className="card flex items-center gap-3 p-4">
            <Skeleton className="h-10 w-12 shrink-0" />
            <div className="grid flex-1 gap-2">
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="h-3 w-1/3" />
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

export function InsightsPreview() {
  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        {range(4).map((n) => (
          <div key={n} className="card grid gap-3 p-4">
            <Skeleton className="h-3 w-1/2" />
            <Skeleton className="h-7 w-2/3" />
            <Skeleton className="h-8 w-full" />
          </div>
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        {range(2).map((n) => (
          <div key={n} className="card grid gap-3 p-4">
            <Skeleton className="h-4 w-1/3" />
            <Skeleton className="h-48 w-full" />
          </div>
        ))}
      </div>
    </div>
  );
}
