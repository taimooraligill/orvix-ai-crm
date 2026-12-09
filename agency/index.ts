import { defineAgency } from "@orvix-ai-crm/config";
import { brand } from "./brand";
import { copy } from "./copy";
import { landing } from "./landing";

/**
 * The agency layer: globally neutral, US English spelling (owner, 2026-12-08).
 * Landing-page copy and structure joined in step 1.7 (ADR-0013 "Revision 1.7").
 */
export default defineAgency({
  locale: "en-US",
  brand,
  copy,
  landing,
});
