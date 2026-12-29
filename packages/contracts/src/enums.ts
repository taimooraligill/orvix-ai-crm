import * as z from "zod";
import {
  AGENT_EVENT_KINDS,
  BOOKING_CHANNELS,
  BOOKING_STATUSES,
  CATALOG_SORTS,
  CONVERSATION_MODES,
  DOCUMENT_SOURCES,
  DOCUMENT_STATUSES,
  ERROR_CODES,
  EVAL_MODES,
  EXCEPTION_KINDS,
  FILTER_KINDS,
  INSIGHTS_SCOPES,
  INSIGHTS_WINDOWS,
  LEAD_SORTS,
  LEAD_SOURCES,
  LEAD_STAGES,
  LEAD_URGENCIES,
  MEMBERSHIP_ROLES,
  PRICE_INTERVALS,
  REALTIME_EVENT_TYPES,
  REPLAY_REASONS,
  RESOURCE_KINDS,
  ROW_ORIGINS,
  TOOL_NAMES,
  WEEKDAYS,
} from "./values";

/**
 * Zod enums over the fixed values in `values.ts` (PLAN C2.1). The arrays live there, Zod-free,
 * so client code can read them without bundling Zod (ADR-0014, U2).
 */

/** Lead pipeline stages. Verticals relabel these stages; they never add or remove them (ADR-0013). */
export const LeadStage = z.enum(LEAD_STAGES);
export type LeadStage = z.infer<typeof LeadStage>;

/** Bookable resource kinds. */
export const ResourceKind = z.enum(RESOURCE_KINDS);
export type ResourceKind = z.infer<typeof ResourceKind>;

export const LeadUrgency = z.enum(LEAD_URGENCIES);
export type LeadUrgency = z.infer<typeof LeadUrgency>;

export const LeadSource = z.enum(LEAD_SOURCES);
export type LeadSource = z.infer<typeof LeadSource>;

/** `GET /api/leads` orders (ADR-0014 "Revision 1.9"). */
export const LeadSort = z.enum(LEAD_SORTS);
export type LeadSort = z.infer<typeof LeadSort>;

export const BookingStatus = z.enum(BOOKING_STATUSES);
export type BookingStatus = z.infer<typeof BookingStatus>;

export const BookingChannel = z.enum(BOOKING_CHANNELS);
export type BookingChannel = z.infer<typeof BookingChannel>;

export const ConversationMode = z.enum(CONVERSATION_MODES);
export type ConversationMode = z.infer<typeof ConversationMode>;

export const DocumentSource = z.enum(DOCUMENT_SOURCES);
export type DocumentSource = z.infer<typeof DocumentSource>;

export const DocumentStatus = z.enum(DOCUMENT_STATUSES);
export type DocumentStatus = z.infer<typeof DocumentStatus>;

export const ExceptionKind = z.enum(EXCEPTION_KINDS);
export type ExceptionKind = z.infer<typeof ExceptionKind>;

export const MembershipRole = z.enum(MEMBERSHIP_ROLES);
export type MembershipRole = z.infer<typeof MembershipRole>;

export const AgentEventKind = z.enum(AGENT_EVENT_KINDS);
export type AgentEventKind = z.infer<typeof AgentEventKind>;

export const EvalMode = z.enum(EVAL_MODES);
export type EvalMode = z.infer<typeof EvalMode>;

export const PriceInterval = z.enum(PRICE_INTERVALS);
export type PriceInterval = z.infer<typeof PriceInterval>;

export const RowOrigin = z.enum(ROW_ORIGINS);
export type RowOrigin = z.infer<typeof RowOrigin>;

export const FilterKind = z.enum(FILTER_KINDS);
export type FilterKind = z.infer<typeof FilterKind>;

export const Weekday = z.enum(WEEKDAYS);
export type Weekday = z.infer<typeof Weekday>;

export const CatalogSort = z.enum(CATALOG_SORTS);
export type CatalogSort = z.infer<typeof CatalogSort>;

export const InsightsScope = z.enum(INSIGHTS_SCOPES);
export type InsightsScope = z.infer<typeof InsightsScope>;
export const InsightsWindow = z.enum(INSIGHTS_WINDOWS);
export type InsightsWindow = z.infer<typeof InsightsWindow>;

export const ReplayReason = z.enum(REPLAY_REASONS);
export type ReplayReason = z.infer<typeof ReplayReason>;

export const ErrorCode = z.enum(ERROR_CODES);
export type ErrorCode = z.infer<typeof ErrorCode>;

export const ToolName = z.enum(TOOL_NAMES);
export type ToolName = z.infer<typeof ToolName>;

export const RealtimeEventType = z.enum(REALTIME_EVENT_TYPES);
export type RealtimeEventType = z.infer<typeof RealtimeEventType>;
