import type { Landing } from "@orvix-ai-crm/config";

/** The landing page beyond `copy` (1.7, ADR-0013 "Revision 1.7"). */
export const landing: Landing = {
  seo: {
    title: "Orvix Systems · AI booking assistant and CRM",
    description:
      "An AI assistant that answers customer questions with sources, qualifies leads and books into a live calendar. Try the demo on sample data.",
    siteUrl: "https://orvix-ai-crm.taimoorali.workers.dev",
  },
  trust: ["Sample data, clearly labelled", "No sign-up needed", "Built to carry your brand"],
  sections: {
    proof: {
      label: "Guarantees",
      headline: "Built so the facts stay right.",
      lede: "Each guarantee comes from how the system works, not from a setting someone can forget.",
    },
    how: {
      label: "How it works",
      headline: "From first question to booked appointment.",
      lede: "Customers get answers at any hour. Your team gets qualified leads and a calendar that fills itself.",
    },
    demo: {
      label: "Demo",
      headline: "See it working for a real-estate firm.",
      lede: "A fictional client with sample listings, agents and bookings. Open its workspace to try the full system.",
    },
    faq: {
      label: "Questions",
      headline: "Common questions",
    },
  },
  steps: [
    { title: "A customer asks", body: "In plain words, on your website, at any hour." },
    {
      title: "The assistant answers",
      body: "From your own information, with sources, and it asks what it needs to qualify the lead.",
    },
    {
      title: "They choose a time",
      body: "Only open times are offered, and nothing is booked until the customer confirms.",
    },
    {
      title: "Your team sees it live",
      body: "The lead, the conversation and the booking appear on your pipeline board.",
    },
  ],
  verticals: ["real-estate"],
};
