import type { Transcript, TranscriptMessage } from "@orvix-ai-crm/contracts";
import type { TOOL_NAMES } from "@orvix-ai-crm/contracts/values";
import type { TranscriptEntry } from "@orvix-ai-crm/ui";
import type { OrvixBrand } from "../shell/brand-types";
import { term } from "../shell/brands";

/**
 * A stored conversation as the client drawer shows it (ADR-0019 §8): each message with its
 * validated citations, and the assistant's tool calls as short phrases in the brand's words.
 */

type ToolName = (typeof TOOL_NAMES)[number];
type Outcome = TranscriptMessage["toolCalls"][number]["outcome"];

export function toolActionLabel(brand: OrvixBrand, tool: ToolName, outcome: Outcome): string {
  const lower = (text: string) => text.toLocaleLowerCase(brand.locale);
  const booking = lower(term(brand, "booking", 1));
  const items = lower(term(brand, "catalogItem"));
  const article = /^[aeiou]/.test(booking) ? "an" : "a";
  if (outcome === "failed") {
    switch (tool) {
      case "search_catalog":
        return `Couldn't search ${items}`;
      case "search_knowledge_base":
        return "Couldn't search the knowledge base";
      case "check_availability":
        return "Couldn't check available times";
      default:
        return `Couldn't change the ${booking}`;
    }
  }
  switch (tool) {
    case "search_catalog":
      return `Searched ${items}`;
    case "search_knowledge_base":
      return "Checked the knowledge base";
    case "check_availability":
      return "Checked available times";
    case "book_appointment":
      return outcome === "denied"
        ? `${article[0]?.toUpperCase()}${article.slice(1)} ${booking} was offered and declined`
        : `Booked ${article} ${booking}`;
    case "reschedule_booking":
      return outcome === "denied" ? "Reschedule declined" : `Rescheduled the ${booking}`;
    default:
      return outcome === "denied" ? "Cancellation declined" : `Cancelled the ${booking}`;
  }
}

export function transcriptEntries(brand: OrvixBrand, transcript: Transcript): TranscriptEntry[] {
  return transcript.messages.map((message) => ({
    id: message.id,
    role: message.role,
    text: message.text,
    citations: message.citations,
    actions: message.toolCalls.map((call) => toolActionLabel(brand, call.name, call.outcome)),
  }));
}
