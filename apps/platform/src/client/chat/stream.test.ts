import type { ChatMessage } from "@orvix-ai-crm/ui";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { applyChunk, readSse, type StreamChunk, settleText, startStream } from "./stream";

/** An SSE body delivered in the given byte pieces. */
function body(text: string, cuts: number[] = []): ReadableStream<Uint8Array> {
  const bytes = new TextEncoder().encode(text);
  const points = [...new Set(cuts.map((c) => c % (bytes.length + 1)))].sort((a, b) => a - b);
  const pieces: Uint8Array[] = [];
  let at = 0;
  for (const p of [...points, bytes.length]) {
    if (p > at) pieces.push(bytes.slice(at, p));
    at = Math.max(at, p);
  }
  return new ReadableStream({
    start(controller) {
      for (const piece of pieces) controller.enqueue(piece);
      controller.close();
    },
  });
}

const sse = (chunks: unknown[], done = true) =>
  chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`).join("") + (done ? "data: [DONE]\n\n" : "");

async function collect(stream: ReadableStream<Uint8Array>): Promise<StreamChunk[]> {
  const out: StreamChunk[] = [];
  for await (const chunk of readSse(stream)) out.push(chunk);
  return out;
}

const fresh = (): ChatMessage => ({ id: "m1", role: "assistant", parts: [] });
const fold = (chunks: StreamChunk[], message = fresh()) =>
  chunks.reduce(applyChunk, startStream(message));

describe("readSse (the UI message stream's framing)", () => {
  const chunks = [
    { type: "start", messageId: "x" },
    { type: "text-start", id: "t" },
    { type: "text-delta", id: "t", delta: "Héllo 👋 " },
    { type: "text-delta", id: "t", delta: "world" },
    { type: "text-end", id: "t" },
    { type: "finish" },
  ];

  it("yields every JSON chunk in order and stops at [DONE]", async () => {
    const text = `${sse(chunks)}data: {"type":"after-done"}\n\n`;
    expect(await collect(body(text))).toEqual(chunks);
  });

  it("gives the same chunks however the bytes are split (multi-byte characters included)", async () => {
    const text = sse(chunks);
    await fc.assert(
      fc.asyncProperty(
        fc.array(fc.nat({ max: text.length * 2 }), { maxLength: 12 }),
        async (cuts) => {
          expect(await collect(body(text, cuts))).toEqual(chunks);
        },
      ),
      { numRuns: 150 },
    );
  });

  it("accepts CRLF framing, multi-line data and comments; skips junk", async () => {
    const text = `: keep-alive\r\n\r\ndata: {"type":"text-start",\r\ndata: "id":"a"}\r\n\r\ndata: not json\n\ndata: 42\n\ndata: {"no":"type"}\n\n`;
    expect(await collect(body(text))).toEqual([{ type: "text-start", id: "a" }]);
  });

  it("ends without [DONE] when the body closes (a dropped connection)", async () => {
    expect(await collect(body(sse(chunks.slice(0, 3), false)))).toEqual(chunks.slice(0, 3));
  });
});

describe("applyChunk (UIMessage-shaped parts, ADR-0018 D2)", () => {
  it("streams text into one part, closes it on text-end, and merges metadata", () => {
    const state = fold([
      { type: "start", messageMetadata: { mode: "replay", turn: 1 } },
      { type: "text-start", id: "t" },
      { type: "text-delta", id: "t", delta: "Hi " },
      { type: "text-delta", id: "t", delta: "there" },
    ]);
    expect(state.message.parts).toEqual([{ type: "text", text: "Hi there", state: "streaming" }]);
    expect(state.message.metadata).toMatchObject({ mode: "replay", turn: 1 });
    const done = applyChunk(state, { type: "text-end", id: "t" });
    expect(done.message.parts[0]).toEqual({ type: "text", text: "Hi there", state: "done" });
    expect(applyChunk(done, { type: "finish" }).finished).toBe(true);
  });

  it("follows a tool through input, approval and output, by toolCallId", () => {
    const steps: [StreamChunk, string][] = [
      [
        { type: "tool-input-start", toolCallId: "c", toolName: "book_appointment" },
        "input-streaming",
      ],
      [
        {
          type: "tool-input-available",
          toolCallId: "c",
          toolName: "book_appointment",
          input: { slotToken: "s" },
        },
        "input-available",
      ],
      [{ type: "tool-approval-request", toolCallId: "c", approvalId: "ap" }, "approval-requested"],
      [
        { type: "tool-output-available", toolCallId: "c", output: { status: "confirmed" } },
        "output-available",
      ],
    ];
    let state = startStream(fresh());
    for (const [chunk, expected] of steps) {
      state = applyChunk(state, chunk);
      expect(state.message.parts).toHaveLength(1);
      expect(state.message.parts[0]).toMatchObject({
        type: "tool-book_appointment",
        state: expected,
      });
    }
    expect(state.message.parts[0]).toMatchObject({
      input: { slotToken: "s" },
      approval: { id: "ap" },
      output: { status: "confirmed" },
    });
  });

  it("marks a denied or failed tool", () => {
    const base: StreamChunk = {
      type: "tool-input-available",
      toolCallId: "c",
      toolName: "search_catalog",
      input: {},
    };
    expect(
      fold([base, { type: "tool-output-denied", toolCallId: "c" }]).message.parts[0],
    ).toMatchObject({
      state: "output-denied",
    });
    expect(
      fold([base, { type: "tool-output-error", toolCallId: "c", errorText: "boom" }]).message
        .parts[0],
    ).toMatchObject({ state: "output-error", errorText: "boom" });
  });

  it("ignores tools the widget doesn't render and chunk types it doesn't know", () => {
    const state = fold([
      { type: "tool-input-start", toolCallId: "r", toolName: "reschedule_booking" },
      { type: "tool-output-available", toolCallId: "r", output: {} },
      { type: "reasoning-delta", id: "x", delta: "hmm" },
      { type: "source-url", url: "https://example.com" },
      { type: "data-unknown", data: {} },
      { type: "start-step" },
    ]);
    expect(state.message.parts).toEqual([]);
  });

  it("replaces a data part with the same type and ID; skips transient ones", () => {
    const state = fold([
      { type: "data-citations", id: "k", data: { items: [] } },
      { type: "data-citations", id: "k", data: { items: [{ handle: "c1" }] } },
      { type: "data-notice", transient: true, data: { level: "info" } },
    ]);
    expect(state.message.parts).toEqual([
      { type: "data-citations", id: "k", data: { items: [{ handle: "c1" }] } },
    ]);
  });

  it("continues an earlier message (an approval's answer), keeping its parts", () => {
    const asked: ChatMessage = {
      id: "m0",
      role: "assistant",
      parts: [
        { type: "text", text: "Confirm?", state: "done" },
        { type: "tool-book_appointment", toolCallId: "c", state: "approval-responded" },
      ],
    };
    const state = fold(
      [
        { type: "start" },
        { type: "tool-output-available", toolCallId: "c", output: { status: "confirmed" } },
        { type: "text-start", id: "t2" },
        { type: "text-delta", id: "t2", delta: "Booked." },
      ],
      asked,
    );
    expect(state.message.id).toBe("m0");
    expect(state.message.parts.map((p) => p.type)).toEqual([
      "text",
      "tool-book_appointment",
      "text",
    ]);
  });

  it("records an error chunk and a server abort", () => {
    expect(fold([{ type: "error", errorText: "Model failed" }]).error).toBe("Model failed");
    expect(fold([{ type: "abort" }]).aborted).toBe(true);
  });

  it("never throws, whatever the chunks", () => {
    const chunk = fc.record({
      type: fc.constantFrom(
        "start",
        "finish",
        "text-start",
        "text-delta",
        "text-end",
        "tool-input-start",
        "tool-input-available",
        "tool-approval-request",
        "tool-output-available",
        "tool-output-denied",
        "data-citations",
        "data-notice",
        "error",
        "abort",
        "message-metadata",
        "weird",
      ),
      id: fc.option(fc.string({ maxLength: 3 }), { nil: undefined }),
      toolCallId: fc.option(fc.string({ maxLength: 3 }), { nil: undefined }),
      toolName: fc.option(fc.constantFrom("search_catalog", "book_appointment", "x"), {
        nil: undefined,
      }),
      approvalId: fc.option(fc.string({ maxLength: 3 }), { nil: undefined }),
      delta: fc.option(fc.anything({ maxDepth: 1 }), { nil: undefined }),
      messageMetadata: fc.option(fc.anything({ maxDepth: 1 }), { nil: undefined }),
      data: fc.option(fc.anything({ maxDepth: 1 }), { nil: undefined }),
    });
    fc.assert(
      fc.property(fc.array(chunk, { maxLength: 40 }), (chunks) => {
        const state = fold(chunks as StreamChunk[]);
        for (const part of state.message.parts) {
          if (part.type === "text") expect(typeof part.text).toBe("string");
        }
      }),
      { numRuns: 300 },
    );
  });

  it("settles open text parts (Stop, a dropped connection) and leaves others alone", () => {
    const message: ChatMessage = {
      id: "m",
      role: "assistant",
      parts: [{ type: "text", text: "Half", state: "streaming" }],
    };
    expect(settleText(message).parts[0]).toEqual({ type: "text", text: "Half", state: "done" });
    const done = {
      ...message,
      parts: [{ type: "text" as const, text: "x", state: "done" as const }],
    };
    expect(settleText(done)).toBe(done);
  });
});
