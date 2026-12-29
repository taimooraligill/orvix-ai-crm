/**
 * Zod-free values (ADR-0014, U2): fixed DB enums, error codes, limits, tool names and protocol
 * constants, plus tiny pure helpers.
 *
 * Client code (landing page, widget) imports `@orvix-ai-crm/contracts/values` at runtime and
 * everything else with `import type`, so Zod never enters the client bundle. A test fails if
 * this module, or anything it imports, imports `zod`.
 */

// ── Fixed DB enums (PLAN C2.1). Verticals relabel some of these; none are configurable. ──────

/** `leads.stage`, in pipeline order (ADR-0013 U2). */
export const LEAD_STAGES = ["new", "qualified", "booked", "won", "lost"] as const;
/** `resources.kind`. */
export const RESOURCE_KINDS = ["agent", "staff", "room"] as const;
/** `leads.urgency`. */
export const LEAD_URGENCIES = ["low", "med", "high"] as const;
/** `leads.source`: the channel that created the lead. */
export const LEAD_SOURCES = ["agent", "widget", "admin", "seed"] as const;
/**
 * `GET /api/leads` orders (ADR-0014 "Revision 1.9"), each with a fixed direction: `recent` (last
 * update, newest first), `score` (highest first, unscored last), `name` (A to Z, case-insensitive,
 * unnamed last), `next_showing` (soonest upcoming confirmed booking first, none last). Ties fall
 * back to the last update, then the ID.
 */
export const LEAD_SORTS = ["recent", "score", "name", "next_showing"] as const;
/** `bookings.status`. */
export const BOOKING_STATUSES = ["confirmed", "cancelled"] as const;
/** `bookings.created_via`: chat agent (tool + approval), widget slot picker (REST) or admin. */
export const BOOKING_CHANNELS = ["agent", "widget", "admin"] as const;
/** `conversations.mode`. Replay is always labelled "Replay" (ADR-0006). */
export const CONVERSATION_MODES = ["live", "replay"] as const;
/** `documents.source_type`. */
export const DOCUMENT_SOURCES = ["upload", "seed", "catalog"] as const;
/** `documents.status`: chunked and embedded (`ready`), waiting, or failed. */
export const DOCUMENT_STATUSES = ["pending", "ready", "failed"] as const;
/** `availability_exceptions.kind`. */
export const EXCEPTION_KINDS = ["blackout", "extra"] as const;
/** `memberships.role`. Guests have no membership; `/api/me` reports them as `guest`. */
export const MEMBERSHIP_ROLES = ["owner", "admin", "viewer"] as const;
/** `agent_events.kind` (ADR-0022): one row per reply, call, retrieval, and booking from a live conversation. */
export const AGENT_EVENT_KINDS = ["reply", "llm", "tool", "retrieval", "booking"] as const;
/** `eval_runs.mode`. */
export const EVAL_MODES = ["replay", "live"] as const;
/** `catalog_items.price_interval`: a sale price, or a monthly rent or fee. */
export const PRICE_INTERVALS = ["one_time", "month"] as const;
/** Inheritance badge (C2.3): a row the tenant owns, or one a sandbox reads from its seed tenant. */
export const ROW_ORIGINS = ["own", "inherited"] as const;
/** Image formats a `MediaImage` variant may use (`<picture>` sources; AVIF first, then WebP). */
export const IMAGE_TYPES = ["image/avif", "image/webp", "image/jpeg"] as const;
/** Catalog filter kinds, derived from a field's type by `filterKind` in `@orvix-ai-crm/config`. */
export const FILTER_KINDS = ["range", "options", "toggle"] as const;
/** Named weekdays (ADR-0013): no 0 = Sunday vs ISO 1 = Monday ambiguity. */
export const WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
export const CATALOG_SORTS = ["relevance", "price_asc", "price_desc", "newest"] as const;
/** Whole days in the business's time zone, today included (ADR-0022). */
export const INSIGHTS_WINDOWS = ["7d", "30d"] as const;
/** Whose numbers: every conversation of a public demo, or a client's own. */
export const INSIGHTS_SCOPES = ["demo", "business"] as const;
/** How many it takes to name the typical one, and the slowest 1 in 20 (ADR-0022). */
export const INSIGHTS_MIN_COUNT = { typical: 5, slowest: 20 } as const;
/** Why a conversation is in Replay mode: a scenario chip, or the budget breaker (C2.5). */
export const REPLAY_REASONS = ["scenario", "budget"] as const;

// ── Errors: RFC 9457 problem details with a `code` extension (ADR-0014, U3) ────────────────────

export const ERROR_CODES = [
  "VALIDATION_FAILED",
  "UNAUTHENTICATED",
  "FORBIDDEN",
  "TURNSTILE_REQUIRED",
  "NOT_FOUND",
  "SLOT_TAKEN",
  "STALE_VERSION",
  "TURN_LIMIT_REACHED",
  "UPLOAD_LIMIT_REACHED",
  "PAYLOAD_TOO_LARGE",
  "IDEMPOTENCY_KEY_REUSED",
  "SLOT_TOKEN_INVALID",
  "SLOT_TOKEN_EXPIRED",
  "UPGRADE_REQUIRED",
  "RATE_LIMITED",
  "INTERNAL",
  "UNAVAILABLE",
] as const;

type Code = (typeof ERROR_CODES)[number];

/** The HTTP status every problem with this code is sent with. */
export const ERROR_STATUS = {
  VALIDATION_FAILED: 400,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  TURNSTILE_REQUIRED: 403,
  NOT_FOUND: 404,
  SLOT_TAKEN: 409,
  STALE_VERSION: 409,
  TURN_LIMIT_REACHED: 409,
  UPLOAD_LIMIT_REACHED: 409,
  PAYLOAD_TOO_LARGE: 413,
  IDEMPOTENCY_KEY_REUSED: 422,
  SLOT_TOKEN_INVALID: 422,
  SLOT_TOKEN_EXPIRED: 422,
  UPGRADE_REQUIRED: 426,
  RATE_LIMITED: 429,
  INTERNAL: 500,
  UNAVAILABLE: 503,
} as const satisfies Record<Code, number>;

/**
 * RFC 9457 `title`: a short, fixed summary per problem type, for developers and logs.
 * UI copy comes from the `code` (and the vertical's locale), never from this text.
 */
export const ERROR_TITLE = {
  VALIDATION_FAILED: "The request is invalid",
  UNAUTHENTICATED: "A session is required",
  FORBIDDEN: "This action is not allowed",
  TURNSTILE_REQUIRED: "A human check is required",
  NOT_FOUND: "Not found",
  SLOT_TAKEN: "That time was just taken",
  STALE_VERSION: "The record changed since it was loaded",
  TURN_LIMIT_REACHED: "This conversation has reached its turn limit",
  UPLOAD_LIMIT_REACHED: "The document limit is reached",
  PAYLOAD_TOO_LARGE: "The request body is too large",
  IDEMPOTENCY_KEY_REUSED: "The idempotency key was used for a different request",
  SLOT_TOKEN_INVALID: "The time slot is not valid",
  SLOT_TOKEN_EXPIRED: "The time slot offer has expired",
  UPGRADE_REQUIRED: "A WebSocket upgrade is required",
  RATE_LIMITED: "Too many requests",
  INTERNAL: "Something went wrong",
  UNAVAILABLE: "The service is temporarily unavailable",
} as const satisfies Record<Code, string>;

/**
 * RFC 9457 `type` path for a code, e.g. `/problems/slot-taken`. The Worker resolves it against
 * the request origin, so `type` is an absolute URI on every deploy (white-label origins differ).
 * Clients switch on `code`, never on `type`.
 */
export function problemTypePath(code: Code): `/problems/${string}` {
  return `/problems/${code.toLowerCase().replaceAll("_", "-")}`;
}

// ── Limits (PLAN C2.3–C2.5; tool-result caps protect Groq's 8K tokens/minute, step 0.8) ───────

export const LIMITS = {
  /** Chat input. Zod counts code points; a textarea `maxLength` counts UTF-16 units (stricter). */
  chatInputChars: 600,
  turnsPerConversation: 12,
  /** Guest document text, in UTF-8 bytes (20 KiB). */
  documentBytes: 20 * 1024,
  documentsPerSandbox: 3,
  slotsPerResult: 6,
  slotAlternatives: 3,
  catalogResults: 5,
  knowledgeResults: 4,
  pageSize: 50,
  calendarRangeDays: 42,
  galleryImages: 20,
  /** Responsive sources per image (e.g. AVIF 960 + 1920 and WebP 960). */
  imageVariants: 6,
  catalogFilters: 6,
} as const;

// ── Tools (ADR-0014, U6: reschedule and cancel are separate tools) ────────────────────────────

export const TOOL_NAMES = [
  "search_knowledge_base",
  "search_catalog",
  "check_availability",
  "book_appointment",
  "reschedule_booking",
  "cancel_booking",
] as const;

/** Writes run only after the visitor's approval click (AI SDK `toolApproval`, ADR-0001). */
export const TOOL_APPROVAL = {
  search_knowledge_base: "none",
  search_catalog: "none",
  check_availability: "none",
  book_appointment: "user",
  reschedule_booking: "user",
  cancel_booking: "user",
} as const satisfies Record<(typeof TOOL_NAMES)[number], "none" | "user">;

// ── Chat: citation handles (U5) and stream data parts ─────────────────────────────────────────

/**
 * A citation handle: `c1`…`c999`, assigned per conversation and stable per target (a chunk or a
 * catalog item). The model writes `[[c3]]`; the server maps handles to real IDs and keeps only
 * handles retrieved in the current turn (ADR-0014, U5).
 */
export const CITATION_HANDLE_SOURCE = "c[1-9][0-9]{0,2}";

/** A fresh global RegExp for `[[cN]]` markers (a new object each call: `lastIndex` is state). */
export function citationMarkers(): RegExp {
  return new RegExp(`\\[\\[(${CITATION_HANDLE_SOURCE})\\]\\]`, "g");
}

/** The marker the model writes for a handle. */
export function citationMarker(handle: string): string {
  return `[[${handle}]]`;
}

/** Custom data parts in the chat stream (AI SDK `data-<name>` parts; shapes in `chat.ts`). */
export const CHAT_DATA_PARTS = ["citations", "notice"] as const;

// ── Realtime (ADR-0011): thin events, heartbeat ───────────────────────────────────────────────

export const REALTIME_EVENT_TYPES = [
  "booking.created",
  "booking.updated",
  "booking.cancelled",
  // An agent's weekly hours were saved, or an exception was added or deleted; `id` is the agent's
  // (1.11b, ADR-0021 D4).
  "availability.changed",
  "lead.upserted",
  "catalog.changed",
  "document.changed",
  "sandbox.reset",
] as const;

/** Heartbeat text frames, answered by `setWebSocketAutoResponse` without waking the hub. */
export const REALTIME_PING = "ping";
export const REALTIME_PONG = "pong";
export const REALTIME_PING_INTERVAL_MS = 30_000;

/**
 * Narrow a received event type. Durable Objects can run older code for up to 300 s after a
 * deploy (ADR-0010/0011), so clients treat an unknown type as "refetch everything", never as
 * an error.
 */
export function isRealtimeEventType(type: unknown): type is (typeof REALTIME_EVENT_TYPES)[number] {
  return (REALTIME_EVENT_TYPES as readonly unknown[]).includes(type);
}

// ── Text ──────────────────────────────────────────────────────────────────────────────────────

/** UTF-8 byte length without `TextEncoder` (a lone surrogate counts 3 bytes, as U+FFFD). */
export function utf8ByteLength(text: string): number {
  let bytes = 0;
  for (let i = 0; i < text.length; i++) {
    const unit = text.charCodeAt(i);
    if (unit < 0x80) bytes += 1;
    else if (unit < 0x800) bytes += 2;
    else if (unit >= 0xd800 && unit <= 0xdbff && (text.charCodeAt(i + 1) & 0xfc00) === 0xdc00) {
      bytes += 4;
      i++;
    } else bytes += 3;
  }
  return bytes;
}
