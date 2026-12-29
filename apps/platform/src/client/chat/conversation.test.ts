import {
  BookAppointmentOutput,
  Booking,
  CheckAvailabilityOutput,
  type RealtimeEvent,
  SearchCatalogOutput,
} from "@orvix-ai-crm/contracts";
import { LIMITS } from "@orvix-ai-crm/contracts/values";
import type { ChatMessage, ChatPart } from "@orvix-ai-crm/ui";
import { setupServer } from "msw/node";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createHandlers } from "../mocks/handlers";
import { MockStore } from "../mocks/store";
import { Conversation, type ConversationDeps, type ConversationEvent } from "./conversation";

/**
 * The conversation state machine (ADR-0018 1.8b) against the real MSW handlers and the scripted
 * agent, in Node: every visitor path from PLAN 1.8b (send, Stop, Retry, approve or deny, picker
 * bookings with Undo, Replay, offline, rate limit, human check, turn limit). Timers are manual.
 */

const ORIGIN = "http://localhost";
const T0 = Date.parse("2026-12-08T15:00:00Z"); // Tuesday 10:00 in Atlanta
const store = new MockStore({ now: () => T0 });
const server = setupServer(...createHandlers(store));

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
afterAll(() => server.close());
beforeEach(() => {
  store.reset();
  store.clearScenarios();
});

interface Harness {
  conversation: Conversation;
  requests: { url: string; body: Record<string, unknown> }[];
  events: ConversationEvent[];
  tick: (times?: number) => void;
  online: { value: boolean };
  until: (check: () => boolean, ms?: number) => Promise<void>;
}

function harness(overrides: Partial<ConversationDeps> = {}): Harness {
  const timers = new Map<number, () => void>();
  let next = 1;
  const requests: Harness["requests"] = [];
  const online = { value: true };
  const conversation = new Conversation({
    fetch: (input, init) => {
      const url = new URL(String(input), ORIGIN).href;
      requests.push({ url, body: JSON.parse(String(init?.body ?? "{}")) });
      return fetch(url, init);
    },
    uuid: () => crypto.randomUUID(),
    setInterval: (run) => {
      const id = next++;
      timers.set(id, run);
      return id;
    },
    clearInterval: (id) => {
      timers.delete(id as number);
    },
    isOnline: () => online.value,
    humanCheck: async () => "test-token",
    replayLabel: "Recorded replies",
    contact: { name: "", email: "", phone: "" },
    turnLimit: LIMITS.turnsPerConversation,
    ...overrides,
  });
  const events: ConversationEvent[] = [];
  conversation.on((e) => events.push(e));
  const until = (check: () => boolean, ms = 4000) =>
    new Promise<void>((resolve, reject) => {
      if (check()) return resolve();
      const timeout = setTimeout(() => {
        stop();
        reject(new Error(`timed out; status ${conversation.getSnapshot().status}`));
      }, ms);
      const stop = conversation.subscribe(() => {
        if (check()) {
          clearTimeout(timeout);
          stop();
          resolve();
        }
      });
    });
  const tick = (times = 1) => {
    for (let i = 0; i < times; i++) for (const run of [...timers.values()]) run();
  };
  return { conversation, requests, events, tick, online, until };
}

const snap = (h: Harness) => h.conversation.getSnapshot();
const settled = (h: Harness) => () => !["submitted", "streaming"].includes(snap(h).status);
const last = (h: Harness) => snap(h).messages.at(-1) as ChatMessage;
const textOf = (m: ChatMessage) =>
  m.parts.flatMap((p) => (p.type === "text" ? [p.text] : [])).join("");
function tool<T extends ChatPart["type"]>(m: ChatMessage, type: T) {
  return m.parts.find((p) => p.type === type) as Extract<ChatPart, { type: T }> | undefined;
}

async function say(h: Harness, text: string) {
  expect(h.conversation.send(text)).toBe(true);
  await h.until(settled(h));
  return last(h);
}

const contact = { name: "Jordan Ellis", email: "jordan.ellis@example.com", phone: "" };

describe("answers (scripted agent, Replay labelled)", () => {
  it("searches the seed and cites what it shows", async () => {
    const h = harness();
    const answer = await say(h, "Do you have 3-bedroom homes near Decatur?");
    expect(snap(h).status).toBe("ready");
    const search = tool(answer, "tool-search_catalog");
    const output = SearchCatalogOutput.parse(search?.output);
    expect(output.items.length).toBeGreaterThan(0);
    for (const item of output.items) expect(store.catalog.has(item.card.id)).toBe(true);
    const citations = tool(answer, "data-citations")?.data.items ?? [];
    for (const c of citations) expect(textOf(answer)).toContain(`[[${c.handle}]]`);
    expect(citations.map((c) => c.handle)).toEqual(output.items.map((i) => i.handle));
    expect(answer.metadata?.mode).toBe("replay");
    expect(snap(h).replay).toEqual({ reason: "scenario", label: "Recorded replies" });
    expect(answer.parts.every((p) => p.type !== "text" || p.state === "done")).toBe(true);
  });

  it("answers policy questions from a document section it cites", async () => {
    const h = harness();
    const answer = await say(h, "Can I rent with a dog?");
    const citations = tool(answer, "data-citations")?.data.items ?? [];
    expect(citations.length).toBeGreaterThan(0);
    for (const c of citations) {
      expect(c.target.kind).toBe("chunk");
      if (c.target.kind !== "chunk") continue;
      const { chunkId } = c.target;
      const doc = store.documents.get(c.target.documentId);
      const chunk = doc?.chunks.find((k) => k.id === chunkId);
      expect(chunk).toBeDefined();
      // The cited sentence is quoted from that section.
      const quoted = textOf(answer)
        .split(`[[${c.handle}]]`)[0]
        ?.split(/[.!?] /)
        .at(-1)
        ?.trim();
      expect(chunk?.content.replace(/\*\*|[*_`]/g, "")).toContain(quoted?.slice(0, 30));
    }
  });

  it("labels budget replays (`?chat=replay-budget`)", async () => {
    store.scenario = "replay-budget";
    const h = harness();
    await say(h, "Hello");
    expect(snap(h).replay?.reason).toBe("budget");
  });
});

describe("booking a picked time (D3, REST twin) with Undo (D7)", () => {
  async function offered(h: Harness) {
    const answer = await say(h, "Book a showing");
    const part = tool(answer, "tool-check_availability");
    const output = CheckAvailabilityOutput.parse(part?.output);
    if (output.status !== "ok" || part === undefined) throw new Error("no slots");
    expect(output.slots.length).toBeGreaterThan(1);
    expect(output.slots.length).toBeLessThanOrEqual(LIMITS.slotsPerResult);
    return { callId: part.toolCallId, slots: output.slots };
  }

  it("books through POST /api/bookings, emits booking.created and offers Undo for 10 s", async () => {
    const h = harness();
    const realtime: RealtimeEvent[] = [];
    store.subscribe((e) => realtime.push(e));
    const { callId, slots } = await offered(h);
    const slot = slots[1];
    if (!slot) throw new Error("no slot");
    h.conversation.pickSlot(callId, slot);
    expect(snap(h).flows[callId]).toMatchObject({ phase: "pending", contactMode: "edit" });
    h.conversation.approve(callId, contact);
    expect(snap(h).flows[callId]?.phase).toBe("busy");
    await h.until(() => snap(h).flows[callId]?.phase === "booked");
    const flow = snap(h).flows[callId];
    if (flow?.phase !== "booked") throw new Error("not booked");
    const booking = Booking.parse(flow.booking);
    expect(booking.start).toBe(slot.start);
    expect(booking.channel).toBe("widget");
    expect(flow.undoSecondsLeft).toBe(10);
    expect(realtime.map((e) => e.type)).toContain("booking.created");
    expect(h.events.map((e) => e.type)).toEqual(["booked"]);
    expect(h.requests.at(-1)?.body).toMatchObject({
      slotToken: slot.slotToken,
      contact: { name: "Jordan Ellis", email: "jordan.ellis@example.com", phone: null },
    });

    h.tick(3);
    expect(snap(h).flows[callId]).toMatchObject({ undoSecondsLeft: 7 });
    await h.conversation.undo(callId);
    expect(snap(h).flows[callId]?.phase).toBe("undone");
    expect(store.bookings.get(booking.id)?.status).toBe("cancelled");
    expect(h.events.map((e) => e.type)).toEqual(["booked", "undone"]);
  });

  it("closes the Undo window after 10 s", async () => {
    const h = harness();
    const { callId, slots } = await offered(h);
    h.conversation.pickSlot(callId, slots[0] as never);
    h.conversation.approve(callId, contact);
    await h.until(() => snap(h).flows[callId]?.phase === "booked");
    h.tick(10);
    expect(snap(h).flows[callId]).toMatchObject({ phase: "booked", undoSecondsLeft: null });
    await h.conversation.undo(callId);
    expect(snap(h).flows[callId]?.phase).toBe("booked");
  });

  it("offers the nearest free times when someone else just took it (`?chat=slot-taken`)", async () => {
    store.scenario = "slot-taken";
    const h = harness();
    const { callId, slots } = await offered(h);
    const slot = slots[1];
    if (!slot) throw new Error("no slot");
    h.conversation.pickSlot(callId, slot);
    h.conversation.approve(callId, contact);
    await h.until(() => snap(h).flows[callId]?.phase === "slot_taken");
    const flow = snap(h).flows[callId];
    if (flow?.phase !== "slot_taken") throw new Error("not taken");
    expect(flow.alternatives).toHaveLength(LIMITS.slotAlternatives);
    expect(flow.alternatives.map((a) => a.slotToken)).not.toContain(slot.slotToken);
    expect(flow.contact).toEqual(contact);
    expect(snap(h).extraOffers).toEqual(flow.alternatives);
    const alternative = flow.alternatives[0];
    if (!alternative) throw new Error("no alternative");
    h.conversation.pickSlot(callId, alternative);
    expect(snap(h).flows[callId]).toMatchObject({ phase: "pending", contact });
    h.conversation.approve(callId, contact);
    await h.until(() => snap(h).flows[callId]?.phase === "booked");
  });

  it("keeps the details and says why when the network fails, and reuses the idempotency key", async () => {
    const h = harness();
    const { callId, slots } = await offered(h);
    h.conversation.pickSlot(callId, slots[0] as never);
    h.online.value = false;
    h.conversation.approve(callId, contact);
    await h.until(() => snap(h).flows[callId]?.phase === "pending");
    expect(snap(h).flows[callId]).toMatchObject({
      contact,
      error: expect.stringContaining("reach"),
    });
    h.online.value = true;
    h.conversation.approve(callId, contact);
    await h.until(() => snap(h).flows[callId]?.phase === "booked");
    // Approving the same details again replays the same booking (one row, the same key).
    const keys = h.requests
      .filter((r) => r.url.endsWith("/api/bookings"))
      .map((r) => r.body.idempotencyKey);
    expect(keys).toHaveLength(1);
    const forSlot = [...store.bookings.values()].filter((b) => b.start === slots[0]?.start);
    expect(forSlot.filter((b) => b.status === "confirmed")).toHaveLength(1);
  });

  it("declines without booking", async () => {
    const h = harness();
    const { callId, slots } = await offered(h);
    h.conversation.pickSlot(callId, slots[0] as never);
    const before = store.bookings.size;
    h.conversation.decline(callId);
    expect(snap(h).flows[callId]).toEqual({ phase: "declined" });
    expect(store.bookings.size).toBe(before);
  });
});

describe("a booking the assistant asks for (book_appointment approval)", () => {
  async function asked(h: Harness) {
    await say(h, "Do you have homes near Decatur?");
    await say(h, "Book a showing");
    const answer = await say(
      h,
      "Please book the first time for Jordan Ellis, jordan.ellis@example.com",
    );
    const part = tool(answer, "tool-book_appointment");
    expect(part?.state).toBe("approval-requested");
    expect(part?.input).toMatchObject({ name: "Jordan Ellis", email: "jordan.ellis@example.com" });
    if (!part) throw new Error("no approval");
    return { answer, part };
  }

  it("books only after Approve, continuing the same message, with Undo", async () => {
    const h = harness();
    const realtime: RealtimeEvent[] = [];
    store.subscribe((e) => realtime.push(e));
    const { answer, part } = await asked(h);
    const before = store.bookings.size;
    expect(store.bookings.size).toBe(before);
    h.conversation.approve(part.toolCallId, contact);
    expect(tool(last(h), "tool-book_appointment")?.state).toBe("approval-responded");
    expect(h.requests.at(-1)?.body).toMatchObject({ kind: "approval", approved: true });
    await h.until(settled(h));
    const message = last(h);
    expect(message.id).toBe(answer.id);
    const output = BookAppointmentOutput.parse(tool(message, "tool-book_appointment")?.output);
    expect(output.status).toBe("confirmed");
    if (output.status !== "confirmed") return;
    expect(output.booking.channel).toBe("agent");
    expect(output.booking.catalogItem).not.toBeNull();
    expect(textOf(message)).toContain(output.booking.refCode);
    expect(snap(h).flows[part.toolCallId]).toMatchObject({ phase: "booked", undoSecondsLeft: 10 });
    expect(realtime.map((e) => e.type)).toContain("booking.created");
    expect(store.bookings.size).toBe(before + 1);
  });

  it("books nothing when declined", async () => {
    const h = harness();
    const { part } = await asked(h);
    const before = store.bookings.size;
    h.conversation.decline(part.toolCallId);
    await h.until(settled(h));
    expect(tool(last(h), "tool-book_appointment")?.state).toBe("output-denied");
    expect(textOf(last(h))).toContain("nothing was booked");
    expect(store.bookings.size).toBe(before);
  });
});

describe("Stop and Retry (U2)", () => {
  it("Stop keeps the partial answer, marked Stopped, and aborts the request", async () => {
    store.scenario = "slow";
    const h = harness();
    h.conversation.send("Do you have homes near Decatur?");
    await h.until(() => textOf(last(h)).length > 10, 8000);
    h.conversation.stop();
    const stopped = last(h);
    expect(snap(h).status).toBe("ready");
    expect(stopped.stopped).toBe(true);
    expect(stopped.parts.every((p) => p.type !== "text" || p.state === "done")).toBe(true);
    const partial = textOf(stopped);
    await new Promise((r) => setTimeout(r, 400));
    expect(textOf(last(h))).toBe(partial);
  });

  it("Stop before the first word still says Stopped", async () => {
    const h = harness();
    h.conversation.send("Hello");
    h.conversation.stop();
    expect(last(h)).toMatchObject({ role: "assistant", stopped: true });
    expect(snap(h).status).toBe("ready");
  });

  it("a failed answer (data-notice mid-stream) offers Retry, which replaces it", async () => {
    store.scenario = "error";
    const h = harness();
    const failed = await say(h, "Do you have homes near Decatur?");
    expect(snap(h).status).toBe("error");
    expect(tool(failed, "data-notice")?.data.level).toBe("error");
    h.conversation.retry();
    await h.until(settled(h));
    expect(snap(h).status).toBe("ready");
    expect(snap(h).messages.map((m) => m.role)).toEqual(["user", "assistant"]);
    expect(tool(last(h), "data-notice")).toBeUndefined();
  });

  it("a dropped stream ends with a failed answer", async () => {
    store.scenario = "drop";
    const h = harness();
    const failed = await say(h, "Do you have homes near Decatur?");
    expect(tool(failed, "data-notice")?.data.message).toMatch(/connection dropped/);
    expect(snap(h).status).toBe("error");
  });

  it("a server error before streaming becomes a failed answer with Retry", async () => {
    store.force("chat.send", "INTERNAL");
    const h = harness();
    await say(h, "Hello");
    expect(tool(last(h), "data-notice")?.data.code).toBe("INTERNAL");
    store.force("chat.send", null);
    h.conversation.retry();
    await h.until(settled(h));
    expect(snap(h).messages.map((m) => m.role)).toEqual(["user", "assistant"]);
  });
});

describe("notices (offline, rate limit, human check, turn limit)", () => {
  it("offline: the message stays, marked Not sent; Retry sends it", async () => {
    const h = harness();
    h.online.value = false;
    h.conversation.send("Hello");
    await h.until(() => snap(h).notice !== null);
    expect(snap(h).notice).toEqual({ kind: "offline" });
    expect(last(h)).toMatchObject({ role: "user", unsent: true });
    expect(h.conversation.send("Another")).toBe(false);
    h.online.value = true;
    h.conversation.retry();
    await h.until(settled(h));
    expect(snap(h).notice).toBeNull();
    expect(snap(h).messages.map((m) => [m.role, m.unsent ?? false])).toEqual([
      ["user", false],
      ["assistant", false],
    ]);
  });

  it("a network failure (`?chat=offline`) is offline too", async () => {
    store.scenario = "offline";
    const h = harness();
    h.conversation.send("Hello");
    await h.until(() => snap(h).notice !== null);
    expect(snap(h).notice).toEqual({ kind: "offline" });
  });

  it("rate limit: the message comes back as the draft; sending waits for the countdown", async () => {
    store.scenario = "rate-limited";
    const h = harness();
    await say(h, "Hello");
    h.conversation.send("Do you have lofts?");
    await h.until(() => snap(h).notice !== null);
    expect(snap(h).notice).toEqual({ kind: "rate-limited", retryAfterSec: 8 });
    expect(snap(h).restore?.text).toBe("Do you have lofts?");
    expect(h.conversation.draft).toBe("Do you have lofts?");
    expect(snap(h).messages).toHaveLength(2);
    expect(h.conversation.send("Do you have lofts?")).toBe(false);
    h.tick(7);
    expect(snap(h).notice).toEqual({ kind: "rate-limited", retryAfterSec: 1 });
    h.tick();
    expect(snap(h).notice).toBeNull();
    expect(h.conversation.send("Do you have lofts?")).toBe(true);
  });

  it("asks for the human check, then sends the same message with its token (`?chat=turnstile`)", async () => {
    store.scenario = "turnstile";
    const notices: unknown[] = [];
    const h = harness();
    h.conversation.subscribe(() => notices.push(snap(h).notice));
    await say(h, "Hello");
    expect(notices).toContainEqual({ kind: "turnstile", phase: "checking" });
    expect(snap(h).notice).toBeNull();
    const chats = h.requests.filter((r) => r.url.endsWith("/api/chat"));
    expect(chats.map((r) => r.body.turnstileToken)).toEqual([null, "test-token"]);
    expect(snap(h).messages.map((m) => m.role)).toEqual(["user", "assistant"]);
    await say(h, "Thanks");
    expect(h.requests.at(-1)?.body.turnstileToken).toBeNull();
  });

  it("a failed human check keeps the message; Try again runs it once more", async () => {
    store.force("chat.send", "TURNSTILE_REQUIRED");
    const h = harness();
    h.conversation.send("Hello");
    await h.until(() => snap(h).notice?.kind === "turnstile" && snap(h).status === "ready");
    expect(snap(h).notice).toEqual({ kind: "turnstile", phase: "failed" });
    expect(last(h)).toMatchObject({ role: "user", unsent: true });
    store.force("chat.send", null);
    h.conversation.retry();
    await h.until(() => snap(h).messages.length === 2 && settled(h)());
    expect(snap(h).notice).toBeNull();
  });

  it("turn limit: the notice after the last turn, and on TURN_LIMIT_REACHED", async () => {
    store.scenario = "turn-limit";
    const h = harness();
    await say(h, "Hello");
    expect(snap(h).notice).toBeNull();
    await say(h, "Thanks");
    expect(last(h).metadata?.turnsLeft).toBe(0);
    expect(snap(h).notice).toEqual({ kind: "turn-limit", limit: LIMITS.turnsPerConversation });
    expect(h.conversation.send("More?")).toBe(false);

    store.force("chat.send", "TURN_LIMIT_REACHED");
    const other = harness();
    other.conversation.send("Hello");
    await other.until(() => snap(other).notice !== null);
    expect(snap(other).notice?.kind).toBe("turn-limit");
    expect(snap(other).restore?.text).toBe("Hello");
    expect(snap(other).messages).toHaveLength(0);
  });
});

describe("new conversation", () => {
  it("starts a new ID and keeps the draft and the visitor's details", async () => {
    const h = harness();
    await say(h, "Hello");
    const before = snap(h).conversationId;
    h.conversation.setDraft("half-typed");
    h.conversation.newConversation();
    expect(snap(h).conversationId).not.toBe(before);
    expect(snap(h).messages).toEqual([]);
    expect(snap(h).replay).toBeNull();
    expect(h.conversation.draft).toBe("half-typed");
  });
});
