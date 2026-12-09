import type {
  ChatMessageMetadata,
  ChatRequest,
  CitationsPart,
  NoticePart,
  ToolName,
  Transcript,
} from "@orvix-ai-crm/contracts";
import { LIMITS, TOOL_NAMES } from "@orvix-ai-crm/contracts/values";
import { agentTurn, type Chunk } from "./chat-agent";
import type { MockStore } from "./store";

/**
 * The mock chat reply in the AI SDK UI message stream format: SSE `data:` lines with JSON chunks,
 * ending in `data: [DONE]`, plus the `x-vercel-ai-ui-message-stream: v1` header (AI SDK docs,
 * "Stream protocols", checked 2026-12-08 and 2026-12-09; re-checked against the installed `ai` in
 * 3.5). The scripted agent (`chat-agent.ts`) decides the content; this module records the turn,
 * frames it, and applies the `?chat=` scenarios.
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

/** Text arrives word by word; `?chat=slow` slows it down so Stop can be pressed mid-answer. */
const SLOW_DELAY_MS = 150;

/** Builds the reply, records the turn in the store's transcript, and streams it. */
export function chatReply(
  store: MockStore,
  request: ChatRequest,
  options: { delayMs?: number } = {},
): Response | null {
  const reply = agentTurn(store, request);
  if (reply === null) return null;
  const transcript = conversationFor(store, request.conversationId);
  const now = store.iso();
  if (request.kind !== "approval") {
    transcript.turnCount += 1;
    transcript.messages.push({
      id: crypto.randomUUID(),
      role: "user",
      text: request.kind === "message" ? request.text : `Scenario: ${request.scenarioId}`,
      citations: [],
      toolCalls: [],
      createdAt: now,
    });
  }
  const chunksOf = reply.segments.flatMap((s) => (s.kind === "chunks" ? s.chunks : []));
  const toolCalls = chunksOf.flatMap((c) => {
    if (c.type !== "tool-input-start" || !TOOL_NAMES.includes(c.toolName as ToolName)) return [];
    const output = chunksOf.find(
      (o) => o.toolCallId === c.toolCallId && o.type === "tool-output-available",
    );
    return output ? [{ name: c.toolName as ToolName, outcome: "completed" as const }] : [];
  });
  transcript.messages.push({
    id: crypto.randomUUID(),
    role: "assistant",
    text: reply.text,
    citations: reply.citations,
    toolCalls,
    createdAt: now,
  });

  const metadata: ChatMessageMetadata = {
    mode: "replay",
    conversationId: request.conversationId,
    turn: Math.max(transcript.turnCount, 1),
    turnsLeft: Math.max(0, LIMITS.turnsPerConversation - transcript.turnCount),
    reason: store.scenario === "replay-budget" ? "budget" : "scenario",
    recording: {
      scenarioId: request.kind === "replay" ? request.scenarioId : "mock-preview",
      gitSha: MOCK_GIT_SHA,
      provider: "Replay",
      model: "mock: scripted agent",
      recordedAt: store.seed.now,
    },
  };

  const messageId = crypto.randomUUID();
  // An approval's answer continues the message that asked (as `useChat` does): no new ID.
  const chunks: Chunk[] = [
    request.kind === "approval"
      ? { type: "start", messageMetadata: metadata }
      : { type: "start", messageId, messageMetadata: metadata },
    { type: "start-step" },
  ];
  let texts = 0;
  for (const segment of reply.segments) {
    if (segment.kind === "chunks") {
      chunks.push(...segment.chunks);
      continue;
    }
    const id = `text-${messageId}-${++texts}`;
    chunks.push(
      { type: "text-start", id },
      ...segment.text.split(/(?<= )/).map((delta) => ({ type: "text-delta", id, delta })),
      { type: "text-end", id },
    );
  }
  if (reply.citations.length > 0) {
    const data: CitationsPart = { items: reply.citations };
    chunks.push({ type: "data-citations", id: `citations-${messageId}`, data });
  }
  chunks.push({ type: "finish-step" }, { type: "finish", finishReason: "stop" });

  const delayMs = store.scenario === "slow" ? SLOW_DELAY_MS : (options.delayMs ?? 0);
  const failing = request.kind !== "approval";
  if (failing && store.scenarioOnce("error")) return stream(failMidway(chunks), delayMs);
  if (failing && store.scenarioOnce("drop")) return stream(dropMidway(chunks), delayMs, false);
  return stream(chunks, delayMs);
}

/** `?chat=error`: half the text, then a `data-notice` error (the HTTP status is already 200). */
function failMidway(chunks: Chunk[]): Chunk[] {
  const deltas = chunks.flatMap((c, i) => (c.type === "text-delta" ? [i] : []));
  const cut = deltas[Math.floor(deltas.length / 2)] ?? chunks.length - 2;
  const textId = chunks[cut]?.id;
  const notice: NoticePart = {
    level: "error",
    code: "UNAVAILABLE",
    message: "The model stopped responding. Your question is kept.",
    retryAfterSec: null,
  };
  return [
    ...chunks.slice(0, cut),
    ...(textId ? [{ type: "text-end", id: textId }] : []),
    ...chunks.filter((c) => c.type === "data-citations"),
    { type: "data-notice", data: notice },
    { type: "finish-step" },
    { type: "finish", finishReason: "error" },
  ];
}

/** `?chat=drop`: the connection closes mid-answer (no `finish`, no `[DONE]`). */
function dropMidway(chunks: Chunk[]): Chunk[] {
  const deltas = chunks.flatMap((c, i) => (c.type === "text-delta" ? [i] : []));
  return chunks.slice(0, deltas[Math.floor(deltas.length / 2)] ?? 2);
}

function conversationFor(store: MockStore, id: string): Transcript {
  let transcript = store.conversations.get(id);
  if (transcript === undefined) {
    transcript = {
      id,
      mode: "replay",
      leadId: null,
      // `?chat=turn-limit`: two turns from the limit, so the notice is quick to reach.
      turnCount: store.scenario === "turn-limit" ? LIMITS.turnsPerConversation - 2 : 0,
      messages: [],
      createdAt: store.iso(),
    };
    store.conversations.set(id, transcript);
  }
  return transcript;
}

function stream(chunks: readonly Chunk[], delayMs: number, done = true): Response {
  const encoder = new TextEncoder();
  const lines = [
    ...chunks.map((chunk) => `data: ${JSON.stringify(chunk)}\n\n`),
    ...(done ? ["data: [DONE]\n\n"] : []),
  ];
  let index = 0;
  const body = new ReadableStream<Uint8Array>({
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
  return new Response(body, { status: 200, headers: STREAM_HEADERS });
}
