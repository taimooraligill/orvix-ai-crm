import registry from "virtual:orvix-brands";
import {
  AmbientLight,
  BrandScope,
  buttonVariants,
  PageHeader,
  StatusBadge,
  Toaster,
  ToastProvider,
  TooltipProvider,
} from "@orvix-ai-crm/ui";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { type ReactNode, useEffect, useMemo } from "react";
import type { OrvixBrand } from "../shell/brand-types";
import { brandByKey } from "../shell/brands";
import { PHONE_TOP_BAR, WORKSPACE_MAIN, WORKSPACE_RAIL, WORKSPACE_ROW } from "../shell/frame";
import { MEDIA, useMediaQuery } from "../shell/hooks";
import { type NavId, navEntry } from "../shell/nav";
import { useToastArea } from "../shell/toast-area";
import { UnsavedGuardProvider, useNoGuard } from "../shell/unsaved";
import type { GalleryEntry, Look } from "./gallery";
import { PreviewBar } from "./preview-bar";
import { drawn, watchQueries } from "./ready";

/**
 * What every state page shares (ADR-0023): the preview header, the brand's scope, the providers and
 * the live page's column. The side bar and the phone's top bar leave their room empty, so a change
 * to them changes no state's picture.
 */

export const VERTICAL = "real-estate";

export interface StateProps {
  entry: GalleryEntry;
  look: Look;
}

/** The demo's brand; `site: "business"` turns it into a client's own site (ADR-0023). */
export function previewBrand(site: "demo" | "business" = "demo"): OrvixBrand {
  const brand = brandByKey(registry, VERTICAL);
  if (!brand) throw new Error(`Preview: no brand called ${VERTICAL}.`);
  return site === "demo" ? brand : { ...brand, site, sampleContact: null };
}

/** Names the document and reports what was drawn, for the ready mark. */
export function useDrawn(entry: GalleryEntry): void {
  useEffect(() => {
    document.title = `${entry.title} · ${entry.page} · preview`;
    drawn(entry.key);
  }, [entry]);
}

/** A query client that keeps what a state's own API gave it. The pages' own queries still try twice. */
export function useStateQueries(): QueryClient {
  const client = useMemo(
    () => new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } }),
    [],
  );
  useEffect(() => watchQueries(client), [client]);
  return client;
}

/** The page's background and header; `children` is what the picture is of. */
export function StateCanvas({ entry, look, children }: StateProps & { children: ReactNode }) {
  useDrawn(entry);
  return (
    <div data-orvix-preview="" className="relative isolate min-h-dvh bg-canvas text-foreground">
      <AmbientLight aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10" />
      {look.bar ? <PreviewBar entry={entry} look={look} /> : null}
      {children}
    </div>
  );
}

/** The workspace's row with its column; `panel` stands where the assistant's panel does. */
export function WorkspaceColumn({
  look,
  panel,
  maxWidth,
  children,
}: {
  look: Look;
  panel?: ReactNode;
  /** A narrower page than the window gives, in px. */
  maxWidth?: number;
  children: ReactNode;
}) {
  const hasRail = useMediaQuery(MEDIA.rail);
  const desktop = useMediaQuery(MEDIA.desktop);
  return (
    <BrandScope preset={VERTICAL} dir={look.dir} className="relative isolate">
      <div className={WORKSPACE_ROW}>
        {hasRail ? (
          <div
            aria-hidden="true"
            data-slot="rail-room"
            data-collapsed={desktop ? undefined : ""}
            className={`rail invisible ${WORKSPACE_RAIL}`}
          />
        ) : null}
        {panel}
        <main
          id="main"
          data-view=""
          className={WORKSPACE_MAIN}
          style={maxWidth === undefined ? undefined : { maxWidth }}
        >
          {hasRail ? null : (
            <div aria-hidden="true" data-slot="top-bar-room" className={PHONE_TOP_BAR}>
              {/* As high as the live bar: its buttons grow on a touch screen. */}
              <span className={buttonVariants({ size: "icon", className: "invisible" })} />
            </div>
          )}
          {children}
        </main>
      </div>
    </BrandScope>
  );
}

/** A state of a workspace page: the providers, the column and the toasts. */
export function WorkspaceState({
  client,
  maxWidth,
  aside,
  children,
  ...state
}: StateProps & {
  client: QueryClient;
  maxWidth?: number;
  /** Rendered beside the page: a toast already there, the command menu. */
  aside?: ReactNode;
  children: ReactNode;
}) {
  // Toasts keep clear of an open sheet's footer here too, by the workspace's own rule.
  const toastArea = useToastArea(false, false);
  return (
    <StateCanvas {...state}>
      <QueryClientProvider client={client}>
        <UnsavedGuardProvider value={useNoGuard}>
          <TooltipProvider>
            <ToastProvider>
              <WorkspaceColumn look={state.look} maxWidth={maxWidth}>
                {children}
              </WorkspaceColumn>
              {aside}
              <Toaster style={toastArea} />
            </ToastProvider>
          </TooltipProvider>
        </UnsavedGuardProvider>
      </QueryClientProvider>
    </StateCanvas>
  );
}

/** The live page's header, without its links. */
export function StateHeader({
  id,
  brand,
  meta,
  actions,
}: {
  id: NavId;
  brand: OrvixBrand;
  meta?: ReactNode;
  actions?: ReactNode;
}) {
  const nav = navEntry(id);
  const title = nav.label(brand);
  return (
    <PageHeader
      title={title}
      crumbs={[brand.name, title]}
      description={nav.description(brand)}
      meta={
        <>
          <StatusBadge tone="demo">Demo</StatusBadge>
          {meta}
        </>
      }
      actions={actions}
    />
  );
}
