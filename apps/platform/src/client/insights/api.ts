import type { EvalRunsResponse, InsightsSummary, InsightsWindow } from "@orvix-ai-crm/contracts";
import { createContext, useContext } from "react";
import { apiGet } from "../api/client";

/**
 * The Insights page's data access (ADR-0022): the HTTP API (MSW until 3.11) in the app, a fixed
 * store on the state pages. Two requests that are late, empty or fail apart. Contracts are types only
 * (ADR-0014 U2).
 */
export interface InsightsApi {
  summary(window: InsightsWindow, signal?: AbortSignal): Promise<InsightsSummary>;
  testRuns(signal?: AbortSignal): Promise<EvalRunsResponse>;
}

export const httpInsightsApi: InsightsApi = {
  summary: (window, signal) => apiGet(`/api/insights?window=${window}`, signal),
  testRuns: (signal) => apiGet("/api/evals/runs", signal),
};

const InsightsApiContext = createContext<InsightsApi>(httpInsightsApi);

export const InsightsApiProvider = InsightsApiContext.Provider;
export const useInsightsApi = (): InsightsApi => useContext(InsightsApiContext);
