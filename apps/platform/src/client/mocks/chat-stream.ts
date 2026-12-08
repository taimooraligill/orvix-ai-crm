import type {
  ChatMessageMetadata,
  ChatRequest,
  Citation,
  CitationsPart,
  Transcript,
} from "@orvix-ai-crm/contracts";
import { LIMITS } from "@orvix-ai-crm/contracts/values";
import type { MockStore } from "./store";

/**
 * A canned chat reply in the AI SDK UI message stream format: SSE `data:` lines with JSON chunks,
 * ending in `data: [DONE]`, plus the `x-vercel-ai-ui-message-stream: v1` header (AI SDK docs,
 * "Stream protocols", checked 2026-12-08; re-checked against the installed `ai` in 3.5).
 *
 * Every mock reply is **Replay**: canned output is never presented as live (ADR-0006), so its
 * metadata says `mode: "replay"` and the widget labels it.
 */

export const STREAM_HEADERS = {
  "Content-Type": "text/event-stream",
  "Cache-Control": "no-cache",
  "x-vercel-ai-ui-message-stream": "v1",
} as const;

/** The placeholder git SHA for mock recordings (never a real commit). */
export const MOCK_GIT_SHA = "0000000";

type Chunk = Record<string, unknown>;

/** Builds the reply, records the turn in the store's transcript, and streams it. */
export function chatReply(
  store: MockStore,
  request: ChatRequest,
  options: { delayMs?: number } = {},
): Response {
  const transcript = conversationFor(store, request.conversationId);
  const now = store.iso();
  const userText =
    request.kind === "message"
      ? request.text
      : request.kind === "replay"
        ? `Scenario: ${request.scenarioId}`
        : null;
  if (userText !== null) {
    transcript.turnCount += 1;
    transcript.messages.push({
      id: crypto.randomUUID(),
      role: "user",
      text: userText,
      citations: [],
      toolCalls: [],
      createdAt: now,
    });
  }

  const { text, citations } =
    request.kind === "approval"
      ? {
          text: request.approved
            ? "Thanks. Your confirmation was received, and the booking card shows the details."
            : "No problem, nothing was booked. What time would suit you better?",
          citations: [],
        }
      : sampleAnswer(store);
  transcript.messages.push({
    id: crypto.randomUUID(),
    role: "assistant",
    text,
    citations,
    toolCalls: [],
    createdAt: now,
  });

  const metadata: ChatMessageMetadata = {
    mode: "replay",
    conversationId: request.conversationId,
    turn: Math.max(transcript.turnCount, 1),
    turnsLeft: LIMITS.turnsPerConversation - transcript.turnCount,
    reason: "scenario",
    recording: {
      scenarioId: request.kind === "replay" ? request.scenarioId : "mock-preview",
      gitSha: MOCK_GIT_SHA,
      provider: "Replay",
      model: "mock: recorded reply",
      recordedAt: store.seed.now,
    },
  };
  const messageId = crypto.randomUUID();
  const textId = `text-${messageId}`;
  const chunks: Chunk[] = [
    { type: "start", messageId, messageMetadata: metadata },
    { type: "start-step" },
    { type: "text-start", id: textId },
    ...text.split(/(?<= )/).map((delta) => ({ type: "text-delta", id: textId, delta })),
    { type: "text-end", id: textId },
  ];
  if (citations.length > 0) {
    const data: CitationsPart = { items: citations };
    chunks.push({ type: "data-citations", id: `citations-${messageId}`, data });
  }
  chunks.push({ type: "finish-step" }, { type: "finish", finishReason: "stop" });
  return new Response(sse(chunks, options.delayMs ?? 0), { status: 200, headers: STREAM_HEADERS });
}

function conversationFor(store: MockStore, id: string): Transcript {
  let transcript = store.conversations.get(id);
  if (transcript === undefined) {
    transcript = {
      id,
      mode: "replay",
      leadId: null,
      turnCount: 0,
      messages: [],
      createdAt: store.iso(),
    };
    store.conversations.set(id, transcript);
  }
  return transcript;
}

/** A grounded-looking sample answer citing the first flagship listing and the first document. */
function sampleAnswer(store: MockStore): { text: string; citations: Citation[] } {
  const item = store.catalog.get(store.seed.featured[0] ?? "") ?? [...store.catalog.values()][0];
  const doc = [...store.documents.values()][0];
  const chunk = doc?.chunks[0];
  const citations: Citation[] = [];
  let text = "This is a recorded sample reply for previews.";
  if (item !== undefined) {
    citations.push({
      handle: "c1",
      target: { kind: "catalogItem", catalogItemId: item.id, title: item.title },
    });
    text += ` One of our featured listings is ${item.title} [[c1]].`;
  }
  if (doc !== undefined && chunk !== undefined) {
    citations.push({
      handle: "c2",
      target: {
        kind: "chunk",
        chunkId: chunk.id,
        documentId: doc.id,
        title: doc.title,
        headingPath: chunk.headingPath,
      },
    });
    text += ` "${doc.title}" explains how it works [[c2]].`;
  }
  return { text, citations };
}

function sse(chunks: readonly Chunk[], delayMs: number): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  const lines = [
    ...chunks.map((chunk) => `data: ${JSON.stringify(chunk)}\n\n`),
    "data: [DONE]\n\n",
  ];
  let index = 0;
  return new ReadableStream({
    async pull(controller) {
      if (index >= lines.length) {
        controller.close();
        return;
      }
      if (delayMs > 0) await new Promise((resolve) => setTimeout(resolve, delayMs));
      controller.enqueue(encoder.encode(lines[index] ?? ""));
      index++;
    },
  });
}
