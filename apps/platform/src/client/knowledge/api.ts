import type {
  DocumentCreateRequest,
  DocumentDetail,
  DocumentListResponse,
  DocumentPatchRequest,
} from "@orvix-ai-crm/contracts";
import { createContext, useContext } from "react";
import { apiGet } from "../api/client";
import { apiSend } from "../api/send";

/**
 * The knowledge base's data access (ADR-0020 D10–D12): the HTTP API (MSW until 2.11) in the app, a
 * fixed store on the state pages, with the clock. Contracts are types only (ADR-0014 U2).
 */
export interface KnowledgeApi {
  list(cursor: string | null, signal?: AbortSignal): Promise<DocumentListResponse>;
  get(id: string, signal?: AbortSignal): Promise<DocumentDetail>;
  create(body: DocumentCreateRequest): Promise<DocumentDetail>;
  update(id: string, patch: DocumentPatchRequest): Promise<DocumentDetail>;
  remove(id: string, options?: { keepalive?: boolean }): Promise<void>;
}

export interface KnowledgeEnv {
  api: KnowledgeApi;
  now: () => number;
}

const path = (id: string) => `/api/documents/${encodeURIComponent(id)}` as const;

export const httpKnowledgeApi: KnowledgeApi = {
  list: (cursor, signal) =>
    apiGet(
      cursor ? `/api/documents?cursor=${encodeURIComponent(cursor)}` : "/api/documents",
      signal,
    ),
  get: (id, signal) => apiGet(path(id), signal),
  create: (body) => apiSend("POST", "/api/documents", body),
  update: (id, patch) => apiSend("PATCH", path(id), patch),
  remove: (id, options) => apiSend("DELETE", path(id), undefined, undefined, options),
};

const KnowledgeEnvContext = createContext<KnowledgeEnv>({ api: httpKnowledgeApi, now: Date.now });

export const KnowledgeEnvProvider = KnowledgeEnvContext.Provider;
export const useKnowledgeEnv = (): KnowledgeEnv => useContext(KnowledgeEnvContext);
