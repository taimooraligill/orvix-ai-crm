import type { Problem } from "@orvix-ai-crm/contracts";
import { ApiError } from "./client";

/**
 * JSON writes (`PATCH`, `POST`, `DELETE`) for the workspace pages (1.9a; `DELETE` and 204 since 1.10a). Its own module, so the first-load
 * entry (which only reads `/api/me`) doesn't carry it. Failures become an `ApiError` carrying the
 * problem's `code`, like `apiGet`.
 */
export async function apiSend<T>(
  method: "POST" | "PATCH" | "PUT" | "DELETE",
  path: `/api/${string}`,
  body?: unknown,
  signal?: AbortSignal,
  /** `keepalive`: the request outlives the page (a delayed delete sent on `pagehide`, ADR-0020 D7). */
  options: { keepalive?: boolean } = {},
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      ...(options.keepalive ? { keepalive: true } : {}),
      headers: {
        accept: "application/json",
        ...(body === undefined ? {} : { "content-type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new ApiError(0, "NETWORK", "The network request failed");
  }
  // 204 No Content (a delete): nothing to parse.
  if (response.status === 204) return undefined as T;
  let parsed: unknown;
  try {
    parsed = await response.json();
  } catch {
    throw new ApiError(response.status, "BAD_RESPONSE", "The response wasn't JSON");
  }
  if (!response.ok) {
    const problem = parsed as Partial<Problem>;
    if (typeof problem.code === "string" && typeof problem.title === "string") {
      throw new ApiError(response.status, problem.code, problem.title, parsed as Problem);
    }
    throw new ApiError(response.status, "BAD_RESPONSE", `HTTP ${response.status}`);
  }
  return parsed as T;
}
