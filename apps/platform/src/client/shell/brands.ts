import type { OrvixBrand, PluralLabel, Term } from "./brand-types";

/**
 * Brand lookups over the registry (`virtual:orvix-brands`, ADR-0017 U5). Pure: callers pass the
 * registry, so node tests run without the virtual module.
 */

export const AGENCY_KEY = "agency";

export function brandByKey(
  registry: readonly OrvixBrand[],
  key: string | null | undefined,
): OrvixBrand | undefined {
  return key ? registry.find((brand) => brand.key === key) : undefined;
}

export function agencyBrand(registry: readonly OrvixBrand[]): OrvixBrand {
  const brand = brandByKey(registry, AGENCY_KEY);
  if (!brand) throw new Error("The brand registry has no agency entry");
  return brand;
}

/** Generic nouns when a brand has no vocabulary (the agency). */
const FALLBACK: Record<Term, PluralLabel> = {
  lead: { one: "Lead", other: "Leads" },
  booking: { one: "Booking", other: "Bookings" },
  resource: { one: "Team member", other: "Team" },
  catalogItem: { one: "Item", other: "Catalog" },
};

/** A term in the plural form `Intl.PluralRules` picks for `count` in the brand's locale. */
export function term(brand: OrvixBrand, name: Term, count = 2): string {
  const forms = brand.terminology?.[name] ?? FALLBACK[name];
  const rule = new Intl.PluralRules(brand.locale).select(count);
  return (rule === "other" ? undefined : forms[rule]) ?? forms.other;
}
