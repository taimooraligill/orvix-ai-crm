import type { MeResponse, Problem } from "@orvix-ai-crm/contracts";
import { queryOptions } from "@tanstack/react-query";

/**
 * The client's API access (ADR-0017 §7). Contracts are imported as types only, so no Zod reaches
 * the client entry (ADR-0014 U2). Failures become an `ApiError` carrying the RFC 9457 problem's
 * `code` (ADR-0014 U3), or `NETWORK` / `BAD_RESPONSE` when no problem came back.
 */

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly problem?: Problem,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

function isProblem(value: unknown): value is Problem {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as { code?: unknown }).code === "string" &&
    typeof (value as { title?: unknown }).title === "string"
  );
}

export async function apiGet<T>(path: `/api/${string}`, signal?: AbortSignal): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, { headers: { accept: "application/json" }, signal });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new ApiError(0, "NETWORK", "The network request failed");
  }
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new ApiError(response.status, "BAD_RESPONSE", "The response wasn't JSON");
  }
  if (!response.ok) {
    if (isProblem(body)) throw new ApiError(response.status, body.code, body.title, body);
    throw new ApiError(response.status, "BAD_RESPONSE", `HTTP ${response.status}`);
  }
  return body as T;
}

/** Retry once on network and server errors; never on a client error (4xx). */
export function shouldRetry(failureCount: number, error: unknown): boolean {
  if (error instanceof ApiError && error.status >= 400 && error.status < 500) return false;
  return failureCount < 1;
}

/** `GET /api/me`: the session and its tenant (the workspace brand comes from here, D1). */
export const meQuery = queryOptions({
  queryKey: ["session", "me"] as const,
  queryFn: ({ signal }) => apiGet<MeResponse>("/api/me", signal),
  staleTime: 5 * 60_000,
});
