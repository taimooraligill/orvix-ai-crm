import type { ChatGalleryState, IdOf } from "./types";

/** Every state of the chat widget (design-system §11 "Chat widget"), in both hosts. */
export const CHAT = [
  {
    id: "idle",
    title: "Idle",
    description: "An empty conversation: the disclosure, an intro and suggested questions.",
  },
  {
    id: "thinking",
    title: "Thinking",
    description: "Sent, before the first token: three dots, or a tool row while a tool runs.",
    variants: [{ id: "tool", title: "Tool running" }],
  },
  {
    id: "streaming",
    title: "Streaming",
    description:
      "Mid-answer: a caret, a cut-off citation marker hidden, chips numbered before their sources arrive, Stop in the composer.",
  },
  {
    id: "stopped",
    title: "Stopped",
    description: "The visitor pressed Stop: the partial answer stays, marked Stopped.",
  },
  {
    id: "citations",
    title: "Citations",
    description:
      "A grounded answer with a list, bold and italic, numbered source chips and the Sources line.",
    variants: [{ id: "source-open", title: "Source popover open" }],
  },
  {
    id: "property-cards",
    title: "Property cards",
    description:
      "Search results as cards with photo credits; the second photo is withdrawn and shows the fallback.",
  },
  {
    id: "slot-picker",
    title: "Slot picker",
    description: "Server offers grouped by day, with the agent shown once.",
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
  },
  {
    id: "approval-busy",
    title: "Approval busy",
    description: "After Book: the ring turns and the button reads Booking…",
  },
  {
    id: "booked",
    title: "Booked",
    description: "The check medallion, the reference and Undo for 10 seconds.",
    variants: [{ id: "undone", title: "After Undo" }],
  },
  {
    id: "declined",
    title: "Declined",
    description: "Not now: No booking made.",
  },
  {
    id: "slot-taken",
    title: "Slot taken",
    description:
      "The time went while confirming: three alternatives; choosing one returns to pending.",
  },
  {
    id: "replay",
    title: "Replay",
    description: "A sample conversation replayed from a recording, always labelled Replay.",
  },
  {
    id: "replay-budget",
    title: "Replay (budget)",
    description: "Live answers are paused for the day: the banner explains, Replay is labelled.",
  },
  {
    id: "rate-limited",
    title: "Rate limited",
    description: "Sending pauses with the wait shown; the draft is kept and still editable.",
  },
  {
    id: "turnstile",
    title: "Human check",
    description:
      "Before the first live answer: the reserved 300×65 box, then a failure with Try again.",
    variants: [{ id: "failed", title: "Check failed" }],
  },
  {
    id: "error",
    title: "Error",
    description: "The answer failed mid-stream: an inline alert with Retry.",
  },
  {
    id: "offline",
    title: "Offline",
    description: "The message wasn't sent: marked Not sent, with Retry.",
  },
  {
    id: "turn-limit",
    title: "Turn limit",
    description: "Twelve messages reached: the composer is disabled; start a new conversation.",
  },
] as const satisfies readonly ChatGalleryState[];

export type ChatId = IdOf<typeof CHAT>;
