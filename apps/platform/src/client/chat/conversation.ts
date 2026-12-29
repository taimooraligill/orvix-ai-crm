import type {
  Booking,
  BookingCreateRequest,
  ChatRequest,
  ErrorCode,
  Problem,
  SlotOffer,
} from "@orvix-ai-crm/contracts";
import {
  type BookingFlow,
  type ChatMessage,
  type ChatPart,
  type ChatStatus,
  type ComposerNotice,
  type ContactDraft,
  defaultListingId,
  searchedListings,
} from "@orvix-ai-crm/ui";
import { applyChunk, readSse, type StreamState, settleText, startStream } from "./stream";

/**
 * One conversation and everything that can happen to it (ADR-0018 D2, D3, D7, U1, U2): send, Stop,
 * Retry (the draft is kept), a model's booking approval or denial, a time picked from the slot
 * picker and booked through the REST twin with Undo for 10 s, Replay labels, the human check, the
 * rate limit, offline and the turn limit. Framework-free behind `subscribe` / `getSnapshot`
 * (`useSyncExternalStore`), so a host can unmount and remount the widget (the workspace drawer
 * across pages and panel toggles) without losing anything. Network, timers and the human check
 * are injected, so node tests drive every path.
 */

export interface ConversationSnapshot {
  readonly conversationId: string;
  readonly messages: readonly ChatMessage[];
  readonly status: ChatStatus;
  /** Client booking flows (D3), keyed by the picker's or the approval's tool-call ID. */
  readonly flows: Readonly<Record<string, BookingFlow>>;
  /** Alternatives from a REST `SLOT_TAKEN` problem (server offers too). */
  readonly extraOffers: readonly SlotOffer[];
  readonly notice: ComposerNotice | null;
  /** Replay is always labelled (ADR-0006): set from the answers' metadata. */
  readonly replay: { reason: "scenario" | "budget"; label: string | null } | null;
  /** A message the server refused, to put back into the composer once per `key` (U2). */
  readonly restore: { text: string; key: number } | null;
}

export type ConversationEvent =
  | { type: "booked"; booking: Booking; undo: () => void }
  | { type: "undone"; booking: Booking };

export interface ConversationDeps {
  fetch: typeof fetch;
  uuid: () => string;
  setInterval: (run: () => void, ms: number) => unknown;
  clearInterval: (handle: unknown) => void;
  isOnline: () => boolean;
  /** The human check before a conversation's first live turn (C2.5; Turnstile in 3.8). */
  humanCheck: (signal: AbortSignal) => Promise<string | null>;
  /** Shown next to the Replay badge (the drawer's row, the hero's first line). */
  replayLabel: string;
  /** What the booking form opens with: a demo's sample details, or nothing (ADR-0023). */
  contact: ContactDraft;
  turnLimit: number;
  undoSeconds?: number;
  /**
   * The tab's writes registry (1.9b, the workspace only): a booking is opened as pending before
   * its request and closed with its IDs, so its realtime events don't raise a second toast.
   */
  writes?: { begin(): (ids?: readonly (string | null | undefined)[]) => void };
}

type Job =
  | { kind: "message"; userId: string; text: string; checked?: boolean }
  | {
      kind: "approval";
      messageId: string;
      toolCallId: string;
      approvalId: string;
      approved: boolean;
    };

type PendingFlow = Extract<BookingFlow, { slotToken: string }>;
type Patch = { -readonly [K in keyof ConversationSnapshot]?: ConversationSnapshot[K] };

const UNDO_SECONDS = 10;
const DROPPED = "The connection dropped before the answer finished.";
const UNREACHABLE = "We couldn't reach the assistant. Try again in a moment.";

const isProblem = (value: unknown): value is Problem =>
  typeof value === "object" &&
  value !== null &&
  typeof (value as { code?: unknown }).code === "string" &&
  typeof (value as { title?: unknown }).title === "string";

async function problemOf(response: Response): Promise<Problem | null> {
  try {
    const body: unknown = await response.json();
    return isProblem(body) ? body : null;
  } catch {
    return null;
  }
}

/** A client-side `data-notice` (the answer failed before or while streaming). */
function errorPart(message: string, code: ErrorCode = "UNAVAILABLE"): ChatPart {
  return {
    type: "data-notice",
    data: { level: "error", code, message, retryAfterSec: null },
  };
}

function toolPart(messages: readonly ChatMessage[], toolCallId: string) {
  for (const message of messages) {
    for (const part of message.parts) {
      if ("toolCallId" in part && part.toolCallId === toolCallId) return { message, part };
    }
  }
  return undefined;
}

export class Conversation {
  private snapshot: ConversationSnapshot;
  private readonly listeners = new Set<() => void>();
  private readonly eventListeners = new Set<(event: ConversationEvent) => void>();
  private abort: AbortController | null = null;
  private streamingId: string | null = null;
  private lastFailed: Job | null = null;
  private turnstileToken: string | null = null;
  /** What the booking form opens with; then what the visitor last sent. */
  private contact: ContactDraft;
  private draftText = "";
  private restoreKey = 0;
  private noticeTimer: unknown = null;
  private readonly undoTimers = new Map<string, unknown>();
  private readonly undoing = new Set<string>();
  private readonly bookingKeys = new Map<string, { fingerprint: string; key: string }>();

  constructor(private readonly deps: ConversationDeps) {
    this.contact = deps.contact;
    this.snapshot = this.fresh();
  }

  // ── Store ─────────────────────────────────────────────────────────────────────────────────

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  readonly getSnapshot = (): ConversationSnapshot => this.snapshot;

  /** Booking outcomes, for a host's toast (the workspace; D7). */
  on(listener: (event: ConversationEvent) => void): () => void {
    this.eventListeners.add(listener);
    return () => this.eventListeners.delete(listener);
  }

  /** The composer's text, kept while the widget is unmounted. */
  get draft(): string {
    return this.draftText;
  }

  setDraft(text: string): void {
    this.draftText = text;
  }

  private fresh(): ConversationSnapshot {
    return {
      conversationId: this.deps.uuid(),
      messages: [],
      status: "ready",
      flows: {},
      extraOffers: [],
      notice: null,
      replay: null,
      restore: null,
    };
  }

  private set(patch: Partial<ConversationSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...patch };
    for (const listener of this.listeners) listener();
  }

  private emit(event: ConversationEvent): void {
    for (const listener of this.eventListeners) listener(event);
  }

  private setMessage(message: ChatMessage, patch: Partial<ConversationSnapshot> = {}): void {
    const messages = this.snapshot.messages.map((m) => (m.id === message.id ? message : m));
    this.set({ ...patch, messages });
  }

  private setFlow(toolCallId: string, flow: BookingFlow): void {
    this.set({ flows: { ...this.snapshot.flows, [toolCallId]: flow } });
  }

  private setToolPart(toolCallId: string, patch: Record<string, unknown>): void {
    const found = toolPart(this.snapshot.messages, toolCallId);
    if (!found) return;
    this.setMessage({
      ...found.message,
      parts: found.message.parts.map((p) =>
        "toolCallId" in p && p.toolCallId === toolCallId ? ({ ...p, ...patch } as ChatPart) : p,
      ),
    });
  }

  private get busy(): boolean {
    return this.snapshot.status === "submitted" || this.snapshot.status === "streaming";
  }

  private restoreDraft(text: string): void {
    this.draftText = text;
    this.restoreKey += 1;
    this.set({ restore: { text, key: this.restoreKey } });
  }

  private countdown(notice: Extract<ComposerNotice, { kind: "rate-limited" }>): void {
    this.deps.clearInterval(this.noticeTimer);
    this.set({ notice });
    this.noticeTimer = this.deps.setInterval(() => {
      const current = this.snapshot.notice;
      if (current?.kind !== "rate-limited") return this.deps.clearInterval(this.noticeTimer);
      if (current.retryAfterSec <= 1) {
        this.deps.clearInterval(this.noticeTimer);
        this.set({ notice: null });
      } else {
        this.set({ notice: { ...current, retryAfterSec: current.retryAfterSec - 1 } });
      }
    }, 1000);
  }

  // ── Visitor actions ───────────────────────────────────────────────────────────────────────

  /** Sends a message. `false` when sending is blocked (an answer streams, or a notice waits). */
  send(text: string): boolean {
    const trimmed = text.trim();
    if (trimmed === "" || this.busy || this.snapshot.notice !== null) return false;
    const user: ChatMessage = {
      id: this.deps.uuid(),
      role: "user",
      parts: [{ type: "text", text: trimmed }],
    };
    this.lastFailed = null;
    this.set({ messages: [...this.snapshot.messages, user] });
    void this.run({ kind: "message", userId: user.id, text: trimmed });
    return true;
  }

  /** Stop: the partial answer stays, marked "Stopped" (U2). */
  stop(): void {
    if (!this.busy) return;
    this.abort?.abort();
    this.abort = null;
    const id = this.streamingId;
    this.streamingId = null;
    // An approval answered but not yet done goes back to waiting (write tools are idempotent).
    const waiting = (part: ChatPart): ChatPart =>
      part.type === "tool-book_appointment" && part.state === "approval-responded"
        ? { ...part, state: "approval-requested" }
        : part;
    const stopped = (message: ChatMessage): ChatMessage => {
      const settled = settleText(message);
      const parts = settled.parts.map(waiting);
      const visible = parts.some((p) => p.type !== "data-citations");
      return {
        ...settled,
        parts: visible ? parts : [...parts, { type: "text", text: "", state: "done" }],
        stopped: true,
      };
    };
    let messages = this.snapshot.messages.map((m) =>
      m.id === id ? stopped(m) : { ...m, parts: m.parts.map(waiting) },
    );
    // Stopped before the first chunk: the visitor still sees that the answer was stopped.
    if (id === null && messages.at(-1)?.role === "user") {
      messages = [...messages, stopped({ id: this.deps.uuid(), role: "assistant", parts: [] })];
    }
    const notice = this.snapshot.notice?.kind === "turnstile" ? null : this.snapshot.notice;
    this.set({ status: "ready", messages, notice });
  }

  /** Retry after a failed answer, going offline or a failed human check; the draft is kept. */
  retry(): void {
    const job = this.lastFailed;
    if (job === null || this.busy) return;
    this.lastFailed = null;
    if (job.kind === "message") {
      // Drop the failed answer; the visitor's message is sent again (no duplicate bubble).
      const index = this.snapshot.messages.findIndex((m) => m.id === job.userId);
      const kept =
        index === -1 ? this.snapshot.messages : this.snapshot.messages.slice(0, index + 1);
      this.set({
        notice: null,
        messages: kept.map((m) => (m.id === job.userId ? { ...m, unsent: false } : m)),
      });
      void this.run({ ...job, checked: false });
    } else {
      this.set({ notice: null });
      this.setToolPart(job.toolCallId, {
        state: "approval-responded",
        approval: { id: job.approvalId, approved: job.approved },
      });
      void this.run(job);
    }
  }

  /** Starts over: a new conversation ID; the draft and the visitor's details stay. */
  newConversation(): void {
    this.abort?.abort();
    this.abort = null;
    this.streamingId = null;
    this.lastFailed = null;
    this.turnstileToken = null;
    this.deps.clearInterval(this.noticeTimer);
    for (const timer of this.undoTimers.values()) this.deps.clearInterval(timer);
    this.undoTimers.clear();
    this.bookingKeys.clear();
    this.snapshot = { ...this.fresh(), restore: this.snapshot.restore };
    for (const listener of this.listeners) listener();
  }

  // ── Booking (D3): a picked time or a model's `book_appointment` ────────────────────────────

  pickSlot(toolCallId: string, slot: SlotOffer): void {
    const previous = this.snapshot.flows[toolCallId];
    const found = toolPart(this.snapshot.messages, toolCallId);
    const listings = searchedListings(this.snapshot.messages);
    let flow: BookingFlow;
    if (found?.part.type === "tool-book_appointment" && found.part.input) {
      // The model's booking was taken: an alternative books through REST, details read-only.
      const input = found.part.input;
      flow = {
        phase: "pending",
        slotToken: slot.slotToken,
        contact: { name: input.name, email: input.email, phone: input.phone ?? "" },
        contactMode: "read",
        listingId: input.itemRef ? (listings.get(input.itemRef)?.id ?? null) : null,
        error: null,
      };
    } else {
      const kept = previous && "contact" in previous ? previous : null;
      flow = {
        phase: "pending",
        slotToken: slot.slotToken,
        contact: kept?.contact ?? this.contact,
        contactMode: "edit",
        listingId:
          kept?.listingId ?? (found ? defaultListingId(found.message, listings) : null) ?? null,
        error: null,
      };
    }
    this.setFlow(toolCallId, flow);
  }

  approve(toolCallId: string, contact: ContactDraft): void {
    const flow = this.snapshot.flows[toolCallId];
    if (flow?.phase === "pending") {
      void this.book(toolCallId, flow, contact);
      return;
    }
    const found = toolPart(this.snapshot.messages, toolCallId);
    if (
      found?.part.type !== "tool-book_appointment" ||
      found.part.state !== "approval-requested" ||
      found.part.approval === undefined ||
      this.busy
    ) {
      return;
    }
    this.answerApproval(found.message.id, toolCallId, found.part.approval.id, true);
  }

  decline(toolCallId: string): void {
    const flow = this.snapshot.flows[toolCallId];
    if (flow?.phase === "pending" || flow?.phase === "slot_taken") {
      this.setFlow(toolCallId, { phase: "declined" });
      return;
    }
    const found = toolPart(this.snapshot.messages, toolCallId);
    if (
      found?.part.type === "tool-book_appointment" &&
      found.part.state === "approval-requested" &&
      found.part.approval !== undefined &&
      !this.busy
    ) {
      this.answerApproval(found.message.id, toolCallId, found.part.approval.id, false);
    }
  }

  private answerApproval(
    messageId: string,
    toolCallId: string,
    approvalId: string,
    approved: boolean,
  ): void {
    this.setToolPart(toolCallId, {
      state: "approval-responded",
      approval: { id: approvalId, approved },
    });
    void this.run({ kind: "approval", messageId, toolCallId, approvalId, approved });
  }

  /** `POST /api/bookings` (ADR-0014 D1): the click is the approval; the key makes retries safe. */
  private async book(toolCallId: string, flow: PendingFlow, contact: ContactDraft): Promise<void> {
    const done = this.deps.writes?.begin();
    let booking: Booking | null = null;
    try {
      booking = await this.requestBooking(toolCallId, flow, contact);
    } finally {
      done?.(booking ? [booking.id, booking.lead?.id] : []);
    }
  }

  private async requestBooking(
    toolCallId: string,
    flow: PendingFlow,
    contact: ContactDraft,
  ): Promise<Booking | null> {
    this.contact = contact;
    const fingerprint = JSON.stringify([flow.slotToken, flow.listingId, contact]);
    let key = this.bookingKeys.get(toolCallId);
    if (key?.fingerprint !== fingerprint) {
      key = { fingerprint, key: this.deps.uuid() };
      this.bookingKeys.set(toolCallId, key);
    }
    const conversationId = this.snapshot.conversationId;
    this.setFlow(toolCallId, { ...flow, phase: "busy", contact, error: null });
    const body: BookingCreateRequest = {
      slotToken: flow.slotToken,
      catalogItemId: flow.listingId,
      contact: { name: contact.name, email: contact.email, phone: contact.phone || null },
      idempotencyKey: key.key,
    };
    const back = (error: string): null => {
      if (this.snapshot.conversationId === conversationId) {
        this.setFlow(toolCallId, { ...flow, phase: "pending", contact, error });
      }
      return null;
    };
    let response: Response;
    try {
      if (!this.deps.isOnline()) throw new TypeError("offline");
      response = await this.deps.fetch("/api/bookings", {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify(body),
      });
    } catch {
      return back("We couldn't reach the booking service. Check your connection and try again.");
    }
    if (response.ok) {
      const booking = (await response.json()) as Booking;
      if (this.snapshot.conversationId !== conversationId) return booking;
      this.bookingKeys.delete(toolCallId);
      this.booked(toolCallId, booking, contact.email);
      return booking;
    }
    if (this.snapshot.conversationId !== conversationId) return null;
    const problem = await problemOf(response);
    switch (problem?.code) {
      case "SLOT_TAKEN": {
        const alternatives = problem.alternatives;
        this.set({ extraOffers: [...this.snapshot.extraOffers, ...alternatives] });
        this.setFlow(toolCallId, {
          phase: "slot_taken",
          alternatives,
          contact,
          contactMode: flow.contactMode,
          listingId: flow.listingId,
        });
        return null;
      }
      case "SLOT_TOKEN_EXPIRED":
      case "SLOT_TOKEN_INVALID":
        return back("That time is no longer available. Choose another time above.");
      case "VALIDATION_FAILED": {
        const field = problem.issues
          .map((issue) => issue.path.find((p) => p === "name" || p === "email" || p === "phone"))
          .find(Boolean);
        return back(
          field === "phone"
            ? "Check the phone number: digits, spaces and + ( ) . - only."
            : field === "email"
              ? "Check the email address."
              : "Check your details.",
        );
      }
      case "RATE_LIMITED":
        return back(`Too many attempts. Try again in ${problem.retryAfterSec} seconds.`);
      case "NOT_FOUND":
        return back("We couldn't find that listing any more. Ask me to search again.");
      default:
        return back("We couldn't book this time. Try again.");
    }
  }

  private booked(toolCallId: string, booking: Booking, email: string): void {
    const seconds = this.deps.undoSeconds ?? UNDO_SECONDS;
    this.setFlow(toolCallId, { phase: "booked", booking, email, undoSecondsLeft: seconds });
    this.deps.clearInterval(this.undoTimers.get(toolCallId));
    const timer = this.deps.setInterval(() => {
      const flow = this.snapshot.flows[toolCallId];
      if (flow?.phase !== "booked" || flow.undoSecondsLeft === null) {
        this.deps.clearInterval(timer);
        return;
      }
      const left = flow.undoSecondsLeft - 1;
      if (left <= 0) this.deps.clearInterval(timer);
      this.setFlow(toolCallId, { ...flow, undoSecondsLeft: left <= 0 ? null : left });
    }, 1000);
    this.undoTimers.set(toolCallId, timer);
    this.emit({ type: "booked", booking, undo: () => this.undo(toolCallId) });
  }

  /** Undo within 10 s (D7): `POST /api/bookings/:id/cancel`; the click is the approval. */
  async undo(toolCallId: string): Promise<void> {
    const flow = this.snapshot.flows[toolCallId];
    if (flow?.phase !== "booked" || flow.undoSecondsLeft === null || this.undoing.has(toolCallId))
      return;
    this.undoing.add(toolCallId);
    this.deps.clearInterval(this.undoTimers.get(toolCallId));
    try {
      const response = await this.deps.fetch(`/api/bookings/${flow.booking.id}/cancel`, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({ version: flow.booking.version }),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const booking = (await response.json()) as Booking;
      this.setFlow(toolCallId, { phase: "undone", booking });
      this.emit({ type: "undone", booking });
    } catch {
      // The booking stands; the window closes rather than offering an Undo that fails again.
      const current = this.snapshot.flows[toolCallId];
      if (current?.phase === "booked")
        this.setFlow(toolCallId, { ...current, undoSecondsLeft: null });
    } finally {
      this.undoing.delete(toolCallId);
    }
  }

  // ── One request to `POST /api/chat` and its stream ──────────────────────────────────────

  private async run(job: Job): Promise<void> {
    // An approved booking is written by the server during this turn (1.9b registry).
    const done = job.kind === "approval" && job.approved ? this.deps.writes?.begin() : undefined;
    try {
      await this.turn(job, done);
    } finally {
      done?.();
    }
  }

  private async turn(
    job: Job,
    wrote?: (ids?: readonly (string | null | undefined)[]) => void,
  ): Promise<void> {
    const abort = new AbortController();
    this.abort = abort;
    const conversationId = this.snapshot.conversationId;
    this.set({ status: "submitted" });
    const body: ChatRequest =
      job.kind === "message"
        ? { kind: "message", conversationId, text: job.text, turnstileToken: this.turnstileToken }
        : {
            kind: "approval",
            conversationId,
            approvalId: job.approvalId,
            approved: job.approved,
          };
    let response: Response;
    try {
      if (!this.deps.isOnline()) throw new TypeError("offline");
      response = await this.deps.fetch("/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json", accept: "text/event-stream" },
        body: JSON.stringify(body),
        signal: abort.signal,
      });
    } catch {
      if (abort.signal.aborted) return;
      return this.offline(job);
    }
    if (abort.signal.aborted) return;
    if (!response.ok || response.body === null) {
      return this.refused(job, abort, await problemOf(response));
    }

    const continuing =
      job.kind === "approval"
        ? this.snapshot.messages.find((m) => m.id === job.messageId)
        : undefined;
    let state: StreamState = startStream(
      continuing ?? { id: this.deps.uuid(), role: "assistant", parts: [] },
    );
    this.streamingId = state.message.id;
    if (continuing === undefined)
      this.set({ messages: [...this.snapshot.messages, state.message] });
    try {
      for await (const chunk of readSse(response.body)) {
        if (abort.signal.aborted) return;
        const next = applyChunk(state, chunk);
        if (next === state) continue;
        state = next;
        const shown = state.message.parts.length > 0;
        this.setMessage(state.message, shown ? { status: "streaming" } : {});
        if (chunk.type === "tool-output-available") {
          const booking = this.toolOutput(state.message, chunk);
          if (booking) wrote?.([booking.id, booking.lead?.id]);
        }
      }
    } catch {
      if (abort.signal.aborted) return;
      state = { ...state, error: DROPPED };
    }
    if (abort.signal.aborted) return;
    this.abort = null;
    this.streamingId = null;
    this.finish(job, state);
  }

  private finish(job: Job, state: StreamState): void {
    let message = settleText(state.message);
    const error = state.error ?? (state.finished || state.aborted ? null : DROPPED);
    if (error !== null) message = { ...message, parts: [...message.parts, errorPart(error)] };
    // A `data-notice` error from the server: the answer failed mid-stream (status 200 already).
    const failed =
      error !== null ||
      message.parts.some((p) => p.type === "data-notice" && p.data.level === "error");
    if (state.aborted) message = { ...message, stopped: true };
    const metadata = message.metadata;
    const patch: Patch = { status: failed ? "error" : "ready" };
    if (metadata?.mode === "replay") {
      patch.replay = { reason: metadata.reason, label: this.deps.replayLabel };
    } else if (metadata?.mode === "live") {
      patch.replay = null;
    }
    if (metadata && metadata.turnsLeft === 0) {
      patch.notice = { kind: "turn-limit", limit: this.deps.turnLimit };
    }
    this.lastFailed = failed ? job : null;
    if (!failed && job.kind === "message") this.turnstileToken = null;
    this.setMessage(message, patch);
  }

  /** A confirmed `book_appointment` gets the same Undo window as a REST booking (D7). */
  private toolOutput(message: ChatMessage, chunk: Record<string, unknown>): Booking | null {
    const part = message.parts.find((p) => "toolCallId" in p && p.toolCallId === chunk.toolCallId);
    if (part?.type !== "tool-book_appointment" || part.output?.status !== "confirmed") return null;
    this.booked(part.toolCallId, part.output.booking, part.input?.email ?? "");
    return part.output.booking;
  }

  /** The network failed (or the browser is offline): the message stays, marked "Not sent". */
  private offline(job: Job): void {
    this.abort = null;
    this.lastFailed = job;
    if (job.kind === "message") {
      this.set({
        status: "ready",
        notice: { kind: "offline" },
        messages: this.snapshot.messages.map((m) =>
          m.id === job.userId ? { ...m, unsent: true } : m,
        ),
      });
    } else {
      this.setToolPart(job.toolCallId, {
        state: "approval-requested",
        approval: { id: job.approvalId },
      });
      this.set({ status: "ready", notice: { kind: "offline" } });
    }
  }

  /** The server answered with a problem before streaming (RFC 9457, ADR-0014 U3). */
  private async refused(job: Job, abort: AbortController, problem: Problem | null): Promise<void> {
    this.abort = null;
    const withoutUser = () =>
      job.kind === "message"
        ? this.snapshot.messages.filter((m) => m.id !== job.userId)
        : this.snapshot.messages;
    if (job.kind === "approval") {
      this.setToolPart(job.toolCallId, {
        state: "approval-requested",
        approval: { id: job.approvalId },
      });
    }
    switch (problem?.code) {
      case "RATE_LIMITED":
        // The message comes back as the draft; sending waits for the countdown.
        this.set({ status: "ready", messages: withoutUser() });
        if (job.kind === "message") this.restoreDraft(job.text);
        this.countdown({ kind: "rate-limited", retryAfterSec: problem.retryAfterSec });
        return;
      case "TURN_LIMIT_REACHED":
        this.set({
          status: "ready",
          messages: withoutUser(),
          notice: { kind: "turn-limit", limit: this.deps.turnLimit },
        });
        if (job.kind === "message") this.restoreDraft(job.text);
        return;
      case "TURNSTILE_REQUIRED":
        if (job.kind === "message" && !job.checked) return this.humanCheck(job, abort);
        this.lastFailed = job;
        this.set({
          status: "ready",
          notice: { kind: "turnstile", phase: "failed" },
          messages: this.snapshot.messages.map((m) =>
            job.kind === "message" && m.id === job.userId ? { ...m, unsent: true } : m,
          ),
        });
        return;
      default: {
        // The answer never started: an inline failed answer with Retry.
        this.lastFailed = job;
        const failed: ChatMessage = {
          id: this.deps.uuid(),
          role: "assistant",
          parts: [errorPart(UNREACHABLE, problem?.code ?? "UNAVAILABLE")],
        };
        this.set({ status: "error", messages: [...this.snapshot.messages, failed] });
      }
    }
  }

  /** Runs the human check, then sends the same message again with its token (C2.5, U5). */
  private async humanCheck(
    job: Extract<Job, { kind: "message" }>,
    abort: AbortController,
  ): Promise<void> {
    this.abort = abort;
    this.set({ status: "submitted", notice: { kind: "turnstile", phase: "checking" } });
    let token: string | null = null;
    try {
      token = await this.deps.humanCheck(abort.signal);
    } catch {
      token = null;
    }
    if (abort.signal.aborted) return;
    this.abort = null;
    if (token === null) {
      this.lastFailed = job;
      this.set({ status: "ready", notice: { kind: "turnstile", phase: "failed" } });
      return;
    }
    this.turnstileToken = token;
    this.set({ notice: null });
    await this.run({ ...job, checked: true });
  }
}
