import { Button } from "@orvix-ai-crm/ui";
import CircleAlert from "lucide-react/icons/circle-alert";
import Inbox from "lucide-react/icons/inbox";
import SearchX from "lucide-react/icons/search-x";
import { ApiError } from "../api/client";
import type { OrvixBrand } from "../shell/brand-types";
import { leadNoun } from "./format";

/**
 * The pipeline's whole-view states (design-system §11 "Pipeline"): no clients at all, none matching
 * the filters, and a list that failed to load (with Retry). Plain words, one action each, no glow.
 */

function Panel({
  icon,
  title,
  body,
  children,
  role,
}: {
  icon: React.ReactNode;
  title: string;
  body: string;
  children?: React.ReactNode;
  role?: "alert";
}) {
  return (
    <div
      role={role}
      data-slot="pipeline-state"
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

export function ListEmpty({
  brand,
  filtered,
  onClearFilters,
  onAskAssistant,
}: {
  brand: OrvixBrand;
  filtered: boolean;
  onClearFilters: () => void;
  onAskAssistant?: () => void;
}) {
  const noun = leadNoun(brand);
  return filtered ? (
    <Panel
      icon={<SearchX aria-hidden="true" />}
      title={`No ${noun} match these filters`}
      body="Try another search, or clear the filters to see everyone again."
    >
      <Button variant="smoked" size="sm" onClick={onClearFilters}>
        Clear filters
      </Button>
    </Panel>
  ) : (
    <Panel
      icon={<Inbox aria-hidden="true" />}
      title={`No ${noun} yet`}
      body={`${noun.charAt(0).toLocaleUpperCase(brand.locale)}${noun.slice(1)} appear here when the assistant qualifies a visitor or a visitor books a time.`}
    >
      {onAskAssistant ? (
        <Button variant="smoked" size="sm" onClick={onAskAssistant}>
          Ask the assistant
        </Button>
      ) : null}
    </Panel>
  );
}

export function ListError({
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
      title={`We couldn't load your ${leadNoun(brand)}`}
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
