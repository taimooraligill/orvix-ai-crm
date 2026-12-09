import type { VerticalConfig } from "@orvix-ai-crm/config";

/**
 * The vertical's qualification fields (labels, types, units, option labels) as the client drawer
 * shows them (ADR-0019 U3). Built at build time into `virtual:orvix-brands`, like 1.8b's card
 * spec, so client code never imports a vertical config. DOM-free: the theme plugin imports it in
 * Node. Descriptions (written for the LLM) and limits stay out.
 */

export type QualificationFieldSpec =
  | { key: string; type: "text" | "date" | "boolean"; label: string }
  | { key: string; type: "integer" | "number"; label: string; unit?: string }
  | {
      key: string;
      type: "enum" | "multiEnum";
      label: string;
      options: { value: string; label: string }[];
    };

/** The vertical's qualification fields in config order (build time). */
export function qualificationSpecOf(config: VerticalConfig): QualificationFieldSpec[] {
  return config.qualification.fields.map((field): QualificationFieldSpec => {
    switch (field.type) {
      case "integer":
      case "number":
        return {
          key: field.key,
          type: field.type,
          label: field.label,
          ...(field.unit ? { unit: field.unit } : {}),
        };
      case "enum":
      case "multiEnum":
        return {
          key: field.key,
          type: field.type,
          label: field.label,
          options: field.options.map((o) => ({ value: o.value, label: o.label })),
        };
      default:
        return { key: field.key, type: field.type, label: field.label };
    }
  });
}
