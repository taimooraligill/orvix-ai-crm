import * as z from "zod";

/**
 * Lead pipeline stages: the fixed `leads.stage` enum (PLAN C2.1).
 * Verticals relabel these stages; they never add or remove them (ADR-0013).
 */
export const LEAD_STAGES = ["new", "qualified", "booked", "won", "lost"] as const;
export const LeadStage = z.enum(LEAD_STAGES);
export type LeadStage = z.infer<typeof LeadStage>;

/** Bookable resource kinds: the fixed `resources.kind` enum (PLAN C2.1). */
export const RESOURCE_KINDS = ["agent", "staff", "room"] as const;
export const ResourceKind = z.enum(RESOURCE_KINDS);
export type ResourceKind = z.infer<typeof ResourceKind>;
