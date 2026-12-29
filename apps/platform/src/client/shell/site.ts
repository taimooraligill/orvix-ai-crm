import type { ContactDraft } from "@orvix-ai-crm/ui";
import type { OrvixBrand } from "./brand-types";

/**
 * What follows a vertical's `site` (ADR-0023): the notice not to enter real personal details, and
 * the details the booking form opens with. Both fail to the safe side: the notice shows unless the
 * site is exactly `business` (the ledger accepts Gemini's free tier only with it), and sample details
 * exist only when it's exactly `demo` (a client's customers must never book as a sample visitor).
 *
 * The notice stands wherever free text is stored or sent to an AI provider. `site.test.ts` holds
 * that decision for every text field and fails when a new one has none.
 */

const NOTICE = {
  chat: "Demo: please don't enter real personal details.",
  booking:
    "Demo: these are sample details. Change them if you like, but please don't enter your real ones.",
  record: "Demo: please don't enter real people's details or anything private.",
  upload: "Demo: please don't add files with real people's details or anything private.",
} as const;

export type NoticePlace = keyof typeof NOTICE;

/** The notice for a place, or `null` on a client's own site. */
export function demoNotice(brand: Pick<OrvixBrand, "site">, place: NoticePlace): string | null {
  return brand.site === "business" ? null : NOTICE[place];
}

/** What the booking form opens with: a demo's sample details, or nothing. */
export function bookingContact(brand: Pick<OrvixBrand, "site" | "sampleContact">): ContactDraft {
  const sample = brand.site === "demo" ? brand.sampleContact : null;
  return { name: sample?.name ?? "", email: sample?.email ?? "", phone: sample?.phone ?? "" };
}
