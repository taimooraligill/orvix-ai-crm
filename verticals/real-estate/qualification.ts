import type { VerticalConfig } from "@orvix-ai-crm/config";

/**
 * Client qualification extracted at milestones (PLAN 3.6). Budget (with its interval), urgency,
 * name and contact details are fixed `leads` columns, so they aren't repeated here.
 */
export const qualification: VerticalConfig["qualification"] = {
  fields: [
    {
      key: "lookingTo",
      type: "enum",
      label: "Looking to",
      description: "Whether the client wants to buy, rent, or is open to either.",
      options: [
        { value: "buy", label: "Buy" },
        { value: "rent", label: "Rent" },
        { value: "either", label: "Buy or rent" },
      ],
    },
    {
      key: "bedroomsMin",
      type: "integer",
      label: "Minimum bedrooms",
      description: "Fewest bedrooms the client will consider.",
      min: 0,
      max: 10,
    },
    {
      key: "propertyTypes",
      type: "multiEnum",
      label: "Property types",
      description: "Property types the client is open to.",
      maxItems: 5,
      options: [
        { value: "single-family", label: "Single-family home" },
        { value: "condo", label: "Condo" },
        { value: "townhouse", label: "Townhouse" },
        { value: "multi-family", label: "Multi-family" },
        { value: "apartment", label: "Apartment" },
      ],
    },
    {
      key: "areas",
      type: "text",
      label: "Preferred areas",
      description: "Neighborhoods or towns the client mentioned, comma-separated.",
      maxLength: 200,
    },
    {
      key: "financing",
      type: "enum",
      label: "Financing",
      description: "How a buyer plans to pay, if they said (buyers only).",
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
      description: "Whether this would be the buyer's first home purchase (buyers only).",
    },
    {
      key: "hasHomeToSell",
      type: "boolean",
      label: "Selling a home first",
      description: "Whether the buyer must sell a current home before buying (buyers only).",
    },
    {
      key: "moveBy",
      type: "date",
      label: "Target move date",
      description: "Date the client hopes to move by, if stated.",
    },
  ],
};
