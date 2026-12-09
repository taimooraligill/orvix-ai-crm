import type { LeadCard } from "@orvix-ai-crm/contracts";
import type { LeadSort } from "./search";

/**
 * The orders of `GET /api/leads` (`LEAD_SORTS`, ADR-0014 "Revision 1.9"), each with a fixed
 * direction. One comparator serves the mocks (the server's order until 2.11's SQL) and the board's
 * optimistic inserts (ADR-0019 D7), so a moved card lands where the next fetch will put it. Ties
 * fall back to the last update (newest first), then the ID, so pages never repeat or skip a row.
 */

export type { LeadSort };

type Comparable = Pick<LeadCard, "id" | "name" | "score" | "updatedAt" | "nextBooking">;

const byRecent = (a: Comparable, b: Comparable) =>
  b.updatedAt.localeCompare(a.updatedAt) || a.id.localeCompare(b.id);

/** Missing values sort last in every order. */
function nullsLast<T>(a: T | null, b: T | null, compare: (x: T, y: T) => number): number {
  if (a === null || b === null) return a === b ? 0 : a === null ? 1 : -1;
  return compare(a, b);
}

export function compareLeads(
  sort: LeadSort,
  collator: Intl.Collator,
): (a: Comparable, b: Comparable) => number {
  switch (sort) {
    case "score":
      return (a, b) => nullsLast(a.score, b.score, (x, y) => y - x) || byRecent(a, b);
    case "name":
      return (a, b) =>
        nullsLast(a.name, b.name, (x, y) => collator.compare(x, y)) || byRecent(a, b);
    case "next_showing":
      return (a, b) =>
        nullsLast(a.nextBooking?.start ?? null, b.nextBooking?.start ?? null, (x, y) =>
          x.localeCompare(y),
        ) || byRecent(a, b);
    default:
      return byRecent;
  }
}

/** The collator every name sort uses: case- and accent-insensitive in the brand's locale. */
export function nameCollator(locale: string): Intl.Collator {
  return new Intl.Collator(locale, { sensitivity: "base", numeric: true });
}
