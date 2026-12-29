/**
 * `/app/insights`'s search params (1.12; ADR-0022 §21), validated by hand (no Zod). The route tree
 * keeps this parser in the first load, so it stays tiny and imports nothing:
 *
 * - `window`: `30d` (absent: 7 days). Anything else is dropped, `7d` included, so one page has one
 *   link.
 */
export interface InsightsSearch {
  window?: "30d";
}

export function parseInsightsSearch(raw: Record<string, unknown>): InsightsSearch {
  return raw.window === "30d" ? { window: "30d" } : {};
}
