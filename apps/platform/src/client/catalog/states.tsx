import { Button } from "@orvix-ai-crm/ui";
import CircleAlert from "lucide-react/icons/circle-alert";
import House from "lucide-react/icons/house";
import SearchX from "lucide-react/icons/search-x";
import type { ReactNode } from "react";
import { ApiError } from "../api/client";
import type { OrvixBrand } from "../shell/brand-types";
import { noun } from "./format";

/**
 * The catalog's whole-view states (design-system §11 "Catalog"): nothing listed, nothing matching
 * the filters, and a list that failed to load (with Try again). Plain words, one action each.
 */

function Panel({
  icon,
  title,
  body,
  children,
  role,
}: {
  icon: ReactNode;
  title: string;
  body: string;
  children?: ReactNode;
  role?: "alert";
}) {
  return (
    <div
      role={role}
      data-slot="catalog-state"
      className="card grid justify-items-center gap-3 px-6 py-12 text-center"
    >
      <span className="grid size-11 place-items-center rounded-capsule bg-soft text-soft-foreground [&_svg]:size-5">
        {icon}
      </span>
      <h2 className="m-0 font-[620] text-[1.375rem] text-foreground leading-snug">{title}</h2>
      <p className="m-0 max-w-[48ch] text-muted-foreground text-ui">{body}</p>
      {children}
    </div>
  );
}

export function CatalogEmpty({
  brand,
  filtered,
  onClearFilters,
  onNew,
}: {
  brand: OrvixBrand;
  filtered: boolean;
  onClearFilters: () => void;
  onNew: () => void;
}) {
  const many = noun(brand);
  return filtered ? (
    <Panel
      icon={<SearchX aria-hidden="true" />}
      title={`No ${many} match these filters`}
      body="Try another search, or clear the filters to see every listing again."
    >
      <Button variant="smoked" size="sm" onClick={onClearFilters}>
        Clear filters
      </Button>
    </Panel>
  ) : (
    <Panel
      icon={<House aria-hidden="true" />}
      title={`No ${many} yet`}
      body={`Add your first ${noun(brand, 1)}, and the assistant can answer questions about it.`}
    >
      <Button variant="smoked" size="sm" onClick={onNew} data-new-item="">
        New {noun(brand, 1)}
      </Button>
    </Panel>
  );
}

export function CatalogError({
  brand,
  error,
  onRetry,
}: {
  brand: OrvixBrand;
  error: unknown;
  onRetry: () => void;
}) {
  const offline = error instanceof ApiError && error.code === "NETWORK";
  return (
    <Panel
      role="alert"
      icon={<CircleAlert aria-hidden="true" />}
      title={`We couldn't load your ${noun(brand)}`}
      body={
        offline
          ? "Check your connection, then try again."
          : "Something went wrong on our side. Try again in a moment."
      }
    >
      <Button variant="smoked" size="sm" onClick={onRetry}>
        Try again
      </Button>
    </Panel>
  );
}
