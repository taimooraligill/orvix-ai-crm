import type { VerticalConfig } from "@orvix-ai-crm/config";

/**
 * Buyer qualification extracted at milestones (PLAN 3.6). Budget, urgency, name and contact
 * details are fixed `leads` columns, so they aren't repeated here.
 */
export const qualification: VerticalConfig["qualification"] = {
  fields: [
    {
      key: "bedroomsMin",
      type: "integer",
      label: "Minimum bedrooms",
      description: "Fewest bedrooms the buyer will consider.",
      min: 0,
      max: 10,
    },
    {
      key: "propertyTypes",
      type: "multiEnum",
      label: "Property types",
      description: "Property types the buyer is open to.",
      maxItems: 4,
      options: [
        { value: "single-family", label: "Single-family home" },
        { value: "condo", label: "Condo" },
        { value: "townhouse", label: "Townhouse" },
        { value: "multi-family", label: "Multi-family" },
      ],
    },
    {
      key: "areas",
      type: "text",
      label: "Preferred areas",
      description: "Neighborhoods or towns the buyer mentioned, comma-separated.",
      maxLength: 200,
    },
    {
      key: "financing",
      type: "enum",
      label: "Financing",
      description: "How the buyer plans to pay, if they said.",
      options: [
        { value: "pre-approved", label: "Pre-approved" },
        { value: "cash", label: "Cash buyer" },
        { value: "needs-financing", label: "Needs financing" },
      ],
    },
    {
      key: "firstTimeBuyer",
      type: "boolean",
      label: "First-time buyer",
      description: "Whether this would be the buyer's first home purchase.",
    },
    {
      key: "hasHomeToSell",
      type: "boolean",
      label: "Selling a home first",
      description: "Whether the buyer must sell a current home before buying.",
    },
    {
      key: "moveBy",
      type: "date",
      label: "Target move date",
      description: "Date the buyer hopes to move by, if stated.",
    },
  ],
};
