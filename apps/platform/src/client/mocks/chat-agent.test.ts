import {
  BookAppointmentInput,
  BookAppointmentOutput,
  ChatMessageMetadata,
  ChatRequest,
  CheckAvailabilityInput,
  CheckAvailabilityOutput,
  CitationsPart,
  NoticePart,
  SearchCatalogOutput,
  SearchKnowledgeBaseInput,
  SearchKnowledgeBaseOutput,
} from "@orvix-ai-crm/contracts";
import { beforeEach, describe, expect, it } from "vitest";
import { chatReply, STREAM_HEADERS } from "./chat-stream";
import { MockStore } from "./store";

/**
 * The scripted agent's stream against the contracts (ADR-0014): every tool input and output, data
 * part and metadata parses with its Zod schema; citations point at the rows they quote; every
 * reply is Replay (ADR-0006); `book_appointment` waits for approval and books through the shared
 * service (U7: `booking.created`).
 */

const T0 = Date.parse("2026-12-08T15:00:00Z");
let store = new MockStore({ now: () => T0 });
beforeEach(() => {
  store = new MockStore({ now: () => T0 });
});

type Chunk = { type: string } & Record<string, unknown>;

async function turn(request: ChatRequest): Promise<Chunk[]> {
  ChatRequest.parse(request);
  const response = chatReply(store, request);
  if (response === null) throw new Error("no reply");
  expect(Object.fromEntries(response.headers)).toMatchObject({
    "content-type": STREAM_HEADERS["Content-Type"],
    "x-vercel-ai-ui-message-stream": "v1",
  });
  const text = await response.text();
  expect(text.endsWith("data: [DONE]\n\n")).toBe(true);
  return text
    .split("\n\n")
    .filter((e) => e.startsWith("data: {"))
    .map((e) => JSON.parse(e.slice(6)) as Chunk);
}

const TOOL_SCHEMAS = {
  search_catalog: { input: null, output: SearchCatalogOutput },
  search_knowledge_base: { input: SearchKnowledgeBaseInput, output: SearchKnowledgeBaseOutput },
  check_availability: { input: CheckAvailabilityInput, output: CheckAvailabilityOutput },
  book_appointment: { input: BookAppointmentInput, output: BookAppointmentOutput },
} as const;

/** Checks one reply's chunks against the contracts and the seed; returns its text and parts. */
function check(chunks: Chunk[]) {
  expect(chunks[0]?.type).toBe("start");
  const metadata = ChatMessageMetadata.parse(chunks[0]?.messageMetadata);
  expect(metadata.mode).toBe("replay");
  expect(chunks.at(-1)?.type).toBe("finish");
  const names = new Map<string, keyof typeof TOOL_SCHEMAS>();
  for (const chunk of chunks) {
    if (chunk.type === "tool-input-available") {
      const name = chunk.toolName as keyof typeof TOOL_SCHEMAS;
      expect(Object.keys(TOOL_SCHEMAS)).toContain(name);
      names.set(String(chunk.toolCallId), name);
      TOOL_SCHEMAS[name].input?.parse(chunk.input);
    }
    if (chunk.type === "tool-output-available") {
      const name = names.get(String(chunk.toolCallId));
      if (name) TOOL_SCHEMAS[name].output.parse(chunk.output);
    }
    if (chunk.type === "tool-approval-request") {
      expect(String(chunk.approvalId)).toMatch(/^[A-Za-z0-9_-]{1,128}$/);
    }
  }
  const text = chunks
    .filter((c) => c.type === "text-delta")
    .map((c) => c.delta)
    .join("");
  const citations = chunks.find((c) => c.type === "data-citations");
  const items = citations ? CitationsPart.parse(citations.data).items : [];
  for (const item of items) {
    expect(text).toContain(`[[${item.handle}]]`);
    if (item.target.kind === "catalogItem") {
      expect(store.catalog.get(item.target.catalogItemId)?.title).toBe(item.target.title);
    } else {
      const { documentId, chunkId } = item.target;
      expect(store.documents.get(documentId)?.chunks.some((c) => c.id === chunkId)).toBe(true);
    }
  }
  // Every marker in the text has a validated citation (no dangling handles).
  for (const marker of text.matchAll(/\[\[(c\d+)\]\]/g)) {
    expect(items.map((i) => i.handle)).toContain(marker[1]);
  }
  return { text, chunks, citations: items };
}

const message = (conversationId: string, text: string): ChatRequest => ({
  kind: "message",
  conversationId,
  text,
  turnstileToken: null,
});

describe("scripted agent (preview builds)", () => {
  it("answers the hero's suggestion chips with real seed data", async () => {
    for (const label of store.config.showcase.scenarios.map((s) => s.label)) {
      const { chunks } = check(await turn(message(crypto.randomUUID(), label)));
      expect(chunks.some((c) => c.type === "tool-output-available")).toBe(true);
    }
  });

  it("searches listings, citing each card it shows", async () => {
    const { chunks, citations } = check(
      await turn(message(crypto.randomUUID(), "Any 3-bedroom homes near Decatur?")),
    );
    const output = SearchCatalogOutput.parse(
      chunks.find((c) => c.type === "tool-output-available")?.output,
    );
    expect(output.items.length).toBeGreaterThan(0);
    for (const item of output.items) {
      expect(Number(item.card.attributes.bedrooms)).toBeGreaterThanOrEqual(3);
      expect(item.card.active).toBe(true);
    }
    expect(citations.map((c) => c.handle)).toEqual(output.items.map((i) => i.handle));
  });

  it("offers up to six times from the slot engine, two days, one agent", async () => {
    const { chunks } = check(await turn(message(crypto.randomUUID(), "Book a showing")));
    const output = CheckAvailabilityOutput.parse(
      chunks.find((c) => c.type === "tool-output-available")?.output,
    );
    if (output.status !== "ok") throw new Error(output.status);
    expect(output.slots.length).toBeGreaterThan(0);
    expect(output.slots.length).toBeLessThanOrEqual(6);
    expect(new Set(output.slots.map((s) => s.resource.id)).size).toBe(1);
    for (const slot of output.slots) expect(Date.parse(slot.start)).toBeGreaterThan(T0);
  });

  it("falls back to the escalation message when nothing matches", async () => {
    const { text } = check(await turn(message(crypto.randomUUID(), "zzqx qqzv")));
    expect(text).toBe(store.config.agent.escalationMessage);
  });

  it("answers a yes to that offer with times for a call, never with the offer again", async () => {
    const slotsOf = async (conversation: string, words: string) => {
      const { chunks, text, citations } = check(await turn(message(conversation, words)));
      const output = chunks.find((c) => c.type === "tool-output-available")?.output;
      return { text, citations, output };
    };
    for (const yes of ["yes", "Yes please", "Sure", "I'd like that"]) {
      const id = crypto.randomUUID();
      check(await turn(message(id, "Homes near Decatur")));
      check(await turn(message(id, "zzqx qqzv")));
      const { text, output, citations } = await slotsOf(id, yes);
      const times = CheckAvailabilityOutput.parse(output);
      if (times.status !== "ok") throw new Error(times.status);
      expect(times.slots.length).toBeGreaterThan(0);
      for (const slot of times.slots) expect(slot.service.key).toBe("buyer-consultation");
      expect(text).not.toContain(store.config.agent.escalationMessage);
      expect(citations).toEqual([]);
    }
    // Asked for outright, it works too; a "yes" with no offer before it doesn't book a call.
    const asked = await slotsOf(crypto.randomUUID(), "Can I talk to an agent?");
    expect(CheckAvailabilityOutput.parse(asked.output)).toMatchObject({ status: "ok" });
    const alone = await slotsOf(crypto.randomUUID(), "yes");
    expect(alone.text).toBe(store.config.agent.escalationMessage);
  });

  it("books only after approval, through the shared service (booking.created)", async () => {
    const id = crypto.randomUUID();
    const events: string[] = [];
    store.subscribe((e) => events.push(e.type));
    check(await turn(message(id, "Homes near Decatur")));
    check(await turn(message(id, "Book a showing")));
    const asked = check(
      await turn(message(id, "Book it for Sam Lee, sam.lee@example.com, 404 555 0100")),
    );
    const request = asked.chunks.find((c) => c.type === "tool-approval-request");
    const input = BookAppointmentInput.parse(
      asked.chunks.find((c) => c.type === "tool-input-available")?.input,
    );
    expect(input).toMatchObject({
      name: "Sam Lee",
      email: "sam.lee@example.com",
      phone: "404 555 0100",
    });
    expect(input.itemRef).not.toBeNull();
    expect(events).toEqual([]);

    const approved = check(
      await turn({
        kind: "approval",
        conversationId: id,
        approvalId: String(request?.approvalId),
        approved: true,
      }),
    );
    const output = BookAppointmentOutput.parse(
      approved.chunks.find((c) => c.type === "tool-output-available")?.output,
    );
    if (output.status !== "confirmed") throw new Error(output.status);
    expect(approved.chunks[0]?.messageId).toBeUndefined();
    expect(output.booking.channel).toBe("agent");
    expect(store.bookings.get(output.booking.id)?.status).toBe("confirmed");
    expect(events).toEqual(["booking.created", "lead.upserted"]);
    // The approval is used up.
    expect(
      chatReply(store, {
        kind: "approval",
        conversationId: id,
        approvalId: String(request?.approvalId),
        approved: true,
      }),
    ).toBeNull();
  });

  it("answers a denial with tool-output-denied and books nothing", async () => {
    const id = crypto.randomUUID();
    check(await turn(message(id, "Book a showing")));
    const asked = check(await turn(message(id, "Book it, my email is sam@example.com")));
    const approvalId = String(
      asked.chunks.find((c) => c.type === "tool-approval-request")?.approvalId,
    );
    const before = store.bookings.size;
    const denied = check(
      await turn({ kind: "approval", conversationId: id, approvalId, approved: false }),
    );
    expect(denied.chunks.map((c) => c.type)).toContain("tool-output-denied");
    expect(store.bookings.size).toBe(before);
  });

  it("`?chat=slot-taken`: the approved time was just taken; alternatives are free and near", async () => {
    store.scenario = "slot-taken";
    const id = crypto.randomUUID();
    check(await turn(message(id, "Book a showing")));
    const asked = check(await turn(message(id, "Book it for sam@example.com")));
    const approvalId = String(
      asked.chunks.find((c) => c.type === "tool-approval-request")?.approvalId,
    );
    const result = check(
      await turn({ kind: "approval", conversationId: id, approvalId, approved: true }),
    );
    const output = BookAppointmentOutput.parse(
      result.chunks.find((c) => c.type === "tool-output-available")?.output,
    );
    expect(output.status).toBe("slot_taken");
    if (output.status === "slot_taken") expect(output.alternatives).toHaveLength(3);
  });

  it("`?chat=error` fails one answer mid-stream with a data-notice; `drop` cuts one off", async () => {
    store.scenario = "error";
    const failed = await turn(message(crypto.randomUUID(), "Homes near Decatur"));
    const notice = NoticePart.parse(failed.find((c) => c.type === "data-notice")?.data);
    expect(notice.level).toBe("error");
    expect(failed.at(-1)).toMatchObject({ type: "finish" });
    expect(
      (await turn(message(crypto.randomUUID(), "Hello"))).some((c) => c.type === "data-notice"),
    ).toBe(false);

    store.clearScenarios();
    store.scenario = "drop";
    const response = chatReply(store, message(crypto.randomUUID(), "Homes near Decatur"));
    const text = (await response?.text()) ?? "";
    expect(text).not.toContain('"type":"finish"');
    expect(text).not.toContain("[DONE]");
  });

  it("`?chat=turn-limit` starts two turns from the limit; `replay-budget` says budget", async () => {
    store.scenario = "turn-limit";
    const id = crypto.randomUUID();
    await turn(message(id, "Hello"));
    const second = await turn(message(id, "Hello again"));
    expect(ChatMessageMetadata.parse(second[0]?.messageMetadata).turnsLeft).toBe(0);
    store.clearScenarios();
    store.scenario = "replay-budget";
    const budget = await turn(message(crypto.randomUUID(), "Hello"));
    expect(ChatMessageMetadata.parse(budget[0]?.messageMetadata)).toMatchObject({
      reason: "budget",
    });
  });
});
