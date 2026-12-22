import type { VerticalConfig } from "@orvix-ai-crm/config";
import type { CountNoun } from "../landing/format";

/**
 * The vertical's catalog card fields (labels, units, option labels) as the chat's property cards
 * need them. Built at build time into `virtual:orvix-brands` (1.8b), so widget code never imports
 * a vertical config. DOM-free: the build's theme plugin imports it in Node.
 */

export type CardFieldSpec =
  | { key: string; type: "integer" | "number"; label: string; unit?: string; countNoun?: CountNoun }
  | { key: string; type: "text"; label: string }
  | { key: string; type: "enum"; label: string; options: { value: string; label: string }[] };

export interface CardSpec {
  locale: string;
  fields: CardFieldSpec[];
}

/** The vertical's card fields with their labels, units and option labels (build time). */
export function cardSpecOf(config: VerticalConfig): CardSpec {
  return {
    locale: config.locale,
    fields: config.catalog.cardFields.flatMap((key): CardFieldSpec[] => {
      const field = config.catalog.attributes.find((a) => a.key === key);
      if (field === undefined) return [];
      if (field.type === "integer" || field.type === "number") {
        return [
          {
            key,
            type: field.type,
            label: field.label,
            ...(field.unit ? { unit: field.unit } : {}),
            ...(field.countNoun ? { countNoun: field.countNoun } : {}),
          },
        ];
      }
      if (field.type === "enum") {
        return [{ key, type: "enum", label: field.label, options: field.options }];
      }
      return field.type === "text" ? [{ key, type: "text", label: field.label }] : [];
    }),
  };
}
