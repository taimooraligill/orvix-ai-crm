import type { LeadCard } from "@orvix-ai-crm/contracts";
import type { CommandEntry } from "@orvix-ai-crm/ui";
import UserRound from "lucide-react/icons/user-round";
import { shouldRetry } from "../api/client";
import type { PipelineEnv } from "../pipeline/api";
import { leadName, stageLabel } from "../pipeline/format";
import { cleanQuery } from "../pipeline/search";
import type { OrvixBrand } from "./brand-types";
import { term } from "./brands";

/**
 * Client search in the command menu (1.9b, ADR-0017 "Revision 1.9" §5), the parts without React
 * state, so node tests pin them: when to ask the server, the query, and a found client as a
 * command (its stage as the hint).
 */

export const CLIENT_SEARCH_MIN = 2;
export const CLIENT_SEARCH_LIMIT = 5;
export const CLIENT_SEARCH_DEBOUNCE_MS = 200;
export const CLIENT_PREFIX = "client:";

/** The query the server is asked for, or `undefined` while it's too short. */
export function clientSearchTerm(typed: string): string | undefined {
  const q = cleanQuery(typed);
  return q !== undefined && Array.from(q).length >= CLIENT_SEARCH_MIN ? q : undefined;
}

export function clientSearchQuery(env: PipelineEnv, q: string) {
  return {
    queryKey: ["leads", "search", q] as const,
    queryFn: async ({ signal }: { signal: AbortSignal }) =>
      (await env.api.listLeads({ q }, signal)).items.slice(0, CLIENT_SEARCH_LIMIT),
    staleTime: 30_000,
    retry: shouldRetry,
  };
}

/** A found client as a command: name, and its stage as the hint. */
export function clientCommand(brand: OrvixBrand, card: LeadCard): CommandEntry {
  return {
    id: `${CLIENT_PREFIX}${card.id}`,
    label: leadName(brand, card),
    group: term(brand, "lead"),
    icon: <UserRound />,
    hint: stageLabel(brand, card.stage),
  };
}
