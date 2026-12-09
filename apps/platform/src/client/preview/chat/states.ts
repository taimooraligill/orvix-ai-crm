import type { SlotOffer } from "@orvix-ai-crm/contracts";
import type { BookingFlow, ChatMessage, ChatStatus, ComposerNotice } from "@orvix-ai-crm/ui";
import {
  flows,
  homesExchange,
  homesFailed,
  homesQuestionOnly,
  homesSearching,
  homesStreaming,
  modelApproval,
  petsExchange,
  showingExchange,
  showingsAnswer,
  takenAlternatives,
  user,
} from "./fixtures";

/**
 * The chat state registry (ADR-0018 §9; design-system §15): one entry per widget state, each
 * reachable at `/__preview/chat/<id>` in both hosts (`?host=hero|drawer`). It drives the preview
 * pages and the 1.8a gate checker now, and the 1.13 gallery and 1.14 matrix later. A test asserts
 * the 19 IDs and that every state builds.
 */

export const CHAT_HOSTS = ["hero", "drawer"] as const;
export type ChatHost = (typeof CHAT_HOSTS)[number];

export interface ChatView {
  messages: ChatMessage[];
  status: ChatStatus;
  flows?: Record<string, BookingFlow>;
  extraOffers?: SlotOffer[];
  replay?: { reason: "scenario" | "budget"; label: string | null } | null;
  notice?: ComposerNotice | null;
  draft?: string;
  /** Opened after render, for overlay screenshots. */
  open?: "source";
}

export interface ChatState {
  id: string;
  title: string;
  description: string;
  /** Extra looks of the same state (`?variant=`). */
  variants?: readonly { id: string; title: string }[];
  build: (variant: string | null) => ChatView;
}

export const CHAT_STATES: readonly ChatState[] = [
  {
    id: "idle",
    title: "Idle",
    description: "An empty conversation: the disclosure, an intro and suggested questions.",
    build: () => ({ messages: [], status: "ready" }),
  },
  {
    id: "thinking",
    title: "Thinking",
    description: "Sent, before the first token: three dots, or a tool row while a tool runs.",
    variants: [{ id: "tool", title: "Tool running" }],
    build: (variant) =>
      variant === "tool"
        ? { messages: homesSearching(), status: "streaming" }
        : { messages: homesQuestionOnly(), status: "submitted" },
  },
  {
    id: "streaming",
    title: "Streaming",
    description:
      "Mid-answer: a caret, a cut-off citation marker hidden, chips numbered before their sources arrive, Stop in the composer.",
    build: () => ({ messages: homesStreaming(), status: "streaming" }),
  },
  {
    id: "stopped",
    title: "Stopped",
    description: "The visitor pressed Stop: the partial answer stays, marked Stopped.",
    build: () => ({ messages: homesStreaming(true), status: "ready" }),
  },
  {
    id: "citations",
    title: "Citations",
    description:
      "A grounded answer with a list, bold and italic, numbered source chips and the Sources line.",
    variants: [{ id: "source-open", title: "Source popover open" }],
    build: (variant) => ({
      messages: showingsAnswer(),
      status: "ready",
      open: variant === "source-open" ? "source" : undefined,
    }),
  },
  {
    id: "property-cards",
    title: "Property cards",
    description:
      "Search results as cards with photo credits; the second photo is withdrawn and shows the fallback.",
    build: () => ({ messages: homesExchange({ withdrawn: true }), status: "ready" }),
  },
  {
    id: "slot-picker",
    title: "Slot picker",
    description: "Server offers grouped by day, with the agent shown once.",
    build: () => ({ messages: showingExchange(), status: "ready" }),
  },
  {
    id: "approval",
    title: "Approval card",
    description:
      "A time was chosen: the server-verified slot, agent and property, the visitor's details, Book and Not now.",
    variants: [
      { id: "model", title: "Asked by the assistant (read-only details)" },
      { id: "unverified", title: "A time the server never offered (Approve disabled)" },
    ],
    build: (variant) =>
      variant === "model" || variant === "unverified"
        ? { messages: modelApproval(variant === "unverified"), status: "ready" }
        : { messages: showingExchange(), status: "ready", flows: flows.approval },
  },
  {
    id: "approval-busy",
    title: "Approval busy",
    description: "After Book: the ring turns and the button reads Booking…",
    build: () => ({ messages: showingExchange(), status: "ready", flows: flows.approvalBusy }),
  },
  {
    id: "booked",
    title: "Booked",
    description: "The check medallion, the reference and Undo for 10 seconds.",
    variants: [{ id: "undone", title: "After Undo" }],
    build: (variant) => ({
      messages: showingExchange(),
      status: "ready",
      flows: variant === "undone" ? flows.undone : flows.booked,
    }),
  },
  {
    id: "declined",
    title: "Declined",
    description: "Not now: No booking made.",
    build: () => ({ messages: showingExchange(), status: "ready", flows: flows.declined }),
  },
  {
    id: "slot-taken",
    title: "Slot taken",
    description:
      "The time went while confirming: three alternatives; choosing one returns to pending.",
    build: () => ({
      messages: showingExchange(),
      status: "ready",
      flows: flows.slotTaken,
      extraOffers: takenAlternatives,
    }),
  },
  {
    id: "replay",
    title: "Replay",
    description: "A sample conversation replayed from a recording, always labelled Replay.",
    build: () => ({
      messages: homesExchange(),
      status: "ready",
      replay: { reason: "scenario", label: "Sample conversation · Ask about homes" },
    }),
  },
  {
    id: "replay-budget",
    title: "Replay (budget)",
    description: "Live answers are paused for the day: the banner explains, Replay is labelled.",
    build: () => ({
      messages: petsExchange(),
      status: "ready",
      replay: { reason: "budget", label: null },
    }),
  },
  {
    id: "rate-limited",
    title: "Rate limited",
    description: "Sending pauses with the wait shown; the draft is kept and still editable.",
    build: () => ({
      messages: petsExchange(),
      status: "ready",
      notice: { kind: "rate-limited", retryAfterSec: 42 },
      draft: "Is there a pet deposit for a small dog?",
    }),
  },
  {
    id: "turnstile",
    title: "Human check",
    description:
      "Before the first live answer: the reserved 300×65 box, then a failure with Try again.",
    variants: [{ id: "failed", title: "Check failed" }],
    build: (variant) => ({
      messages: [],
      status: "ready",
      notice: { kind: "turnstile", phase: variant === "failed" ? "failed" : "checking" },
      draft: "Do you have any 3-bedroom homes near Decatur?",
    }),
  },
  {
    id: "error",
    title: "Error",
    description: "The answer failed mid-stream: an inline alert with Retry.",
    build: () => ({ messages: homesFailed(), status: "error" }),
  },
  {
    id: "offline",
    title: "Offline",
    description: "The message wasn't sent: marked Not sent, with Retry.",
    build: () => ({
      messages: [user("Do you have any 3-bedroom homes near Decatur?", { unsent: true })],
      status: "error",
      notice: { kind: "offline" },
    }),
  },
  {
    id: "turn-limit",
    title: "Turn limit",
    description: "Twelve messages reached: the composer is disabled; start a new conversation.",
    build: () => ({
      messages: petsExchange(),
      status: "ready",
      notice: { kind: "turn-limit", limit: 12 },
    }),
  },
];

export function chatState(id: string): ChatState | undefined {
  return CHAT_STATES.find((s) => s.id === id);
}
