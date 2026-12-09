import type {
  LeadCard,
  LeadDetail,
  LeadListQuery,
  LeadListResponse,
  Transcript,
} from "@orvix-ai-crm/contracts";
import { createContext, useContext } from "react";
import { apiGet } from "../api/client";
import { apiSend } from "../api/send";
import type { LeadStage } from "./search";

/**
 * The pipeline's data access (ADR-0019): the HTTP API (MSW until 2.11) in the app, a fixed store
 * on the state pages. The clock comes with it, so relative times on the state pages render at the
 * fixed instant their data was made at. Contracts are types only (ADR-0014 U2).
 */
export interface PipelineApi {
  listLeads(query: LeadListQuery, signal?: AbortSignal): Promise<LeadListResponse>;
  getLead(id: string, signal?: AbortSignal): Promise<LeadDetail>;
  getTranscript(id: string, signal?: AbortSignal): Promise<Transcript>;
  moveLead(id: string, stage: LeadStage): Promise<LeadCard>;
}

export interface PipelineEnv {
  api: PipelineApi;
  now: () => number;
}

function queryString(query: LeadListQuery): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined) params.set(key, String(value));
  }
  const text = params.toString();
  return text ? `?${text}` : "";
}

export const httpPipelineApi: PipelineApi = {
  listLeads: (query, signal) => apiGet(`/api/leads${queryString(query)}`, signal),
  getLead: (id, signal) => apiGet(`/api/leads/${encodeURIComponent(id)}`, signal),
  getTranscript: (id, signal) => apiGet(`/api/conversations/${encodeURIComponent(id)}`, signal),
  moveLead: (id, stage) => apiSend("PATCH", `/api/leads/${encodeURIComponent(id)}`, { stage }),
};

const PipelineEnvContext = createContext<PipelineEnv>({ api: httpPipelineApi, now: Date.now });

export const PipelineEnvProvider = PipelineEnvContext.Provider;
export const usePipelineEnv = (): PipelineEnv => useContext(PipelineEnvContext);
