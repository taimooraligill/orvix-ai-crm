import type { CatalogCard, Citation, SlotOffer } from "@orvix-ai-crm/contracts";
import type { ChatMessage } from "./types";

/**
 * Server-verified approval data (ADR-0014 D3, ADR-0018 D3). An approval card shows only a slot
 * the server offered in this conversation (a `check_availability` output or `slot_taken`
 * alternatives) with the same token, and only a listing from a `search_catalog` output. Text from
 * the model is never displayed as the slot or the listing. With no match, Approve is disabled.
 */

/** Every slot the server offered in the conversation, latest last. */
export function offeredSlots(messages: readonly ChatMessage[]): SlotOffer[] {
  const offers: SlotOffer[] = [];
  for (const message of messages) {
    for (const part of message.parts) {
      if (part.type === "tool-check_availability" && part.output?.status === "ok") {
        offers.push(...part.output.slots);
      }
      if (part.type === "tool-book_appointment" && part.output?.status === "slot_taken") {
        offers.push(...part.output.alternatives);
      }
    }
  }
  return offers;
}

/** Every listing the server returned from `search_catalog`, by citation handle. */
export function searchedListings(messages: readonly ChatMessage[]): Map<string, CatalogCard> {
  const listings = new Map<string, CatalogCard>();
  for (const message of messages) {
    for (const part of message.parts) {
      if (part.type === "tool-search_catalog" && part.output !== undefined) {
        for (const item of part.output.items) listings.set(item.handle, item.card);
      }
    }
  }
  return listings;
}

export type ApprovalProblem = "slot" | "listing" | null;

export interface VerifiedApproval {
  slot: SlotOffer | null;
  listing: CatalogCard | null;
  /** What couldn't be verified; Approve stays disabled while this isn't `null`. */
  problem: ApprovalProblem;
}

/**
 * Resolves a requested booking against what the server sent. `listingId` (REST path) or
 * `itemRef` (a model's `book_appointment` call) must match a searched listing when given.
 */
export function verifyApproval(
  request: { slotToken: string; listingId?: string | null; itemRef?: string | null },
  messages: readonly ChatMessage[],
  extraOffers: readonly SlotOffer[] = [],
): VerifiedApproval {
  const slot =
    [...offeredSlots(messages), ...extraOffers].find((s) => s.slotToken === request.slotToken) ??
    null;
  const listings = searchedListings(messages);
  let listing: CatalogCard | null = null;
  let listingOk = true;
  if (request.itemRef) {
    listing = listings.get(request.itemRef) ?? null;
    listingOk = listing !== null;
  } else if (request.listingId) {
    listing = [...listings.values()].find((card) => card.id === request.listingId) ?? null;
    listingOk = listing !== null;
  }
  const problem: ApprovalProblem = slot === null ? "slot" : listingOk ? null : "listing";
  return { slot, listing, problem };
}

/**
 * The listing a picker's showing is about by default: the first listing cited in the same
 * assistant message (citations are validated by the server), if it was a search result.
 */
export function defaultListingId(
  message: ChatMessage,
  listings: ReadonlyMap<string, CatalogCard>,
): string | null {
  const ids = new Set([...listings.values()].map((card) => card.id));
  for (const part of message.parts) {
    if (part.type !== "data-citations") continue;
    const hit = part.data.items.find(
      (c: Citation) => c.target.kind === "catalogItem" && ids.has(c.target.catalogItemId),
    );
    if (hit?.target.kind === "catalogItem") return hit.target.catalogItemId;
  }
  return null;
}
