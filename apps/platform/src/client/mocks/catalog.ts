import type {
  CatalogCard,
  CatalogFilterValue,
  CatalogItem,
  CatalogSearchRequest,
} from "@orvix-ai-crm/contracts";
import type { MockStore } from "./store";

/**
 * Catalog search for the mocks (ADR-0015): one ranking behind `POST /api/catalog/search` and the
 * scripted agent's `search_catalog`, so the chat shows the same listings the REST search would.
 * Keyword matches first, then featured listings, then the newest. The real search (SQL filters
 * plus hybrid retrieval) is 2.6 and 3.3.
 */

/** A catalog item as a card (search results, the chat's property cards). */
export function catalogCard(item: CatalogItem): CatalogCard {
  return {
    id: item.id,
    origin: item.origin,
    title: item.title,
    subtitle: item.subtitle,
    category: item.category,
    priceCents: item.priceCents,
    priceInterval: item.priceInterval,
    currency: item.currency,
    summary: item.summary,
    highlights: item.highlights.slice(0, 3),
    locationLabel: item.location?.label ?? null,
    coverImage: item.media.images[0] ?? null,
    imageCount: item.media.images.length,
    hasVideo: item.media.video !== null,
    attributes: item.attributes,
    active: item.active,
  };
}

export function matchesFilter(value: unknown, filter: CatalogFilterValue): boolean {
  if ("equals" in filter) return value === filter.equals;
  if ("anyOf" in filter) {
    const values = Array.isArray(value) ? value : [value];
    return values.some((v) => filter.anyOf.includes(String(v)));
  }
  if (typeof value !== "number") return false;
  return (
    (filter.min === null || value >= filter.min) && (filter.max === null || value <= filter.max)
  );
}

export type CatalogQuery = Omit<CatalogSearchRequest, "cursor" | "limit">;

/** Matching rows in result order (filters already validated against the vertical's fields). */
export function rankCatalog(store: MockStore, body: CatalogQuery): CatalogItem[] {
  const terms = body.query?.toLowerCase().split(/\s+/).filter(Boolean) ?? [];
  const score = (item: CatalogItem) => {
    const haystack = [
      item.title,
      item.subtitle,
      item.summary,
      item.description,
      item.location?.label,
      ...item.highlights,
    ]
      .join(" ")
      .toLowerCase();
    return terms.filter((term) => haystack.includes(term)).length;
  };
  const featured = new Set(store.seed.featured);
  const rows = [...store.catalog.values()]
    .filter((item) => body.includeInactive || item.active)
    .filter((item) => body.category === null || item.category === body.category)
    .filter((item) => body.priceInterval === null || item.priceInterval === body.priceInterval)
    .filter((item) => body.price === null || matchesFilter(item.priceCents, body.price))
    .filter((item) =>
      Object.entries(body.filters).every(([key, f]) => matchesFilter(item.attributes[key], f)),
    )
    .filter((item) => terms.length === 0 || score(item) > 0);
  const newest = (a: CatalogItem, b: CatalogItem) => b.createdAt.localeCompare(a.createdAt);
  return rows.sort((a, b) => {
    if (body.sort === "price_asc") return a.priceCents - b.priceCents;
    if (body.sort === "price_desc") return b.priceCents - a.priceCents;
    if (body.sort === "newest") return newest(a, b);
    return (
      score(b) - score(a) || Number(featured.has(b.id)) - Number(featured.has(a.id)) || newest(a, b)
    );
  });
}
