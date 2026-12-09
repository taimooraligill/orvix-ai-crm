import type {
  Copy,
  Landing,
  ShowcaseBooking,
  ShowcaseListing,
  ShowcaseMessage,
  ShowcaseScenario,
  ShowcaseView,
} from "@orvix-ai-crm/config";

/**
 * `virtual:orvix-landing` (ADR-0017 "Revision 1.7"): the agency's landing copy and structure, and
 * each featured vertical's showcase projection (display fields only: no emails, phones or lead
 * names; media are self-hosted stills). Built once by the theme plugin; types only here, so the
 * client imports no config code.
 */
export interface LandingBooking extends ShowcaseBooking {
  /** `time` in the vertical's locale ("3:00 PM"). */
  timeLabel: string;
}

export interface LandingMessage extends Omit<ShowcaseMessage, "booking"> {
  booking?: LandingBooking;
}

export interface LandingScenario extends Omit<ShowcaseScenario, "messages"> {
  messages: LandingMessage[];
}

export interface LandingListing extends ShowcaseListing {
  priceLabel: string;
  factLabels: string[];
}

/** Display strings are formatted at build time (`format.ts`), so render code never calls `Intl`. */
export interface LandingShowcase extends Omit<ShowcaseView, "scenarios" | "listings"> {
  /** The vertical's brand name (its scope key is `key`). */
  name: string;
  scenarios: LandingScenario[];
  listings: LandingListing[];
}

/** A measured result for the proof strip (none until evals exist; preview builds show a sample). */
export interface ProofMetric {
  value: string;
  label: string;
  detail: string;
}

export interface LandingData {
  copy: Copy;
  landing: Landing;
  showcase: LandingShowcase[];
  /** Measured results (Phase 3/4); empty until then, so the strip shows guarantees only (D6). */
  metrics: ProofMetric[];
  /** The build's year, for the footer: the prerendered page and the client agree on it. */
  buildYear: number;
}
