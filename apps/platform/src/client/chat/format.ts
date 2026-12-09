import type { CatalogCard } from "@orvix-ai-crm/contracts";
import type { PropertyCardView } from "@orvix-ai-crm/ui";
import { factLabel, priceLabel } from "../landing/format";

/**
 * Display strings for chat property cards (ADR-0018 D1): the vertical's card fields (`cardFields`
 * with their labels, units and option labels) and its locale. Pure. 1.8a feeds the spec from the
 * vertical config in preview fixtures; 1.8b ships it in the build-time brand registry.
 */

export type CardFieldSpec =
  | { key: string; type: "integer" | "number"; label: string; unit?: string }
  | { key: string; type: "text"; label: string }
  | { key: string; type: "enum"; label: string; options: { value: string; label: string }[] };

export interface CardSpec {
  locale: string;
  fields: CardFieldSpec[];
}

/** Minor units → major units with the currency's own exponent (USD 2, JPY 0). */
export function majorUnits(minor: number, currency: string, locale: string): number {
  const digits =
    new Intl.NumberFormat(locale, { style: "currency", currency }).resolvedOptions()
      .maximumFractionDigits ?? 2;
  return minor / 10 ** digits;
}

export function cardFactLabels(card: CatalogCard, spec: CardSpec): string[] {
  const facts: string[] = [];
  for (const field of spec.fields) {
    const value = card.attributes[field.key];
    if (value === undefined || value === null) continue;
    if (field.type === "enum") {
      const option = field.options.find((o) => o.value === value);
      if (option) facts.push(option.label);
    } else if (typeof value === "number" || typeof value === "string") {
      facts.push(
        factLabel(
          {
            label: field.label,
            value,
            ...("unit" in field && field.unit ? { unit: field.unit } : {}),
          },
          spec.locale,
        ),
      );
    }
  }
  return facts;
}

export function catalogCardView(card: CatalogCard, spec: CardSpec): PropertyCardView {
  return {
    id: card.id,
    title: card.title,
    priceLabel: priceLabel(
      majorUnits(card.priceCents, card.currency, spec.locale),
      card.priceInterval,
      spec.locale,
      card.currency,
    ),
    factLabels: cardFactLabels(card, spec).slice(0, 3),
    locationLabel: card.locationLabel,
    cover: card.coverImage,
    hasVideo: card.hasVideo,
  };
}
