import type { InsightsWindow } from "@orvix-ai-crm/contracts";
import { keepPreviousData, queryOptions } from "@tanstack/react-query";
import { shouldRetry } from "../api/client";
import type { InsightsApi } from "./api";

/**
 * TanStack Query keys and queries for Insights (ADR-0022). A change of window keeps the old numbers,
 * dimmed, until the new ones are here; every label comes from the data's own window, so none can
 * stand over another window's numbers.
 */
export const insightsKeys = {
  all: ["insights"] as const,
  summary: (window: InsightsWindow) => ["insights", "summary", window] as const,
  testRuns: () => ["insights", "test-runs"] as const,
};

export function summaryQuery(api: InsightsApi, window: InsightsWindow) {
  return queryOptions({
    queryKey: insightsKeys.summary(window),
    queryFn: ({ signal }) => api.summary(window, signal),
    placeholderData: keepPreviousData,
    staleTime: 60_000,
    retry: shouldRetry,
  });
}

export function testRunsQuery(api: InsightsApi) {
  return queryOptions({
    queryKey: insightsKeys.testRuns(),
    queryFn: ({ signal }) => api.testRuns(signal),
    staleTime: 60_000,
    retry: shouldRetry,
  });
}
