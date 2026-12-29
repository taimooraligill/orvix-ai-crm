import { PageHeader, StatusBadge } from "@orvix-ai-crm/ui";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useDocumentTitle } from "./hooks";
import { type NavId, navEntry } from "./nav";
import { useWorkspace } from "./workspace";

/**
 * The page header of a workspace page: breadcrumb, `<h1>`, description, the Demo chip and the
 * page's actions. `status` follows the chip (the pipeline's "Live" capsule, 1.9b).
 */
export function WorkspaceHeader({
  id,
  actions,
  status,
}: {
  id: NavId;
  actions?: ReactNode;
  status?: ReactNode;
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
          {status}
        </>
      }
      actions={actions}
    />
  );
}
