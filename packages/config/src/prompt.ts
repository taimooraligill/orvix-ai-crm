import { TERMS, type VerticalConfig } from "./schema";

/**
 * System-prompt placeholders (ADR-0013). `prompts/system.md` writes `{{brand.name}}` instead of
 * the literal name, so `white-label new` never has to edit prompts. The 3.4 prompt loader renders
 * with `renderSystemPrompt`; `white-label:validate` rejects unknown or unbalanced placeholders.
 */
const PLACEHOLDER = /\{\{\s*([A-Za-z0-9_.]+)\s*\}\}/g;

export function promptPlaceholders(config: VerticalConfig): ReadonlyMap<string, string> {
  const values = new Map<string, string>([
    ["brand.name", config.brand.name],
    ["agent.persona", config.agent.persona],
    ["agent.disclosure", config.agent.disclosure],
    ["agent.escalationMessage", config.agent.escalationMessage],
    [
      "agent.outOfScopeTopics",
      config.agent.outOfScopeTopics.map((topic) => `- ${topic}`).join("\n"),
    ],
    ["booking.timezone", config.booking.timezone],
  ]);
  for (const term of TERMS) {
    for (const [form, label] of Object.entries(config.terminology[term])) {
      if (label !== undefined) values.set(`terminology.${term}.${form}`, label);
    }
  }
  return values;
}

export interface RenderedPrompt {
  text: string;
  /** Placeholder names with no value (left in the text as written). */
  unknown: string[];
  /** A stray `{{` or `}}` that isn't part of a well-formed placeholder. */
  malformed: boolean;
}

export function renderSystemPrompt(template: string, config: VerticalConfig): RenderedPrompt {
  const values = promptPlaceholders(config);
  const unknown: string[] = [];
  const text = template.replace(PLACEHOLDER, (match, name: string) => {
    const value = values.get(name);
    if (value === undefined) {
      unknown.push(name);
      return match;
    }
    return value;
  });
  const malformed = /\{\{|\}\}/.test(template.replace(PLACEHOLDER, ""));
  return { text, unknown, malformed };
}
