import type { Showcase } from "@orvix-ai-crm/config";

/**
 * The agency landing page's showcase of this vertical (1.7, ADR-0013 "Revision 1.7"): three
 * scenario chips replaying the opening of seed conversations (labelled "Replay"), and the featured
 * listings whose walkthrough clips supply self-hosted stills.
 */
export const showcase: Showcase = {
  scenarios: [
    { label: "Ask about homes", lead: "elena-vasquez", messages: 4 },
    { label: "Book a showing", lead: "nadia-brooks", messages: 4 },
    { label: "Renting with pets", lead: "tyler-nguyen", messages: 4 },
  ],
  listings: ["decatur-modern-farmhouse", "midtown-two-bedroom-apartment"],
};
