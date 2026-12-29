import type { LEAD_STAGES } from "@orvix-ai-crm/contracts/values";
import type { CardSpec } from "../chat/card-spec";
import type { QualificationFieldSpec } from "../pipeline/qualification-spec";

/**
 * One entry of the build-time brand registry, `virtual:orvix-brands` (ADR-0017 U5): only what the
 * shell shows. Pure types, shared by the theme plugin (Node) and the client; the client never
 * imports a whole vertical config, and app code holds no brand literal (ADR-0012 §5).
 */

/** A noun in each plural form the locale needs (`other` always; `one` for English). */
export type PluralLabel = Readonly<
  Partial<Record<"zero" | "one" | "two" | "few" | "many", string>> & { other: string }
>;

export type Term = "lead" | "booking" | "resource" | "catalogItem";
export type LeadStage = (typeof LEAD_STAGES)[number];

export interface OrvixBrand {
  /** `data-preset` scope key: `agency` or a vertical key. */
  readonly key: string;
  readonly name: string;
  /** A demo or a client's own site (ADR-0023; `shell/site.ts` has the rules); `null` for the agency. */
  readonly site: "demo" | "business" | null;
  /** What a demo's booking form opens with; `null` for a business site and the agency. */
  readonly sampleContact: {
    readonly name: string;
    readonly email: string;
    readonly phone: string | null;
  } | null;
  readonly locale: string;
  readonly dir: "ltr" | "rtl";
  /** Structurally a `LogoBrand` (packages/ui): SVG markup from the brand's files. */
  readonly logo: {
    readonly name: string;
    readonly mark: string;
    readonly tile?: string;
    readonly wordmark: { readonly lead: string; readonly trail?: string };
  };
  /** Vertical vocabulary; `null` for the agency. */
  readonly terminology: Readonly<Record<Term, PluralLabel>> | null;
  /** Labels of the fixed lead stages; `null` for the agency. */
  readonly stages: Readonly<Record<LeadStage, string>> | null;
  /** What the chat widget shows (1.8b, ADR-0018); `null` for the agency. */
  readonly chat: BrandChat | null;
  /** The qualification fields the client drawer shows (1.9a, ADR-0019 U3); `null` for the agency. */
  readonly qualification: readonly QualificationFieldSpec[] | null;
}

/** A vertical's chat copy, from its config (no brand literal in widget code). */
export interface BrandChat {
  /** `agent.disclosure` (EU AI Act Art. 50(1)): the first line of every conversation. */
  readonly disclosure: string;
  /** Suggestion chips in an empty conversation: the showcase's scenario labels (1–3). */
  readonly suggestions: readonly string[];
  /** The catalog card's fields, for property cards. */
  readonly cardSpec: CardSpec;
}
