import type { LeadCard, LeadDetail, LeadListResponse } from "@orvix-ai-crm/contracts";
import { compareLeads, nameCollator } from "./order";
import type { LeadSort, LeadSource, LeadStage, LeadUrgency } from "./search";

/**
 * Optimistic moves over cached lists (ADR-0019 D7), pure so they can be property-tested. Each list
 * is an infinite query of `GET /api/leads` pages under a known filter. A changed card leaves every
 * list it no longer matches and enters each list it now matches, at the place its sort gives it —
 * unless that place lies beyond the loaded pages (the next page will bring it).
 */

/** The filter a cached list was fetched with (its query key). */
export interface ListFilter {
  stage?: LeadStage;
  q?: string;
  urgency?: LeadUrgency;
  source?: LeadSource;
  sort?: LeadSort;
}

export interface Pages {
  pages: LeadListResponse[];
  pageParams: unknown[];
}

/** The server's list predicate (`GET /api/leads`), so the cache agrees with the next fetch. */
export function matchesFilter(card: LeadCard, filter: ListFilter): boolean {
  if (filter.stage !== undefined && card.stage !== filter.stage) return false;
  if (filter.urgency !== undefined && card.urgency !== filter.urgency) return false;
  if (filter.source !== undefined && card.source !== filter.source) return false;
  if (filter.q !== undefined) {
    const q = filter.q.toLowerCase();
    return [card.name, card.email, card.intent].some((field) => field?.toLowerCase().includes(q));
  }
  return true;
}

/** `data` with `card` removed, then inserted where `filter` and its sort place it. */
export function applyCard(data: Pages, filter: ListFilter, card: LeadCard, locale: string): Pages {
  const pages = data.pages.map((page) => ({
    ...page,
    items: page.items.filter((item) => item.id !== card.id),
  }));
  if (matchesFilter(card, filter)) {
    const compare = compareLeads(filter.sort ?? "recent", nameCollator(locale));
    let placed = false;
    for (const page of pages) {
      const at = page.items.findIndex((item) => compare(card, item) < 0);
      if (at !== -1) {
        page.items = [...page.items.slice(0, at), card, ...page.items.slice(at)];
        placed = true;
        break;
      }
    }
    const last = pages.at(-1);
    // After every loaded item: append only when no further page exists.
    if (!placed && last !== undefined && last.nextCursor === null) {
      last.items = [...last.items, card];
    }
  }
  return { ...data, pages };
}

/** Every card in a cached list, in order. */
export const itemsOf = (data: Pages | undefined): LeadCard[] =>
  data?.pages.flatMap((page) => page.items) ?? [];

/** The card with `id` in any of the given lists. */
export function findCard(lists: readonly (Pages | undefined)[], id: string): LeadCard | undefined {
  for (const list of lists) {
    const found = itemsOf(list).find((item) => item.id === id);
    if (found) return found;
  }
  return undefined;
}

/** A drawer's lead as a list card: its next upcoming confirmed booking, the rest as stored. */
export function cardOfDetail(detail: LeadDetail, now: number): LeadCard {
  const { qualification: _q, conversationId: _c, bookings, ...fields } = detail;
  const next = bookings
    .filter((b) => b.status === "confirmed" && Date.parse(b.start) > now)
    .sort((a, b) => a.start.localeCompare(b.start))[0];
  return {
    ...fields,
    nextBooking: next === undefined ? null : { id: next.id, start: next.start, label: next.label },
  };
}
