import * as z from "zod";
import {
  AvailabilityQuery,
  AvailabilityResponse,
  Booking,
  BookingCancelRequest,
  BookingCreateRequest,
  BookingRescheduleRequest,
} from "./booking";
import {
  AvailabilityException,
  AvailabilityExceptionCreateRequest,
  CalendarQuery,
  CalendarResponse,
  Resource,
  ResourceHoursRequest,
} from "./calendar";
import {
  CatalogItem,
  CatalogItemCreateRequest,
  CatalogItemPatchRequest,
  CatalogSearchRequest,
  CatalogSearchResponse,
} from "./catalog";
import { ChatRequest, Transcript } from "./chat";
import type { ErrorCode } from "./enums";
import { EvalRunsResponse, InsightsQuery, InsightsSummary } from "./insights";
import {
  DocumentCreateRequest,
  DocumentDetail,
  DocumentListQuery,
  DocumentListResponse,
  DocumentPatchRequest,
} from "./knowledge";
import { LeadCard, LeadDetail, LeadListQuery, LeadListResponse, LeadPatchRequest } from "./leads";
import { Uuid } from "./primitives";
import { HealthResponse, MeResponse, SandboxResetResponse, WarmResponse } from "./system";

/**
 * The endpoint registry (ADR-0014, U1): every `/api` endpoint, its access level, its request
 * schemas and its responses. It is the checklist for MSW (1.4: "MSW serves every contract
 * endpoint") and for the Hono routes (2.11: "every contract endpoint is implemented").
 *
 * - `access`: `public` needs no session; `session` takes the tenant from the session (a guest's
 *   sandbox or seed tenant, or a member's tenant). Never from the request.
 * - `kind`: `json`, `sse` (the AI SDK UI message stream) or `websocket` (an upgrade).
 * - `response`: the success body for `status`; `null` for no body (204), a stream or an upgrade.
 * - `errors`: the domain problems this endpoint can return. Every endpoint can also return
 *   `INTERNAL` and `UNAVAILABLE`; `session` endpoints `UNAUTHENTICATED`; endpoints with input
 *   `VALIDATION_FAILED` (see `implicitErrors`).
 * - Query strings carry only strings (enums, dates, keys, cursors); nested input uses a body.
 */

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export type Endpoint = {
  method: HttpMethod;
  /** Hono path syntax, e.g. `/api/leads/:id`. */
  path: `/api/${string}`;
  access: "public" | "session";
  kind: "json" | "sse" | "websocket";
  params: z.ZodObject | null;
  query: z.ZodType | null;
  body: z.ZodType | null;
  status: 101 | 200 | 201 | 204;
  response: z.ZodType | null;
  errors: readonly ErrorCode[];
};

const IdParams = z.strictObject({ id: Uuid });

const DEFAULTS = {
  access: "session",
  kind: "json",
  params: null,
  query: null,
  body: null,
  status: 200,
  response: null,
  errors: [],
} as const;

type EndpointInit = Partial<Endpoint> & Pick<Endpoint, "method" | "path">;

/** An endpoint with the defaults above; literal types are kept for typed mocks and routes. */
function endpoint<const E extends EndpointInit>(e: E): Omit<typeof DEFAULTS, keyof E> & E {
  return { ...DEFAULTS, ...e };
}

export const ENDPOINTS = {
  // ── System and session ──
  "system.health": endpoint({
    method: "GET",
    path: "/api/health",
    access: "public",
    response: HealthResponse,
  }),
  "system.warm": endpoint({
    method: "GET",
    path: "/api/warm",
    access: "public",
    response: WarmResponse,
    errors: ["RATE_LIMITED"],
  }),
  "session.me": endpoint({
    method: "GET",
    path: "/api/me",
    access: "public",
    response: MeResponse,
  }),
  "sandbox.reset": endpoint({
    method: "POST",
    path: "/api/sandbox/reset",
    response: SandboxResetResponse,
    errors: ["FORBIDDEN", "RATE_LIMITED"],
  }),

  // ── Chat (ADR-0010) and realtime (ADR-0011) ──
  "chat.send": endpoint({
    method: "POST",
    path: "/api/chat",
    kind: "sse",
    body: ChatRequest,
    errors: ["TURNSTILE_REQUIRED", "RATE_LIMITED", "TURN_LIMIT_REACHED", "NOT_FOUND"],
  }),
  "conversations.get": endpoint({
    method: "GET",
    path: "/api/conversations/:id",
    params: IdParams,
    response: Transcript,
    errors: ["NOT_FOUND"],
  }),
  "realtime.connect": endpoint({
    method: "GET",
    path: "/api/realtime",
    kind: "websocket",
    status: 101,
    errors: ["UPGRADE_REQUIRED", "FORBIDDEN"],
  }),

  // ── Availability and bookings (D1: the REST path; chat books through tools) ──
  "availability.list": endpoint({
    method: "GET",
    path: "/api/availability",
    query: AvailabilityQuery,
    response: AvailabilityResponse,
    errors: ["NOT_FOUND", "RATE_LIMITED"],
  }),
  "bookings.create": endpoint({
    method: "POST",
    path: "/api/bookings",
    body: BookingCreateRequest,
    status: 201,
    response: Booking,
    errors: [
      "SLOT_TAKEN",
      "SLOT_TOKEN_INVALID",
      "SLOT_TOKEN_EXPIRED",
      "IDEMPOTENCY_KEY_REUSED",
      "NOT_FOUND",
      "RATE_LIMITED",
    ],
  }),
  "bookings.get": endpoint({
    method: "GET",
    path: "/api/bookings/:id",
    params: IdParams,
    response: Booking,
    errors: ["NOT_FOUND"],
  }),
  "bookings.reschedule": endpoint({
    method: "PATCH",
    path: "/api/bookings/:id",
    params: IdParams,
    body: BookingRescheduleRequest,
    response: Booking,
    errors: [
      "NOT_FOUND",
      "SLOT_TAKEN",
      "STALE_VERSION",
      "SLOT_TOKEN_INVALID",
      "SLOT_TOKEN_EXPIRED",
      "FORBIDDEN",
    ],
  }),
  "bookings.cancel": endpoint({
    method: "POST",
    path: "/api/bookings/:id/cancel",
    params: IdParams,
    body: BookingCancelRequest,
    response: Booking,
    errors: ["NOT_FOUND", "STALE_VERSION", "FORBIDDEN"],
  }),

  // ── Pipeline ──
  "leads.list": endpoint({
    method: "GET",
    path: "/api/leads",
    query: LeadListQuery,
    response: LeadListResponse,
  }),
  "leads.get": endpoint({
    method: "GET",
    path: "/api/leads/:id",
    params: IdParams,
    response: LeadDetail,
    errors: ["NOT_FOUND"],
  }),
  "leads.update": endpoint({
    method: "PATCH",
    path: "/api/leads/:id",
    params: IdParams,
    body: LeadPatchRequest,
    response: LeadCard,
    errors: ["NOT_FOUND", "FORBIDDEN"],
  }),

  // ── Catalog ──
  "catalog.search": endpoint({
    method: "POST",
    path: "/api/catalog/search",
    body: CatalogSearchRequest,
    response: CatalogSearchResponse,
  }),
  "catalog.get": endpoint({
    method: "GET",
    path: "/api/catalog/:id",
    params: IdParams,
    response: CatalogItem,
    errors: ["NOT_FOUND"],
  }),
  "catalog.create": endpoint({
    method: "POST",
    path: "/api/catalog",
    body: CatalogItemCreateRequest,
    status: 201,
    response: CatalogItem,
    errors: ["FORBIDDEN", "PAYLOAD_TOO_LARGE"],
  }),
  "catalog.update": endpoint({
    method: "PATCH",
    path: "/api/catalog/:id",
    params: IdParams,
    body: CatalogItemPatchRequest,
    response: CatalogItem,
    errors: ["NOT_FOUND", "FORBIDDEN", "PAYLOAD_TOO_LARGE"],
  }),
  "catalog.delete": endpoint({
    method: "DELETE",
    path: "/api/catalog/:id",
    params: IdParams,
    status: 204,
    errors: ["NOT_FOUND", "FORBIDDEN"],
  }),

  // ── Knowledge ──
  "documents.list": endpoint({
    method: "GET",
    path: "/api/documents",
    query: DocumentListQuery,
    response: DocumentListResponse,
  }),
  "documents.get": endpoint({
    method: "GET",
    path: "/api/documents/:id",
    params: IdParams,
    response: DocumentDetail,
    errors: ["NOT_FOUND"],
  }),
  "documents.create": endpoint({
    method: "POST",
    path: "/api/documents",
    body: DocumentCreateRequest,
    status: 201,
    response: DocumentDetail,
    errors: ["UPLOAD_LIMIT_REACHED", "PAYLOAD_TOO_LARGE", "FORBIDDEN", "RATE_LIMITED"],
  }),
  "documents.update": endpoint({
    method: "PATCH",
    path: "/api/documents/:id",
    params: IdParams,
    body: DocumentPatchRequest,
    response: DocumentDetail,
    errors: ["NOT_FOUND", "PAYLOAD_TOO_LARGE", "FORBIDDEN", "RATE_LIMITED"],
  }),
  "documents.delete": endpoint({
    method: "DELETE",
    path: "/api/documents/:id",
    params: IdParams,
    status: 204,
    errors: ["NOT_FOUND", "FORBIDDEN"],
  }),

  // ── Calendar ──
  "calendar.get": endpoint({
    method: "GET",
    path: "/api/calendar",
    query: CalendarQuery,
    response: CalendarResponse,
  }),
  "resources.setHours": endpoint({
    method: "PUT",
    path: "/api/resources/:id/hours",
    params: IdParams,
    body: ResourceHoursRequest,
    response: Resource,
    errors: ["NOT_FOUND", "FORBIDDEN"],
  }),
  "exceptions.create": endpoint({
    method: "POST",
    path: "/api/availability/exceptions",
    body: AvailabilityExceptionCreateRequest,
    status: 201,
    response: AvailabilityException,
    errors: ["NOT_FOUND", "FORBIDDEN"],
  }),
  "exceptions.delete": endpoint({
    method: "DELETE",
    path: "/api/availability/exceptions/:id",
    params: IdParams,
    status: 204,
    errors: ["NOT_FOUND", "FORBIDDEN"],
  }),

  // ── Insights ──
  "insights.get": endpoint({
    method: "GET",
    path: "/api/insights",
    query: InsightsQuery,
    response: InsightsSummary,
  }),
  "evals.runs": endpoint({
    method: "GET",
    path: "/api/evals/runs",
    response: EvalRunsResponse,
  }),
} as const satisfies Record<string, Endpoint>;

export type EndpointId = keyof typeof ENDPOINTS;

/** Problems every endpoint of this shape can return in addition to its own `errors`. */
export function implicitErrors(e: Endpoint): ErrorCode[] {
  const codes: ErrorCode[] = ["INTERNAL", "UNAVAILABLE"];
  if (e.access === "session") codes.push("UNAUTHENTICATED");
  if (e.params !== null || e.query !== null || e.body !== null) codes.push("VALIDATION_FAILED");
  return codes;
}
