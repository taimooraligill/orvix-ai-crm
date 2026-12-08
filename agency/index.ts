import { defineAgency } from "@orvix-ai-crm/config";
import { brand } from "./brand";

/**
 * The agency layer: globally neutral, US English spelling (owner, 2026-12-08).
 * Landing-page copy joins here in step 1.7.
 */
export default defineAgency({
  locale: "en-US",
  brand,
});
