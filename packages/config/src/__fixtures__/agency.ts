import type { AgencyConfig } from "../schema";
import { validVertical } from "./vertical";

/** A valid agency config: the vertical fixture's brand and copy plus a landing block. */
export function validAgency(): AgencyConfig {
  const vertical = validVertical();
  return {
    locale: "en-US",
    brand: vertical.brand,
    copy: vertical.copy,
    landing: {
      seo: {
        title: "Demo Agency · booking assistant",
        description: "A booking assistant with sources and a live calendar.",
        siteUrl: "https://example.com",
      },
      trust: ["Sample data", "No sign-up needed"],
      sections: {
        proof: { label: "Guarantees", headline: "Built so the facts stay right." },
        how: { label: "How it works", headline: "From question to booking.", lede: "Plain steps." },
        demo: { label: "Demo", headline: "See it working." },
        faq: { label: "Questions", headline: "Common questions" },
      },
      steps: [
        { title: "A customer asks", body: "In plain words." },
        { title: "The assistant answers", body: "With sources." },
        { title: "They choose a time", body: "Only open times are offered." },
      ],
      verticals: ["demo-shop"],
    },
  };
}
