import type { SlotOffer } from "@orvix-ai-crm/contracts";
import type { BookingFlow, ChatMessage, ChatStatus, ComposerNotice } from "@orvix-ai-crm/ui";
import { CHAT, type ChatId } from "../gallery/chat";
import { withBuilders } from "../gallery/types";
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

const BUILDERS: Readonly<Record<ChatId, ChatState["build"]>> = {
  idle: () => ({ messages: [], status: "ready" }),
  thinking: (variant) =>
    variant === "tool"
      ? { messages: homesSearching(), status: "streaming" }
      : { messages: homesQuestionOnly(), status: "submitted" },
  streaming: () => ({ messages: homesStreaming(), status: "streaming" }),
  stopped: () => ({ messages: homesStreaming(true), status: "ready" }),
  citations: (variant) => ({
    messages: showingsAnswer(),
    status: "ready",
    open: variant === "source-open" ? "source" : undefined,
  }),
  "property-cards": () => ({ messages: homesExchange({ withdrawn: true }), status: "ready" }),
  "slot-picker": () => ({ messages: showingExchange(), status: "ready" }),
  approval: (variant) =>
    variant === "model" || variant === "unverified"
      ? { messages: modelApproval(variant === "unverified"), status: "ready" }
      : { messages: showingExchange(), status: "ready", flows: flows.approval },
  "approval-busy": () => ({
    messages: showingExchange(),
    status: "ready",
    flows: flows.approvalBusy,
  }),
  booked: (variant) => ({
    messages: showingExchange(),
    status: "ready",
    flows: variant === "undone" ? flows.undone : flows.booked,
  }),
  declined: () => ({ messages: showingExchange(), status: "ready", flows: flows.declined }),
  "slot-taken": () => ({
    messages: showingExchange(),
    status: "ready",
    flows: flows.slotTaken,
    extraOffers: takenAlternatives,
  }),
  replay: () => ({
    messages: homesExchange(),
    status: "ready",
    replay: { reason: "scenario", label: "Sample conversation · Ask about homes" },
  }),
  "replay-budget": () => ({
    messages: petsExchange(),
    status: "ready",
    replay: { reason: "budget", label: null },
  }),
  "rate-limited": () => ({
    messages: petsExchange(),
    status: "ready",
    notice: { kind: "rate-limited", retryAfterSec: 42 },
    draft: "Is there a pet deposit for a small dog?",
  }),
  turnstile: (variant) => ({
    messages: [],
    status: "ready",
    notice: { kind: "turnstile", phase: variant === "failed" ? "failed" : "checking" },
    draft: "Do you have any 3-bedroom homes near Decatur?",
  }),
  error: () => ({ messages: homesFailed(), status: "error" }),
  offline: () => ({
    messages: [user("Do you have any 3-bedroom homes near Decatur?", { unsent: true })],
    status: "error",
    notice: { kind: "offline" },
  }),
  "turn-limit": () => ({
    messages: petsExchange(),
    status: "ready",
    notice: { kind: "turn-limit", limit: 12 },
  }),
};

export const CHAT_STATES: readonly ChatState[] = withBuilders<
  (typeof CHAT)[number],
  ChatState["build"]
>(CHAT, BUILDERS);

export function chatState(id: string): ChatState | undefined {
  return CHAT_STATES.find((s) => s.id === id);
}
