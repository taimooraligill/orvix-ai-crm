import { leadName, sourceLabel, stageLabel } from "../pipeline/format";
import type { OrvixBrand } from "../shell/brand-types";
import { term } from "../shell/brands";
import type { RemoteToast } from "./processor";
import type { RealtimeStatus } from "./socket";

/**
 * Words for the live workspace (design-system §11 "Pipeline", §12): in the brand's vocabulary, no
 * brand literals. Pure, so node tests pin them.
 */

const lower = (brand: OrvixBrand, text: string) => text.toLocaleLowerCase(brand.locale);

/** A remote change's toast: who, and what happened. */
export function remoteToastText(
  brand: OrvixBrand,
  toast: RemoteToast,
): { title: string; description: string } {
  const name = leadName(brand, toast.lead);
  if (toast.kind === "booking") {
    return {
      title: `${term(brand, "booking", 1)} booked for ${name}`,
      description: toast.booking.label,
    };
  }
  return {
    title: `New ${lower(brand, term(brand, "lead", 1))}: ${name}`,
    description: toast.lead.intent ?? sourceLabel(toast.lead.source),
  };
}

/** The connection capsule's text (ADR-0019 §14). */
export function liveStatusLabel(status: RealtimeStatus): string {
  return status === "reconnecting" ? "Reconnecting…" : "Live";
}

/** What a screen reader hears when the connection changes after the first connect. */
export function liveStatusAnnouncement(status: RealtimeStatus): string {
  return status === "reconnecting"
    ? "Live updates paused. Reconnecting…"
    : "Live updates are back on.";
}

/**
 * The Pipeline rail badge (D4): the clients in the first stage, "50+" at the page limit; in words
 * for screen readers and the collapsed rail's tooltip.
 */
export function pipelineBadge(
  brand: OrvixBrand,
  firstPage: { items: readonly unknown[]; nextCursor: string | null } | undefined,
): { count: string; label: string } | undefined {
  if (firstPage === undefined) return undefined;
  const count = `${firstPage.items.length}${firstPage.nextCursor === null ? "" : "+"}`;
  const more = firstPage.nextCursor === null ? "" : " or more";
  return { count, label: `${firstPage.items.length}${more} in ${stageLabel(brand, "new")}` };
}
