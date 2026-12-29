import type { ChatTerms, ContactDraft } from "@orvix-ai-crm/ui";
import type { OrvixBrand } from "../shell/brand-types";
import { term } from "../shell/brands";
import { bookingContact, demoNotice } from "../shell/site";

/**
 * The widget's words for a vertical (design-system §12 voice), from the build-time brand registry:
 * its nouns, its disclosure and its suggestion chips (`virtual:orvix-brands`, 1.8b). Light and
 * pure: the landing's hero uses it on first load (the composer's label), the chat chunk for the
 * rest. No brand literal (ADR-0012 §5).
 */
export interface ChatCopy {
  brandName: string;
  locale: string;
  terms: ChatTerms;
  disclosure: string;
  intro: string;
  suggestions: readonly string[];
  composerLabel: string;
  placeholder: string;
  /** Next to the Replay badge while answers are recorded replays (ADR-0006). */
  replayLabel: string;
  /** The notice about personal details above the composer and in the booking form (ADR-0023). */
  composerNotice: string | null;
  contactNotice: string | null;
  /** What the booking form opens with: a demo's sample details, or nothing. */
  contact: ContactDraft;
}

export function chatCopy(brand: OrvixBrand): ChatCopy {
  const lower = (s: string) => s.toLocaleLowerCase(brand.locale);
  const terms: ChatTerms = {
    booking: term(brand, "booking", 1),
    catalogItem: term(brand, "catalogItem", 1),
    catalogItems: term(brand, "catalogItem", 2),
  };
  const bookings = lower(term(brand, "booking", 2));
  return {
    brandName: brand.name,
    locale: brand.locale,
    terms,
    disclosure: brand.chat?.disclosure ?? "AI assistant.",
    intro: `Ask about ${lower(terms.catalogItems)}, ${bookings} or our policies. I can book ${/^[aeiou]/i.test(terms.booking) ? "an" : "a"} ${lower(terms.booking)} when you're ready.`,
    suggestions: brand.chat?.suggestions ?? [],
    composerLabel: `Message the ${brand.name} assistant`,
    placeholder: `Ask about ${lower(terms.catalogItems)} or ${bookings}…`,
    replayLabel: "Recorded replies for this demo, not live answers",
    composerNotice: demoNotice(brand, "chat"),
    contactNotice: demoNotice(brand, "booking"),
    contact: bookingContact(brand),
  };
}
