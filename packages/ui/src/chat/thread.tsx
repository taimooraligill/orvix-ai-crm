import type { Citation, SlotOffer } from "@orvix-ai-crm/contracts";
import CircleAlert from "lucide-react/icons/circle-alert";
import CircleStop from "lucide-react/icons/circle-stop";
import { useEffect, useRef, useState } from "react";
import { cn } from "../lib/cn";
import { ApprovalCard, ProgressRing } from "./approval-card";
import { type CitationContext, RichBlocks, SourcesLine } from "./citations";
import { AnswerErrorNotice } from "./notices";
import { PropertyCards } from "./property-cards";
import { type Block, citationOrder, parseRichText, plainText } from "./rich-text";
import { SlotPicker } from "./slot-picker";
import type {
  BookAppointmentToolPart,
  BookingFlow,
  CardFormatter,
  ChatMessage,
  ChatStatus,
  ChatTerms,
  ContactDraft,
} from "./types";
import { verifyApproval } from "./verify";

/**
 * The conversation (design-system §11 "Chat widget", ADR-0018). Renders message parts in order:
 * text (the safe Markdown subset with citation chips), tool progress rows, property cards, the
 * slot picker with its approval card, a model-requested approval, and failed-answer notices.
 *
 * Screen readers (U1): message text never sits in a live region. The streaming message is
 * `aria-busy`; one polite status region announces each completed answer once, plus booking
 * outcomes. Messages already present when the thread mounts aren't announced.
 */

export interface ChatThreadProps {
  messages: readonly ChatMessage[];
  status: ChatStatus;
  /** Client booking flows (D3), keyed by the slot picker's or approval's tool-call ID. */
  flows?: Readonly<Record<string, BookingFlow>>;
  /** Alternatives from a REST `SLOT_TAKEN` problem count as server offers too. */
  extraOffers?: readonly SlotOffer[];
  locale: string;
  terms: ChatTerms;
  formatCard: CardFormatter;
  /** A demo's notice in the booking form (ADR-0023). */
  contactNotice?: string | null;
  onPickSlot?: (toolCallId: string, slot: SlotOffer) => void;
  onApprove?: (toolCallId: string, contact: ContactDraft) => void;
  onDecline?: (toolCallId: string) => void;
  onUndo?: (toolCallId: string) => void;
  onRetry?: () => void;
  onSuggestion?: (text: string) => void;
}

export function ChatThread(props: ChatThreadProps) {
  const { messages, status, terms, locale } = props;
  const last = messages.at(-1);
  const busy = status === "submitted" || status === "streaming";
  const thinking =
    status === "submitted" &&
    (last === undefined || last.role === "user" || last.parts.length === 0);
  return (
    <>
      <ol className="m-0 grid list-none gap-3 p-0">
        {messages.map((message) =>
          message.role === "user" ? (
            <VisitorMessage key={message.id} message={message} />
          ) : message.parts.length === 0 ? null : (
            <AssistantMessage
              key={message.id}
              {...props}
              message={message}
              streaming={busy && message === last}
            />
          ),
        )}
        {thinking ? (
          <li className="grid justify-items-start">
            <span className="sr-only">Assistant:</span>
            <div
              data-slot="thinking"
              className="rounded-surface rounded-es-md border border-border bg-surface-2 px-3.5 py-2"
            >
              <span className="chat-dots" aria-hidden="true">
                <span />
                <span />
                <span />
              </span>
              <span className="sr-only">Thinking</span>
            </div>
          </li>
        ) : null}
      </ol>
      <Announcer
        messages={messages}
        status={status}
        flows={props.flows}
        terms={terms}
        locale={locale}
      />
    </>
  );
}

function VisitorMessage({ message }: { message: ChatMessage }) {
  const text = message.parts.flatMap((p) => (p.type === "text" ? [p.text] : [])).join("\n");
  return (
    <li data-slot="visitor-message" className="grid justify-items-end gap-1">
      <span className="sr-only">You:</span>
      <p
        className={cn(
          "m-0 max-w-[85%] whitespace-pre-wrap break-words rounded-surface rounded-ee-md px-3.5 py-2.5 text-ui",
          // Unsent: an outlined bubble at full contrast (opacity failed contrast in light mode).
          message.unsent
            ? "border border-primary border-dashed bg-surface text-foreground"
            : "bg-primary text-primary-foreground",
        )}
      >
        {text}
      </p>
      {message.unsent ? (
        <p className="m-0 inline-flex items-center gap-1 text-caption text-danger-text">
          <CircleAlert aria-hidden="true" className="size-3.5" />
          Not sent
        </p>
      ) : null}
    </li>
  );
}

function citationContext(
  message: ChatMessage,
  blocks: readonly Block[][],
  pending: boolean,
  terms: ChatTerms,
): CitationContext {
  const order = citationOrder(blocks.flat());
  const targets = new Map<string, Citation>();
  for (const part of message.parts) {
    if (part.type === "data-citations") for (const c of part.data.items) targets.set(c.handle, c);
  }
  // Once the message is done, unresolved markers are dropped, so numbering skips them.
  const numbered = pending ? order : order.filter((h) => targets.has(h));
  return {
    numberOf: (handle) => {
      const i = numbered.indexOf(handle);
      return i === -1 ? undefined : i + 1;
    },
    targetOf: (handle) => targets.get(handle),
    pending,
    catalogItemLabel: terms.catalogItem,
  };
}

function AssistantMessage(props: ChatThreadProps & { message: ChatMessage; streaming: boolean }) {
  const { message, streaming, terms, locale, formatCard, messages } = props;
  const textParts = message.parts.flatMap((p, i) => (p.type === "text" ? [{ p, i }] : []));
  // A stopped or failed answer can end mid-marker, like a streaming one: hide the cut-off marker.
  const cut =
    message.stopped === true ||
    message.parts.some((p) => p.type === "data-notice" && p.data.level === "error");
  const blocks = textParts.map(({ p }) =>
    parseRichText(p.text, { streaming: cut || (streaming && p.state === "streaming") }),
  );
  const context = citationContext(message, blocks, streaming, terms);
  const lastText = textParts.at(-1)?.i;
  const isLast = messages.at(-1) === message;
  return (
    <li
      data-slot="assistant-message"
      aria-busy={streaming || undefined}
      className="grid min-w-0 justify-items-start gap-2"
    >
      <span className="sr-only">Assistant:</span>
      {message.parts.map((part, i) => {
        const key = "toolCallId" in part ? part.toolCallId : `${part.type}-${i}`;
        switch (part.type) {
          case "text": {
            const index = textParts.findIndex((t) => t.i === i);
            const own = blocks[index] ?? [];
            if (own.length === 0 && !(streaming && i === lastText)) return null;
            return (
              <div
                key={key}
                data-slot="assistant-text"
                className="grid max-w-[92%] gap-2 rounded-surface rounded-es-md border border-border bg-surface-2 px-3.5 py-2.5 text-foreground text-ui"
              >
                <RichBlocks
                  blocks={own}
                  context={context}
                  caret={streaming && i === lastText && part.state === "streaming"}
                  caretKey={part.text.length}
                  keepCaretSpace={i === lastText}
                />
                {streaming ? null : <SourcesLine handles={citationOrder(own)} context={context} />}
              </div>
            );
          }
          case "tool-search_catalog":
            return part.output ? (
              part.output.items.length > 0 ? (
                <PropertyCards
                  key={key}
                  label={`${part.output.items.length} ${part.output.items.length === 1 ? terms.catalogItem : terms.catalogItems}`.toLocaleLowerCase(
                    locale,
                  )}
                  cards={part.output.items.map((item) => formatCard(item.card))}
                />
              ) : null
            ) : part.state === "output-error" ? null : (
              <ToolRow
                key={key}
                label={`Searching ${terms.catalogItems.toLocaleLowerCase(locale)}…`}
              />
            );
          case "tool-search_knowledge_base":
            return part.output || part.state === "output-error" ? null : (
              <ToolRow key={key} label="Checking our guides…" />
            );
          case "tool-check_availability":
            return <Availability key={key} {...props} part={part} />;
          case "tool-book_appointment":
            return <ModelApproval key={key} {...props} part={part} />;
          case "data-notice":
            return part.data.level === "error" ? (
              <AnswerErrorNotice
                key={key}
                message={part.data.message}
                onRetry={isLast ? props.onRetry : undefined}
              />
            ) : (
              <p key={key} className="m-0 text-caption text-muted-foreground">
                {part.data.message}
              </p>
            );
          default:
            // `data-citations` feeds the chips above; it has no view of its own.
            return null;
        }
      })}
      {message.parts.map((part) =>
        part.type === "tool-check_availability" ? (
          <PickerApproval key={`approval-${part.toolCallId}`} {...props} callId={part.toolCallId} />
        ) : null,
      )}
      {message.stopped ? (
        <p
          data-slot="stopped"
          className="m-0 inline-flex items-center gap-1.5 text-caption text-muted-foreground"
        >
          <CircleStop aria-hidden="true" className="size-3.5" />
          Stopped
        </p>
      ) : null}
    </li>
  );
}

function ToolRow({ label }: { label: string }) {
  return (
    <p
      data-slot="tool-progress"
      className="m-0 inline-flex items-center gap-2 rounded-capsule border border-border bg-surface-2 px-3 py-1.5 text-muted-foreground text-small"
    >
      <ProgressRing className="text-link" />
      {label}
    </p>
  );
}

function Availability(
  props: ChatThreadProps & {
    message: ChatMessage;
    part: Extract<ChatMessage["parts"][number], { type: "tool-check_availability" }>;
  },
) {
  const { part, terms, locale, flows, onPickSlot, onSuggestion } = props;
  const output = part.output;
  if (output === undefined) {
    return part.state === "output-error" ? null : <ToolRow label="Checking times…" />;
  }
  if (output.status === "needs_clarification") {
    return (
      <div className="grid gap-2">
        <p className="m-0 max-w-[92%] rounded-surface rounded-es-md border border-border bg-surface-2 px-3.5 py-2.5 text-foreground text-ui">
          {output.question}
        </p>
        <Suggestions items={output.options} onPick={onSuggestion} label="Suggested answers" />
      </div>
    );
  }
  if (output.status === "rejected") {
    return <p className="m-0 text-muted-foreground text-small">{output.message}</p>;
  }
  if (output.slots.length === 0) {
    return (
      <p className="m-0 text-muted-foreground text-small">
        No free times in that range. Ask for another day.
      </p>
    );
  }
  const flow = flows?.[part.toolCallId];
  const selected =
    flow && (flow.phase === "pending" || flow.phase === "busy") ? flow.slotToken : null;
  const closed = flow?.phase === "booked" || flow?.phase === "undone";
  return (
    <div className="grid w-full gap-2">
      <SlotPicker
        slots={output.slots}
        locale={locale}
        selected={selected}
        disabled={flow?.phase === "busy" || closed}
        onPick={(slot) => onPickSlot?.(part.toolCallId, slot)}
        label={`Available ${terms.booking.toLocaleLowerCase(locale)} times`}
      />
    </div>
  );
}

/**
 * The approval card for a time chosen in a picker (D3). It sits at the end of the picker's message,
 * after the assistant's text, so the explanation stays next to the times it describes.
 */
function PickerApproval(props: ChatThreadProps & { callId: string }) {
  const { callId, flows, messages, extraOffers, terms, locale } = props;
  const flow = flows?.[callId];
  if (flow === undefined) return null;
  return (
    <ApprovalCard
      flow={flow}
      verified={
        flow.phase === "pending" || flow.phase === "busy"
          ? verifyApproval(
              { slotToken: flow.slotToken, listingId: flow.listingId },
              messages,
              extraOffers,
            )
          : { slot: null, listing: null, problem: null }
      }
      contactNotice={props.contactNotice}
      terms={terms}
      locale={locale}
      onApprove={(contact) => props.onApprove?.(callId, contact)}
      onDecline={() => props.onDecline?.(callId)}
      onUndo={() => props.onUndo?.(callId)}
      onPickAlternative={(slot) => props.onPickSlot?.(callId, slot)}
      reveal
    />
  );
}

/** A `book_appointment` call from the model: the same card, details read-only (D3). */
function ModelApproval(props: ChatThreadProps & { part: BookAppointmentToolPart }) {
  const { part, flows, messages, extraOffers, terms, locale } = props;
  const input = part.input;
  if (input === undefined) return <ToolRow label="Preparing your booking…" />;
  const contact: ContactDraft = { name: input.name, email: input.email, phone: input.phone ?? "" };
  const flow: BookingFlow =
    flows?.[part.toolCallId] ??
    (part.state === "output-denied"
      ? { phase: "declined" }
      : part.output?.status === "confirmed"
        ? {
            phase: "booked",
            booking: part.output.booking,
            email: input.email,
            undoSecondsLeft: null,
          }
        : part.output?.status === "slot_taken"
          ? {
              phase: "slot_taken",
              alternatives: part.output.alternatives,
              contact,
              contactMode: "read",
              listingId: null,
            }
          : {
              phase: part.state === "approval-responded" ? "busy" : "pending",
              slotToken: input.slotToken,
              contact,
              contactMode: "read",
              listingId: null,
            });
  const verified =
    flow.phase === "pending" || flow.phase === "busy"
      ? verifyApproval(
          { slotToken: flow.slotToken, itemRef: input.itemRef, listingId: flow.listingId },
          messages,
          extraOffers,
        )
      : { slot: null, listing: null, problem: null };
  return (
    <ApprovalCard
      flow={flow}
      verified={verified}
      contactNotice={props.contactNotice}
      terms={terms}
      locale={locale}
      onApprove={(c) => props.onApprove?.(part.toolCallId, c)}
      onDecline={() => props.onDecline?.(part.toolCallId)}
      onUndo={() => props.onUndo?.(part.toolCallId)}
      onPickAlternative={(slot) => props.onPickSlot?.(part.toolCallId, slot)}
    />
  );
}

export function Suggestions({
  items,
  onPick,
  label,
}: {
  items: readonly string[];
  onPick?: (text: string) => void;
  label: string;
}) {
  if (items.length === 0) return null;
  return (
    <ul aria-label={label} className="m-0 flex list-none flex-wrap gap-1.5 p-0">
      {items.map((item) => (
        <li key={item}>
          <button
            type="button"
            data-slot="suggestion"
            onClick={() => onPick?.(item)}
            className="btn-smoked inline-flex h-8 items-center rounded-capsule px-3 font-[560] text-foreground text-small pointer-coarse:h-11"
          >
            {item}
          </button>
        </li>
      ))}
    </ul>
  );
}

// ── Announcements (U1) ──

function summary(message: ChatMessage, terms: ChatTerms, locale: string): string {
  const texts = message.parts.flatMap((p) => (p.type === "text" ? [p.text] : []));
  const blocks = texts.map((t) => parseRichText(t));
  const targets = new Set(
    message.parts.flatMap((p) =>
      p.type === "data-citations" ? p.data.items.map((c) => c.handle) : [],
    ),
  );
  const order = citationOrder(blocks.flat()).filter((h) => targets.has(h));
  const numberOf = (h: string) => {
    const i = order.indexOf(h);
    return i === -1 ? undefined : i + 1;
  };
  const sentences = blocks.map((b) => plainText(b, numberOf)).filter(Boolean);
  for (const part of message.parts) {
    if (part.type === "tool-search_catalog" && part.output) {
      const n = part.output.items.length;
      sentences.push(
        `${n} ${(n === 1 ? terms.catalogItem : terms.catalogItems).toLocaleLowerCase(locale)} found.`,
      );
    }
    if (part.type === "tool-check_availability" && part.output?.status === "ok") {
      sentences.push(`${part.output.slots.length} times available.`);
    }
    if (part.type === "tool-book_appointment" && part.state === "approval-requested") {
      sentences.push(`Please confirm the ${terms.booking.toLocaleLowerCase(locale)}.`);
    }
    if (part.type === "data-notice" && part.data.level === "error")
      sentences.push(part.data.message);
  }
  if (message.stopped) sentences.push("Stopped.");
  return sentences.join(" ");
}

function flowSummary(flow: BookingFlow, terms: ChatTerms, locale: string): string | null {
  switch (flow.phase) {
    case "booked":
      return `${terms.booking} booked. Reference ${flow.booking.refCode}.`;
    case "undone":
      return `${terms.booking} cancelled.`;
    case "declined":
      return "No booking made.";
    case "slot_taken":
      return `That time was just taken. ${flow.alternatives.length} other times are available.`;
    case "busy":
      return `Booking the ${terms.booking.toLocaleLowerCase(locale)}…`;
    default:
      return null;
  }
}

function Announcer({
  messages,
  status,
  flows,
  terms,
  locale,
}: Pick<ChatThreadProps, "messages" | "status" | "flows" | "terms" | "locale">) {
  const [text, setText] = useState("");
  const announced = useRef<Set<string> | null>(null);
  const phases = useRef<Map<string, string> | null>(null);
  const busy = status === "submitted" || status === "streaming";

  useEffect(() => {
    const last = messages.at(-1);
    const done = messages.filter((m) => m.role === "assistant" && !(busy && m === last));
    if (announced.current === null) {
      // First render: history isn't announced.
      announced.current = new Set(done.map((m) => m.id));
      return;
    }
    const fresh = done.filter((m) => !announced.current?.has(m.id));
    if (fresh.length === 0) return;
    for (const m of fresh) announced.current.add(m.id);
    const said = fresh
      .map((m) => summary(m, terms, locale))
      .filter(Boolean)
      .join(" ");
    if (said) setText(`Assistant: ${said}`);
  }, [messages, busy, terms, locale]);

  useEffect(() => {
    const entries = Object.entries(flows ?? {});
    if (phases.current === null) {
      phases.current = new Map(entries.map(([id, f]) => [id, f.phase]));
      return;
    }
    for (const [id, flow] of entries) {
      if (phases.current.get(id) === flow.phase) continue;
      phases.current.set(id, flow.phase);
      const said = flowSummary(flow, terms, locale);
      if (said) setText(said);
    }
  }, [flows, terms, locale]);

  return (
    <div role="status" data-slot="chat-announcer" className="sr-only">
      {text}
    </div>
  );
}
