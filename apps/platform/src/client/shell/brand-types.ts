import type { LEAD_STAGES } from "@orvix-ai-crm/contracts/values";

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
}
