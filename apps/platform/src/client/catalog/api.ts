import type {
  CatalogItem,
  CatalogItemCreateRequest,
  CatalogItemPatchRequest,
  CatalogSearchRequest,
  CatalogSearchResponse,
} from "@orvix-ai-crm/contracts";
import { createContext, useContext } from "react";
import { apiGet } from "../api/client";
import { apiSend } from "../api/send";

/**
 * The catalog's data access (ADR-0020): the HTTP API (MSW until 2.6/2.11) in the app, a fixed store
 * on the state pages, with the clock. Contracts are types only (ADR-0014 U2).
 */
export interface CatalogApi {
  search(body: CatalogSearchRequest, signal?: AbortSignal): Promise<CatalogSearchResponse>;
  get(id: string, signal?: AbortSignal): Promise<CatalogItem>;
  create(body: CatalogItemCreateRequest): Promise<CatalogItem>;
  update(id: string, patch: CatalogItemPatchRequest): Promise<CatalogItem>;
  remove(id: string, options?: { keepalive?: boolean }): Promise<void>;
}

export interface CatalogEnv {
  api: CatalogApi;
  now: () => number;
}

const path = (id: string) => `/api/catalog/${encodeURIComponent(id)}` as const;

export const httpCatalogApi: CatalogApi = {
  search: (body, signal) => apiSend("POST", "/api/catalog/search", body, signal),
  get: (id, signal) => apiGet(path(id), signal),
  create: (body) => apiSend("POST", "/api/catalog", body),
  update: (id, patch) => apiSend("PATCH", path(id), patch),
  remove: (id, options) => apiSend("DELETE", path(id), undefined, undefined, options),
};

const CatalogEnvContext = createContext<CatalogEnv>({ api: httpCatalogApi, now: Date.now });

export const CatalogEnvProvider = CatalogEnvContext.Provider;
export const useCatalogEnv = (): CatalogEnv => useContext(CatalogEnvContext);
