import type { VerticalConfig } from "@orvix-ai-crm/config";

/**
 * US real-estate vocabulary. `en-US` needs the `one` and `other` plural forms. Leads are
 * "Clients" because they buy or rent (owner, 2026-12-08, U4).
 */
export const terminology: VerticalConfig["terminology"] = {
  lead: { one: "Client", other: "Clients" },
  booking: { one: "Showing", other: "Showings" },
  resource: { one: "Agent", other: "Agents" },
  catalogItem: { one: "Property", other: "Properties" },
};

/** Labels for the fixed lead stages (`leads.stage`, PLAN C2.1). */
export const pipeline: VerticalConfig["pipeline"] = {
  stages: {
    new: "New inquiry",
    qualified: "Qualified",
    booked: "Showing booked",
    won: "Deal agreed",
    lost: "Closed lost",
  },
};
