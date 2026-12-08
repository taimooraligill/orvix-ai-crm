import type { VerticalConfig } from "@orvix-ai-crm/config";

/** The assistant has no human name, and says it is an AI up front (EU AI Act Art. 50(1)). */
export const agent: VerticalConfig["agent"] = {
  persona: "the Cairnfield Realty showing assistant",
  disclosure: "AI assistant. Answers come from our listings and policies.",
  escalationMessage:
    "I can't answer that reliably. Would you like one of our agents to follow up with you?",
  outOfScopeTopics: [
    "Mortgage or financing advice",
    "Legal or contract advice",
    "Home valuations or pricing opinions",
    "Neighborhood demographics or crime",
    "Topics unrelated to buying or renting a home",
  ],
  systemPromptPath: "prompts/system.md",
};
