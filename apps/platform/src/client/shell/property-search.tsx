import type { CatalogCard } from "@orvix-ai-crm/contracts";
import { LIMITS } from "@orvix-ai-crm/contracts/values";
import type { CommandEntry } from "@orvix-ai-crm/ui";
import House from "lucide-react/icons/house";
import { shouldRetry } from "../api/client";
import type { CatalogEnv } from "../catalog/api";
import { cardPrice } from "../catalog/format";
import type { OrvixBrand } from "./brand-types";
import { term } from "./brands";
import type { DelayedDeletes } from "./delayed-delete";

/**
 * Property search in the command menu (1.10a, ADR-0020 D8, ADR-0017 "Revision 1.10" §2): the parts
 * without React state, so node tests pin them. `POST /api/catalog/search` with the query, inactive
 * listings included, the server's best match first, top 5; rows being deleted are left out.
 */

export const PROPERTY_SEARCH_LIMIT = 5;
export const PROPERTY_PREFIX = "property:";

export function propertySearchQuery(env: CatalogEnv, q: string, deletes: DelayedDeletes) {
  return {
    queryKey: ["catalog", "search", q] as const,
    queryFn: async ({ signal }: { signal: AbortSignal }) =>
      (
        await env.api.search(
          {
            query: q,
            category: null,
            priceInterval: null,
            price: null,
            filters: {},
            sort: "relevance",
            includeInactive: true,
            cursor: null,
            limit: Math.min(LIMITS.pageSize, PROPERTY_SEARCH_LIMIT + 3),
          },
          signal,
        )
      ).items,
    select: (items: CatalogCard[]) => deletes.without(items).slice(0, PROPERTY_SEARCH_LIMIT),
    staleTime: 30_000,
    retry: shouldRetry,
  };
}

/** A found property as a command: its title, and its price as the hint. */
export function propertyCommand(brand: OrvixBrand, card: CatalogCard): CommandEntry {
  return {
    id: `${PROPERTY_PREFIX}${card.id}`,
    label: card.title,
    group: term(brand, "catalogItem"),
    icon: <House />,
    hint: cardPrice(card, brand.locale),
  };
}
