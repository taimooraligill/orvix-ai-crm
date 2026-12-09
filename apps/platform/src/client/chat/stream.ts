import type { ChatMessageMetadata } from "@orvix-ai-crm/contracts";
import type { ChatMessage, ChatPart, ToolPartState } from "@orvix-ai-crm/ui";

/**
 * The in-house UI-message-stream reader (ADR-0018 D2): Server-Sent Events whose `data:` lines are
 * AI SDK 7 UI message chunks (`start`, `text-delta`, `tool-input-available`,
 * `tool-approval-request`, `tool-output-available`, `tool-output-denied`, `data-<name>`, `error`,
 * `finish` …), ending in `data: [DONE]`. Chunks fold into the widget's `UIMessage`-shaped view model,
 * so 3.6 can swap in `useChat` without touching the UI. Pure apart from reading the body; no Zod
 * (ADR-0014 U2): the server validates what it streams, and unknown chunk types and tools are
 * ignored, so a newer server can't break an older widget.
 */

export type StreamChunk = { type: string } & Record<string, unknown>;

/** Yields each JSON chunk of an SSE body until `[DONE]` or the end of the body. */
export async function* readSse(body: ReadableStream<Uint8Array>): AsyncGenerator<StreamChunk> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      for (;;) {
        const end = /\r?\n\r?\n/.exec(buffer);
        if (end === null) break;
        const event = buffer.slice(0, end.index);
        buffer = buffer.slice(end.index + end[0].length);
        const data = event
          .split(/\r?\n/)
          .filter((line) => line.startsWith("data:"))
          .map((line) => line.slice(5).replace(/^ /, ""))
          .join("\n");
        if (data === "") continue;
        if (data === "[DONE]") return;
        const chunk = parseChunk(data);
        if (chunk) yield chunk;
      }
      if (done) return;
    }
  } finally {
    reader.releaseLock();
  }
}

function parseChunk(data: string): StreamChunk | null {
  try {
    const value: unknown = JSON.parse(data);
    return typeof value === "object" &&
      value !== null &&
      typeof (value as { type?: unknown }).type === "string"
      ? (value as StreamChunk)
      : null;
  } catch {
    return null;
  }
}

/** The tools the widget renders (1.8); others (reschedule, cancel) arrive with their UI later. */
const TOOLS = new Set([
  "search_catalog",
  "search_knowledge_base",
  "check_availability",
  "book_appointment",
]);
const DATA_PARTS = new Set(["data-citations", "data-notice"]);

export interface StreamState {
  message: ChatMessage;
  /** Text part ID → part index. */
  texts: Readonly<Record<string, number>>;
  finished: boolean;
  /** An `error` chunk's text: the answer failed mid-stream. */
  error: string | null;
  aborted: boolean;
}

/** A fresh assistant message, or the last one when an approval answer continues it (as `useChat`). */
export function startStream(message: ChatMessage): StreamState {
  return { message, texts: {}, finished: false, error: null, aborted: false };
}

const str = (v: unknown): string | undefined => (typeof v === "string" ? v : undefined);

function withParts(state: StreamState, parts: ChatPart[]): StreamState {
  return { ...state, message: { ...state.message, parts } };
}

function upsertTool(
  state: StreamState,
  toolCallId: string,
  toolName: string | undefined,
  patch: Record<string, unknown> & { state: ToolPartState },
): StreamState {
  const parts = [...state.message.parts];
  const index = parts.findIndex((p) => "toolCallId" in p && p.toolCallId === toolCallId);
  if (index === -1) {
    if (toolName === undefined || !TOOLS.has(toolName)) return state;
    parts.push({ type: `tool-${toolName}`, toolCallId, ...patch } as ChatPart);
  } else {
    parts[index] = { ...parts[index], ...patch } as ChatPart;
  }
  return withParts(state, parts);
}

function mergeMetadata(state: StreamState, metadata: unknown): StreamState {
  if (typeof metadata !== "object" || metadata === null) return state;
  const merged = { ...state.message.metadata, ...metadata } as ChatMessageMetadata;
  return { ...state, message: { ...state.message, metadata: merged } };
}

/** Applies one chunk. Returns the same state for chunks that change nothing. */
export function applyChunk(state: StreamState, chunk: StreamChunk): StreamState {
  const id = str(chunk.id);
  const toolCallId = str(chunk.toolCallId);
  switch (chunk.type) {
    case "start":
    case "message-metadata":
      return mergeMetadata(state, chunk.messageMetadata);
    case "finish":
      return { ...mergeMetadata(state, chunk.messageMetadata), finished: true };
    case "error":
      return { ...state, error: str(chunk.errorText) ?? "The answer failed." };
    case "abort":
      return { ...state, aborted: true };
    case "text-start":
    case "text-delta": {
      if (id === undefined) return state;
      const parts = [...state.message.parts];
      let index = state.texts[id];
      if (index === undefined) {
        index = parts.length;
        parts.push({ type: "text", text: "", state: "streaming" });
      }
      const delta = chunk.type === "text-delta" ? (str(chunk.delta) ?? "") : "";
      const part = parts[index];
      if (part?.type === "text") parts[index] = { ...part, text: part.text + delta };
      return { ...withParts(state, parts), texts: { ...state.texts, [id]: index } };
    }
    case "text-end": {
      const index = id === undefined ? undefined : state.texts[id];
      const part = index === undefined ? undefined : state.message.parts[index];
      if (index === undefined || part?.type !== "text") return state;
      const parts = [...state.message.parts];
      parts[index] = { ...part, state: "done" };
      return withParts(state, parts);
    }
    case "tool-input-start":
      return toolCallId === undefined
        ? state
        : upsertTool(state, toolCallId, str(chunk.toolName), { state: "input-streaming" });
    case "tool-input-available":
      return toolCallId === undefined
        ? state
        : upsertTool(state, toolCallId, str(chunk.toolName), {
            state: "input-available",
            input: chunk.input,
          });
    case "tool-input-error":
      return toolCallId === undefined
        ? state
        : upsertTool(state, toolCallId, str(chunk.toolName), {
            state: "output-error",
            input: chunk.input,
            errorText: str(chunk.errorText) ?? "",
          });
    case "tool-approval-request": {
      const approvalId = str(chunk.approvalId);
      return toolCallId === undefined || approvalId === undefined
        ? state
        : upsertTool(state, toolCallId, undefined, {
            state: "approval-requested",
            approval: { id: approvalId },
          });
    }
    case "tool-output-available":
      return toolCallId === undefined
        ? state
        : upsertTool(state, toolCallId, undefined, {
            state: "output-available",
            output: chunk.output,
          });
    case "tool-output-error":
      return toolCallId === undefined
        ? state
        : upsertTool(state, toolCallId, undefined, {
            state: "output-error",
            errorText: str(chunk.errorText) ?? "",
          });
    case "tool-output-denied":
      return toolCallId === undefined
        ? state
        : upsertTool(state, toolCallId, undefined, { state: "output-denied" });
    default: {
      // `data-<name>`: a part with the same type and ID replaces the earlier one (reconciliation).
      if (!DATA_PARTS.has(chunk.type) || chunk.transient === true) return state;
      const part = { type: chunk.type, ...(id ? { id } : {}), data: chunk.data } as ChatPart;
      const parts = [...state.message.parts];
      const index = id
        ? parts.findIndex((p) => p.type === chunk.type && "id" in p && p.id === id)
        : -1;
      if (index === -1) parts.push(part);
      else parts[index] = part;
      return withParts(state, parts);
    }
  }
}

/** Closes text parts left open (Stop, a dropped connection), so no caret keeps blinking. */
export function settleText(message: ChatMessage): ChatMessage {
  if (!message.parts.some((p) => p.type === "text" && p.state === "streaming")) return message;
  return {
    ...message,
    parts: message.parts.map((p) =>
      p.type === "text" && p.state === "streaming" ? { ...p, state: "done" } : p,
    ),
  };
}
