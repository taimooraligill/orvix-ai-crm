import {
  LEAD_SORTS,
  LEAD_SOURCES,
  LEAD_STAGES,
  LEAD_URGENCIES,
} from "@orvix-ai-crm/contracts/values";

/**
 * `/app/pipeline` search params (ADR-0019 §11, ADR-0017 "Revision 1.9"), checked by hand so no Zod
 * reaches the client (ADR-0014 U2). Unknown or malformed values are dropped, never passed on, and
 * defaults are left out of the URL (`view=board`, `sort=recent`).
 *
 * - `view`: `table` (the board is the default).
 * - `q`: trimmed, spaces collapsed, at most 80 characters (the contract's limit).
 * - `urgency`, `source`: list filters (both views).
 * - `stage`, `sort`: the table only (the board shows every stage, most recent first).
 * - `lead`: the open client drawer (a UUID).
 */

type Of<T extends readonly string[]> = T[number];
export type LeadStage = Of<typeof LEAD_STAGES>;
export type LeadUrgency = Of<typeof LEAD_URGENCIES>;
export type LeadSource = Of<typeof LEAD_SOURCES>;
export type LeadSort = Of<typeof LEAD_SORTS>;

export interface PipelineSearch {
  view?: "table";
  q?: string;
  urgency?: LeadUrgency;
  source?: LeadSource;
  stage?: LeadStage;
  sort?: Exclude<LeadSort, "recent">;
  lead?: string;
}

/** The keys this route owns; the workspace's own (`panel`, `preset`, `dir`) pass through. */
export const PIPELINE_KEYS = ["view", "q", "urgency", "source", "stage", "sort", "lead"] as const;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const Q_MAX = 80;

const oneOf = <T extends string>(values: readonly T[], value: unknown): T | undefined =>
  typeof value === "string" && (values as readonly string[]).includes(value)
    ? (value as T)
    : undefined;

/** The search text as the API takes it, or `undefined` when empty. */
export function cleanQuery(value: unknown): string | undefined {
  if (typeof value !== "string" && typeof value !== "number") return undefined;
  const text = String(value).replace(/\s+/g, " ").trim();
  if (text === "") return undefined;
  return Array.from(text).slice(0, Q_MAX).join("").trim();
}

export function parsePipelineSearch(raw: Record<string, unknown>): PipelineSearch {
  const search: PipelineSearch = {};
  if (raw.view === "table") search.view = "table";
  const q = cleanQuery(raw.q);
  if (q !== undefined) search.q = q;
  const urgency = oneOf(LEAD_URGENCIES, raw.urgency);
  if (urgency) search.urgency = urgency;
  const source = oneOf(LEAD_SOURCES, raw.source);
  if (source) search.source = source;
  const stage = oneOf(LEAD_STAGES, raw.stage);
  if (stage) search.stage = stage;
  const sort = oneOf(LEAD_SORTS, raw.sort);
  if (sort && sort !== "recent") search.sort = sort;
  if (typeof raw.lead === "string" && UUID.test(raw.lead)) search.lead = raw.lead.toLowerCase();
  return search;
}

/** The filters both views share (what "Clear filters" clears). */
export interface PipelineFilters {
  q?: string;
  urgency?: LeadUrgency;
  source?: LeadSource;
}

export function filtersOf(search: PipelineSearch): PipelineFilters {
  return {
    ...(search.q === undefined ? {} : { q: search.q }),
    ...(search.urgency === undefined ? {} : { urgency: search.urgency }),
    ...(search.source === undefined ? {} : { source: search.source }),
  };
}

/** Whether the visible view is narrowed (the table's stage filter counts). */
export function isFiltered(search: PipelineSearch): boolean {
  return (
    search.q !== undefined ||
    search.urgency !== undefined ||
    search.source !== undefined ||
    (search.view === "table" && search.stage !== undefined)
  );
}

/** A patch for the URL: keys set to `undefined` are removed; everything else is kept. */
export type PipelinePatch = { [K in keyof PipelineSearch]?: PipelineSearch[K] | undefined };

/**
 * `previous` with `patch` applied. A removed key stays present as `undefined` (the router drops it
 * from the URL): the workspace's `retainSearchParams` copies back any retained key (`panel`) that
 * is *absent* from the next search, so deleting it would bring it back.
 */
export function patchSearch<T extends object>(previous: T, patch: PipelinePatch): T {
  return { ...previous, ...patch };
}

/** "Clear filters": drops the shared filters and the table's stage; keeps view, sort and lead. */
export const CLEARED: PipelinePatch = {
  q: undefined,
  urgency: undefined,
  source: undefined,
  stage: undefined,
};
