import type { VerticalConfig } from "@orvix-ai-crm/config";

/** Listings. Title, category, price and summary are fixed `catalog_items` columns (PLAN C2.1). */
export const catalog: VerticalConfig["catalog"] = {
  categories: [
    { key: "single-family", label: "Single-family home" },
    { key: "condo", label: "Condo" },
    { key: "townhouse", label: "Townhouse" },
    { key: "multi-family", label: "Multi-family" },
    { key: "apartment", label: "Apartment" },
  ],
  attributes: [
    {
      key: "bedrooms",
      type: "integer",
      label: "Bedrooms",
      description: "Number of bedrooms.",
      min: 0,
      max: 10,
    },
    {
      key: "bathrooms",
      type: "number",
      label: "Bathrooms",
      description: "Number of bathrooms; a half bath counts as 0.5.",
      min: 1,
      max: 10,
    },
    {
      key: "areaSqft",
      type: "integer",
      label: "Living area",
      description: "Finished living area.",
      min: 300,
      max: 15000,
      unit: "sq ft",
    },
    {
      key: "yearBuilt",
      type: "integer",
      label: "Year built",
      description: "Year the home was built.",
      min: 1800,
      max: 2030,
    },
    {
      key: "parking",
      type: "enum",
      label: "Parking",
      description: "Best parking the property has.",
      options: [
        { value: "street", label: "Street" },
        { value: "driveway", label: "Driveway" },
        { value: "garage", label: "Garage" },
      ],
    },
    {
      key: "neighborhood",
      type: "text",
      label: "Neighborhood",
      description: "Neighborhood or town the property is in.",
      maxLength: 60,
    },
    {
      key: "features",
      type: "multiEnum",
      label: "Features",
      description: "Notable features of the property.",
      optional: true,
      maxItems: 5,
      options: [
        { value: "yard", label: "Yard" },
        { value: "pool", label: "Pool" },
        { value: "basement", label: "Basement" },
        { value: "fireplace", label: "Fireplace" },
        { value: "central-air", label: "Central air" },
      ],
    },
  ],
  cardFields: ["bedrooms", "bathrooms", "areaSqft", "neighborhood"],
  filterFields: ["price", "bedrooms", "bathrooms", "areaSqft"],
};
