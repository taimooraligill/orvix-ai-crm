import type {
  BookAppointmentInput,
  BookAppointmentOutput,
  Booking,
  CatalogCard,
  ChatMessageMetadata,
  CheckAvailabilityOutput,
  CitationsPart,
  MediaImage,
  NoticePart,
  SearchCatalogOutput,
  SearchKnowledgeBaseOutput,
  SlotOffer,
} from "@orvix-ai-crm/contracts";

/**
 * The chat widget's view model (ADR-0018 D2). Messages and parts are shaped like AI SDK 7
 * `UIMessage` parts (`text`, `tool-<name>` with the SDK's state names, `data-<name>`), so step 3.6
 * can map `useChat` onto them with a thin adapter. Contracts are imported as types only (ADR-0014
 * U2): no Zod reaches the widget.
 */

/** AI SDK tool-part states (approval states included; see ADR-0018 "Facts checked"). */
export type ToolPartState =
  | "input-streaming"
  | "input-available"
  | "approval-requested"
  | "approval-responded"
  | "output-available"
  | "output-error"
  | "output-denied";

interface ToolPart<Name extends string, Input, Output> {
  type: `tool-${Name}`;
  toolCallId: string;
  state: ToolPartState;
  input?: Input;
  output?: Output;
  errorText?: string;
  /** Present once the server asked for approval (`approval-requested` and later). */
  approval?: { id: string; approved?: boolean; reason?: string };
}

export type SearchCatalogToolPart = ToolPart<"search_catalog", unknown, SearchCatalogOutput>;
export type SearchKnowledgeToolPart = ToolPart<
  "search_knowledge_base",
  unknown,
  SearchKnowledgeBaseOutput
>;
export type CheckAvailabilityToolPart = ToolPart<
  "check_availability",
  unknown,
  CheckAvailabilityOutput
>;
export type BookAppointmentToolPart = ToolPart<
  "book_appointment",
  BookAppointmentInput,
  BookAppointmentOutput
>;

export interface TextPart {
  type: "text";
  text: string;
  /** `streaming` while tokens arrive; absent or `done` once finished. */
  state?: "streaming" | "done";
}

export interface CitationsDataPart {
  type: "data-citations";
  id?: string;
  data: CitationsPart;
}

export interface NoticeDataPart {
  type: "data-notice";
  id?: string;
  data: NoticePart;
}

export type ChatPart =
  | TextPart
  | SearchCatalogToolPart
  | SearchKnowledgeToolPart
  | CheckAvailabilityToolPart
  | BookAppointmentToolPart
  | CitationsDataPart
  | NoticeDataPart;

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  parts: ChatPart[];
  metadata?: ChatMessageMetadata;
  /** Client only: Stop was pressed while this message streamed (U2). */
  stopped?: boolean;
  /** Client only: a visitor message that couldn't be sent (offline). */
  unsent?: boolean;
}

/** `useChat`'s status names. */
export type ChatStatus = "ready" | "submitted" | "streaming" | "error";

// ── Booking from the slot picker (D3): a client-side flow keyed by the picker's tool-call ID ──

export interface ContactDraft {
  name: string;
  email: string;
  phone: string;
}

export type BookingFlow =
  | {
      phase: "pending" | "busy";
      slotToken: string;
      contact: ContactDraft;
      /** `read` when the details came from the model's `book_appointment` call. */
      contactMode: "edit" | "read";
      /** The listing the showing is for (a catalog item ID from a search result), if any. */
      listingId: string | null;
      /** Why the last attempt failed (network, an expired time); the details are kept (1.8b). */
      error?: string | null;
    }
  | {
      phase: "slot_taken";
      /** Server alternatives (from the `SLOT_TAKEN` problem or the tool output). */
      alternatives: SlotOffer[];
      contact: ContactDraft;
      contactMode: "edit" | "read";
      listingId: string | null;
    }
  | { phase: "booked"; booking: Booking; email: string; undoSecondsLeft: number | null }
  | { phase: "undone"; booking: Booking }
  | { phase: "declined" };

// ── Display shapes formatted by the host (the vertical's card spec and locale) ──

export interface PropertyCardView {
  id: string;
  title: string;
  priceLabel: string;
  /** Up to 3 facts, e.g. "3 bedrooms", "2 bathrooms", "1,850 sq ft". */
  factLabels: string[];
  locationLabel: string | null;
  cover: MediaImage | null;
  hasVideo: boolean;
}

/** Vertical vocabulary the widget needs, in the brand's locale (no brand literals in components). */
export interface ChatTerms {
  /** The booking noun, singular, e.g. "Showing". */
  booking: string;
  /** The catalog noun, singular and plural, e.g. "Property" / "Properties". */
  catalogItem: string;
  catalogItems: string;
}

export type CardFormatter = (card: CatalogCard) => PropertyCardView;
