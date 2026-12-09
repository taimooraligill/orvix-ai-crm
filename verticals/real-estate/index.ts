import { defineVertical } from "@orvix-ai-crm/config";
import { agent } from "./agent";
import { booking } from "./booking-rules";
import { brand } from "./brand";
import { catalog } from "./catalog";
import { copy } from "./copy";
import { qualification } from "./qualification";
import { services } from "./services";
import { showcase } from "./showcase";
import { pipeline, terminology } from "./terminology";

/**
 * Real-estate flagship vertical: US market (owner, 2026-12-08). The second demo vertical uses a
 * European locale, so switching verticals shows multi-region white-labeling (docs/white-label.md).
 */
export default defineVertical({
  key: "real-estate",
  locale: "en-US",
  currency: "USD",
  brand,
  copy,
  terminology,
  pipeline,
  services,
  booking,
  catalog,
  qualification,
  agent,
  seed: {
    docsDir: "seed/docs",
    catalogFile: "seed/catalog.json",
    leadsFile: "seed/leads.json",
    bookingsFile: "seed/bookings.json",
  },
  evals: { casesFile: "evals/cases.yaml" },
  showcase,
});
