import type {
  ENDPOINTS,
  EndpointId,
  ErrorCode,
  Problem,
  ProblemIssue,
  SlotOffer,
} from "@orvix-ai-crm/contracts";
import { ERROR_STATUS, ERROR_TITLE, problemTypePath } from "@orvix-ai-crm/contracts/values";

/** The output type of a Zod schema, without importing Zod into the platform. */
export type Out<S> = S extends { _zod: { output: infer O } } ? O : undefined;
export type Spec<K extends EndpointId> = (typeof ENDPOINTS)[K];
export type ResponseBody<K extends EndpointId> = Out<Spec<K>["response"]>;

export interface ProblemExtras {
  detail?: string;
  issues?: ProblemIssue[];
  alternatives?: SlotOffer[];
  retryAfterSec?: number;
}

/** An RFC 9457 problem exactly as the Worker sends it (ADR-0014, U3). */
export function problemBody(
  requestUrl: string,
  code: ErrorCode,
  extras: ProblemExtras = {},
): Problem {
  const base = {
    type: new URL(problemTypePath(code), requestUrl).href,
    title: ERROR_TITLE[code],
    status: ERROR_STATUS[code],
    detail: extras.detail ?? null,
  };
  switch (code) {
    case "VALIDATION_FAILED":
      return {
        ...base,
        code,
        issues: extras.issues?.length ? extras.issues : [{ path: [], message: "is invalid" }],
      };
    case "SLOT_TAKEN":
      return { ...base, code, alternatives: extras.alternatives ?? [] };
    case "RATE_LIMITED":
      return { ...base, code, retryAfterSec: extras.retryAfterSec ?? 30 };
    case "UNAVAILABLE":
      return { ...base, code, retryAfterSec: extras.retryAfterSec ?? null };
    default:
      return { ...base, code } as Problem;
  }
}

export function problemResponse(
  request: Request,
  code: ErrorCode,
  extras: ProblemExtras = {},
): Response {
  const body = problemBody(request.url, code, extras);
  const headers = new Headers({ "Content-Type": "application/problem+json" });
  if ("retryAfterSec" in body && body.retryAfterSec !== null) {
    headers.set("Retry-After", String(body.retryAfterSec));
  }
  return new Response(JSON.stringify(body), { status: body.status, headers });
}

/** A success response for an endpoint, typed by its contract and sent with its contract status. */
export function reply<K extends EndpointId>(spec: Spec<K>, body: ResponseBody<K>): Response {
  if (spec.status === 204 || body === undefined) return new Response(null, { status: spec.status });
  return new Response(JSON.stringify(body), {
    status: spec.status,
    headers: { "Content-Type": "application/json" },
  });
}
