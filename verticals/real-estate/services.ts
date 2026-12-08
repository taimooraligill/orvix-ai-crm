import type { VerticalConfig } from "@orvix-ai-crm/config";

/**
 * Client services: showings for buyers and renters, and a buyer consultation (PLAN Part A). No
 * valuations (seller side) and no mortgage advice (regulated). All free: `priceCents: 0`.
 */
export const services: VerticalConfig["services"] = [
  {
    key: "in-person-showing",
    name: "In-person showing",
    description: "Tour the property with one of our agents.",
    durationMin: 30,
    bufferMin: 15,
    priceCents: 0,
  },
  {
    key: "virtual-showing",
    name: "Virtual showing",
    description: "A live video walkthrough of the property with an agent.",
    durationMin: 20,
    bufferMin: 10,
    priceCents: 0,
  },
  {
    key: "buyer-consultation",
    name: "Buyer consultation",
    description: "A call to talk through your budget, areas and timing.",
    durationMin: 30,
    bufferMin: 10,
    priceCents: 0,
  },
];
