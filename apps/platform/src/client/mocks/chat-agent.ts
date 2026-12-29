import type {
  BookAppointmentInput,
  BookAppointmentOutput,
  CatalogCard,
  ChatRequest,
  CheckAvailabilityOutput,
  Citation,
  SearchCatalogOutput,
  SearchKnowledgeBaseOutput,
  SlotOffer,
} from "@orvix-ai-crm/contracts";
import { LIMITS } from "@orvix-ai-crm/contracts/values";
import { addDays, localDateOf } from "@orvix-ai-crm/core";
import { freeSlots } from "./availability";
import { createBooking } from "./booking";
import { type CatalogQuery, catalogCard, rankCatalog } from "./catalog";
import type { ChatMemory, MockStore } from "./store";

/**
 * The scripted agent behind the mock `POST /api/chat` (dev and preview builds; ADR-0018 1.8b). It
 * plays the real agent's tool loop with the vertical's seed: `search_catalog` returns real listing
 * cards, `search_knowledge_base` quotes real document sections, `check_availability` offers times
 * from the mock slot engine, and `book_appointment` waits for the visitor's approval and then books
 * through the same service as the REST twin. Every citation points at what it quotes. Intents come
 * from keywords plus the vertical's own nouns, so no brand literal lives here. Every reply is
 * labelled Replay by the stream writer (ADR-0006).
 */

export type Chunk = { type: string } & Record<string, unknown>;

/** A reply: tool chunks and text in stream order, plus the turn's validated citations. */
export interface AgentTurn {
  segments: ({ kind: "text"; text: string } | { kind: "chunks"; chunks: Chunk[] })[];
  citations: Citation[];
  /** The assistant's text, for the transcript. */
  text: string;
}

const EMAIL = /[^\s@<>()]+@[^\s@<>()]+\.[a-z]{2,}/i;
const BOOK =
  /\b(book|booking|schedule|showings?|tour|visit|appointments?|available|availability|free times?|see (?:it|the|this|that))\b/i;
const POLICY =
  /\b(pets?|dogs?|cats?|animals?|deposits?|fees?|polic(?:y|ies)|lease|application|apply|credit|income|cancel\w*|reschedul\w*|commission|offers?|closing|inspection|accessib\w*|bring|how (?:does|do|long)|what happens)\b/i;
const SEARCH =
  /\b(homes?|houses?|listings?|propert(?:y|ies)|condos?|apartments?|lofts?|townhouses?|bed(?:room)?s?|baths?|bathrooms?|garden|yard|porch|near|neighbou?rhoods?|for sale|for rent|buy|rent|rentals?)\b/i;
/** Asking for a call with someone, and a plain "yes" to the assistant's offer of one (1.13). */
const CALL = /\b(call|consultations?|(?:talk|speak) (?:to|with) (?:an?|one|some|your))\b/i;
const YES =
  /^\s*(?:yes|yeah|yep|sure|ok(?:ay)?|please|sounds good|i(?:'d| would) (?:like|love) (?:that|to))\b/i;
const GREETING = /^\s*(hi|hello|hey|good (?:morning|afternoon|evening))\b/i;
const STOP = new Set(
  "a an and any are about ask at be can could do does for from get have i i'm in is it me my near of on or our please show some tell than that the there this to want we what when where which with would you your homes home house houses listing listings property properties available".split(
    " ",
  ),
);

const toolCallId = () => `call_${crypto.randomUUID().replaceAll("-", "").slice(0, 16)}`;
const lower = (store: MockStore, s: string) => s.toLocaleLowerCase(store.config.locale);
const noun = (store: MockStore, term: "booking" | "catalogItem", count: number) => {
  const forms = store.config.terminology[term];
  return lower(store, (count === 1 ? forms.one : undefined) ?? forms.other);
};

function words(text: string): string[] {
  return (text.toLowerCase().match(/[\p{L}\p{N}'-]+/gu) ?? [])
    .map((w) => w.replace(/'s$/, ""))
    .filter((w) => w.length >= 3 && !STOP.has(w));
}

/** Plain sentences from Markdown section text (headings, list markers and emphasis removed). */
function sentences(markdown: string): string[] {
  const plain = markdown
    .split("\n")
    .filter((line) => !/^\s*#/.test(line))
    .map((line) => line.replace(/^\s*(?:[-*]|\d+\.)\s+/, "").trim())
    .filter(Boolean)
    .join(" ")
    .replace(/\*\*|__|[*_`]/g, "")
    .replace(/\s+/g, " ");
  return plain.split(/(?<=[.!?])\s+/).filter((s) => s.length > 0);
}

/** A sentence with its citation chip before the closing punctuation ("… limits [[c1]]."). */
function cite(sentence: string, handle: string): string {
  return /[.!?]$/.test(sentence)
    ? `${sentence.slice(0, -1)} [[${handle}]]${sentence.slice(-1)}`
    : `${sentence} [[${handle}]].`;
}

function tool(name: string, id: string, input: unknown, output?: unknown): Chunk[] {
  return [
    { type: "tool-input-start", toolCallId: id, toolName: name },
    { type: "tool-input-available", toolCallId: id, toolName: name, input },
    ...(output === undefined ? [] : [{ type: "tool-output-available", toolCallId: id, output }]),
  ];
}

function turn(segments: AgentTurn["segments"], citations: Citation[] = []): AgentTurn {
  const text = segments.flatMap((s) => (s.kind === "text" ? [s.text] : [])).join("\n\n");
  return { segments, citations, text };
}

const handle = (memory: ChatMemory) => `c${++memory.handles}`;

/** "a" or "an" before an English noun phrase (vowel sound by first letter; good enough here). */
const article = (phrase: string) => (/^[aeiou]/i.test(phrase) ? "an" : "a");

// ── Intents ─────────────────────────────────────────────────────────────────────────────────

function searchListings(store: MockStore, memory: ChatMemory, text: string): AgentTurn {
  const priceInterval: "month" | "one_time" | null =
    /\b(rent|rental|rentals|lease|monthly|per month)\b/i.test(text)
      ? "month"
      : /\b(buy|purchase|for sale)\b/i.test(text)
        ? "one_time"
        : null;
  const beds = /(\d+)\s*-?\s*(?:bed|br\b|bedroom)/i.exec(text)?.[1];
  const hasBeds = store.config.catalog.attributes.some((a) => a.key === "bedrooms");
  const filters: CatalogQuery["filters"] =
    beds && hasBeds ? { bedrooms: { min: Number(beds), max: null } } : {};
  const base = {
    category: null,
    priceInterval,
    price: null,
    filters,
    includeInactive: false,
    sort: "relevance" as const,
  };
  const query = words(text)
    .filter((w) => !/^(bed|bedroom|bath|bathroom|rent|rental|buy|sale|lease)s?$/.test(w))
    .join(" ");
  let rows = query ? rankCatalog(store, { ...base, query }) : [];
  if (rows.length === 0) rows = rankCatalog(store, { ...base, query: null });
  const cards: CatalogCard[] = rows.slice(0, 3).map(catalogCard);
  const items = cards.map((card) => ({ handle: handle(memory), card }));
  const output: SearchCatalogOutput = { total: rows.length, items };
  memory.listings = [
    ...items.map((i) => ({ handle: i.handle, id: i.card.id })),
    ...memory.listings,
  ];
  const id = toolCallId();
  const input = { query: query || null, category: null, priceInterval };
  if (items.length === 0) {
    return turn([
      { kind: "chunks", chunks: tool("search_catalog", id, input, output) },
      {
        kind: "text",
        text: `I couldn't find ${noun(store, "catalogItem", 2)} that match. Try another area or a wider price range.`,
      },
    ]);
  }
  const lines = items.map(
    ({ handle: h, card }) => `- **${card.title}** [[${h}]]: ${sentences(card.summary)[0] ?? ""}`,
  );
  const count = items.length === 1 ? "one" : items.length === 2 ? "two" : "three";
  const answer = `Here ${items.length === 1 ? "is" : "are"} ${count} ${noun(store, "catalogItem", items.length)} that ${items.length === 1 ? "matches" : "match"}:\n\n${lines.join("\n")}\n\nWould you like to book ${article(noun(store, "booking", 1))} ${noun(store, "booking", 1)}?`;
  const citations: Citation[] = items.map(({ handle: h, card }) => ({
    handle: h,
    target: { kind: "catalogItem", catalogItemId: card.id, title: card.title },
  }));
  return turn(
    [
      { kind: "chunks", chunks: tool("search_catalog", id, input, output) },
      { kind: "text", text: answer },
    ],
    citations,
  );
}

/** A few everyday words mapped to the words the documents use (the real agent embeds, 3.2). */
const SYNONYMS: Record<string, string> = {
  dog: "pet",
  cat: "pet",
  puppy: "pet",
  kitten: "pet",
  animal: "pet",
  tour: "showing",
  visit: "showing",
  viewing: "showing",
  money: "fee",
  cost: "fee",
  price: "fee",
};

/** A crude stem ("showings" → "showing" → "show", "pets" → "pet"), never shorter than 4 letters. */
const stem = (w: string) => {
  let base = w.replace(/ies$/, "y");
  for (const suffix of ["ing", "es", "s"]) {
    if (base.endsWith(suffix) && base.length - suffix.length >= 4) {
      base = base.slice(0, -suffix.length);
      break;
    }
  }
  return SYNONYMS[base] ?? SYNONYMS[w] ?? base;
};

function answerFromDocuments(store: MockStore, memory: ChatMemory, text: string): AgentTurn {
  const terms = [...new Set(words(text).map(stem))].filter((t) => t.length >= 3);
  const sections = [...store.documents.values()].flatMap((doc) =>
    doc.chunks.map((chunk) => ({
      doc,
      chunk,
      heading: chunk.headingPath.join(" ").toLowerCase(),
      body: chunk.content.toLowerCase(),
    })),
  );
  // Rare words count for more (a crude IDF), so "dog" beats "rent" in a renting guide.
  const weight = new Map(
    terms.map((t) => {
      const df = sections.filter((s) => s.heading.includes(t) || s.body.includes(t)).length;
      return [t, df === 0 ? 0 : Math.log(1 + sections.length / df)];
    }),
  );
  const scored = sections
    .map((s) => ({
      ...s,
      score: terms.reduce(
        (n, t) =>
          n +
          (weight.get(t) ?? 0) * ((s.heading.includes(t) ? 2 : 0) + (s.body.includes(t) ? 1 : 0)),
        0,
      ),
    }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, LIMITS.knowledgeResults);
  // Grounded or nothing: the best section must cover at least half the question's words, or the
  // agent escalates instead of answering a different question (ADR-0009's grounding rule).
  const top = scored[0];
  const covered = top
    ? terms.filter((t) => top.heading.includes(t) || top.body.includes(t)).length
    : 0;
  if (covered * 2 < terms.length) scored.length = 0;
  const results = scored.map(({ doc, chunk }) => ({
    handle: handle(memory),
    chunkId: chunk.id,
    documentId: doc.id,
    title: doc.title,
    headingPath: chunk.headingPath,
    content: chunk.content.slice(0, 2000),
  }));
  const output: SearchKnowledgeBaseOutput = { results };
  const id = toolCallId();
  const search: Chunk[] = tool("search_knowledge_base", id, { query: text.slice(0, 200) }, output);
  const [best, second] = results;
  if (best === undefined) {
    memory.callOffered = true;
    return turn([
      { kind: "chunks", chunks: search },
      { kind: "text", text: store.config.agent.escalationMessage },
    ]);
  }
  /** The section's sentences that match the question best (up to `max`), in their own order. */
  const quote = (content: string, max: number) => {
    const all = sentences(content);
    const hits = (s: string) => terms.filter((t) => s.toLowerCase().includes(t)).length;
    const picked = all
      .map((s, i) => ({ s, i, n: hits(s) }))
      .sort((a, b) => b.n - a.n || a.i - b.i)
      .slice(0, max)
      .sort((a, b) => a.i - b.i)
      .map((x) => x.s);
    return picked.length > 0 ? picked : all.slice(0, max);
  };
  const used = [best];
  let answer = quote(best.content, 2)
    .map((s, i, all) => (i === all.length - 1 ? cite(s, best.handle) : s))
    .join(" ");
  if (second !== undefined && (scored[1]?.score ?? 0) >= (top?.score ?? 0) * 0.75) {
    const extra = quote(second.content, 1)[0];
    if (extra) {
      answer += ` ${cite(extra, second.handle)}`;
      used.push(second);
    }
  }
  const citations: Citation[] = used.map((r) => ({
    handle: r.handle,
    target: {
      kind: "chunk",
      chunkId: r.chunkId,
      documentId: r.documentId,
      title: r.title,
      headingPath: r.headingPath,
    },
  }));
  return turn(
    [
      { kind: "chunks", chunks: search },
      { kind: "text", text: answer },
    ],
    citations,
  );
}

/** Up to 6 offers over the next two days with free times (3 per day, spread out), one agent. */
function offerSlots(
  store: MockStore,
  text: string,
  call = false,
): {
  slots: SlotOffer[];
  serviceKey: string;
  resourceKey: string | null;
  from: string;
  to: string;
} {
  const services = store.config.services;
  const remote = /\b(video|virtual|online|remote)\b/i.test(text);
  const called = (s: (typeof services)[number]) => `${s.name} ${s.description}`;
  const service =
    (call ? services.find((s) => /\bcall\b/i.test(called(s))) : undefined) ??
    (remote ? services.find((s) => /video|virtual/i.test(`${s.key} ${s.name}`)) : undefined) ??
    services[0];
  const zone = store.config.booking.timezone;
  const from = localDateOf(store.now(), zone);
  const to = addDays(from, 13);
  if (service === undefined) return { slots: [], serviceKey: "", resourceKey: null, from, to };
  const resource = [...store.resources.values()].find((r) => r.services.includes(service.key));
  const all =
    freeSlots(store, { serviceKey: service.key, from, to, resourceKey: resource?.key }, 500) ?? [];
  const days = new Map<string, SlotOffer[]>();
  for (const slot of all) {
    const day = localDateOf(Date.parse(slot.start), zone);
    days.set(day, [...(days.get(day) ?? []), slot]);
  }
  const slots = [...days.values()].slice(0, 2).flatMap((day) => {
    const step = Math.max(1, Math.floor(day.length / 3));
    return [day[0], day[step], day[step * 2]].filter((s): s is SlotOffer => s !== undefined);
  });
  return {
    slots: slots.slice(0, LIMITS.slotsPerResult),
    serviceKey: service.key,
    resourceKey: resource?.key ?? null,
    from,
    to,
  };
}

function checkAvailability(
  store: MockStore,
  memory: ChatMemory,
  text: string,
  call = false,
): AgentTurn {
  const { slots, serviceKey, resourceKey, from, to } = offerSlots(store, text, call);
  memory.slots = slots;
  const output: CheckAvailabilityOutput = {
    status: "ok",
    timeZone: store.config.booking.timezone,
    from,
    to,
    slots,
  };
  const input = { serviceKey, when: "soonest", fromDate: null, toDate: null, resourceKey };
  const id = toolCallId();
  const chunks = tool("check_availability", id, input, output);
  const first = slots[0];
  if (first === undefined) {
    return turn([
      { kind: "chunks", chunks },
      { kind: "text", text: "There are no free times in the next two weeks. Ask for later dates." },
    ]);
  }
  // A call isn't about one listing, so it names none.
  const listing = call ? undefined : memory.listings[0];
  const item = listing ? store.catalog.get(listing.id) : undefined;
  const citations: Citation[] = [];
  let about = "";
  if (listing && item) {
    // Cite the listing under a new handle: citations are validated per turn (ADR-0014 U5).
    const h = handle(memory);
    citations.push({
      handle: h,
      target: { kind: "catalogItem", catalogItemId: item.id, title: item.title },
    });
    about = ` of **${item.title}** [[${h}]]`;
  }
  const service = lower(store, first.service.name);
  const answer = `${first.resource.name} has these times for ${article(service)} ${service}${about}. Choose one and confirm your details: nothing is booked until you do.`;
  return turn(
    [
      { kind: "chunks", chunks },
      { kind: "text", text: answer },
    ],
    citations,
  );
}

function contactFrom(text: string): { name: string; email: string; phone: string | null } {
  const email = EMAIL.exec(text)?.[0] ?? "";
  const named =
    /(?:my name is|i am|i'm|this is|name:)\s+(\p{Lu}[\p{L}'-]+(?:\s+\p{Lu}[\p{L}'-]+)?)/u.exec(
      text,
    )?.[1];
  const fromEmail = (email.split("@")[0] ?? "")
    .split(/[._-]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
  const phone = /(\+?\d[\d ().-]{5,}\d)/.exec(text.replace(EMAIL, ""))?.[1] ?? null;
  const digits = phone?.replace(/\D/g, "").length ?? 0;
  return {
    name: (named ?? fromEmail).slice(0, 80) || "Guest",
    email,
    phone: phone && digits >= 7 && digits <= 15 ? phone.trim() : null,
  };
}

/** The visitor gave an email: the model books the offered time, pending their approval. */
function bookAppointment(store: MockStore, memory: ChatMemory, text: string): AgentTurn {
  if (memory.slots.length === 0) memory.slots = offerSlots(store, text).slots;
  const slot = memory.slots[0];
  if (slot === undefined) {
    return turn([{ kind: "text", text: "There are no free times to book right now." }]);
  }
  const contact = contactFrom(text);
  const input: BookAppointmentInput = {
    slotToken: slot.slotToken,
    name: contact.name,
    email: contact.email,
    phone: contact.phone,
    itemRef: memory.listings[0]?.handle ?? null,
  };
  const id = toolCallId();
  const approvalId = `approval_${crypto.randomUUID().replaceAll("-", "")}`;
  memory.approvals.set(approvalId, { toolCallId: id, input });
  return turn([
    {
      kind: "text",
      text: `I can book ${slot.label} with ${slot.resource.name}. Please check the details below and confirm.`,
    },
    {
      kind: "chunks",
      chunks: [
        ...tool("book_appointment", id, input),
        { type: "tool-approval-request", approvalId, toolCallId: id },
      ],
    },
  ]);
}

function approval(
  store: MockStore,
  memory: ChatMemory,
  approvalId: string,
  approved: boolean,
): AgentTurn | null {
  const pending = memory.approvals.get(approvalId);
  if (pending === undefined) return null;
  memory.approvals.delete(approvalId);
  const { toolCallId: id, input } = pending;
  if (!approved) {
    return turn([
      { kind: "chunks", chunks: [{ type: "tool-output-denied", toolCallId: id }] },
      {
        kind: "text",
        text: "No problem, nothing was booked. Would another time suit you better?",
      },
    ]);
  }
  const listingId = input.itemRef
    ? (memory.listings.find((l) => l.handle === input.itemRef)?.id ?? null)
    : null;
  const result = createBooking(store, {
    slotToken: input.slotToken,
    contact: { name: input.name, email: input.email, phone: input.phone },
    catalogItemId: listingId,
    channel: "agent",
  });
  const out = (output: BookAppointmentOutput): Chunk[] => [
    { type: "tool-output-available", toolCallId: id, output },
  ];
  if (result.ok) {
    const { booking } = result;
    return turn([
      { kind: "chunks", chunks: out({ status: "confirmed", booking }) },
      {
        kind: "text",
        text: `Your ${noun(store, "booking", 1)} is booked: ${booking.label} with ${booking.resource.name}. Your reference is **${booking.refCode}**.`,
      },
    ]);
  }
  if (result.code === "SLOT_TAKEN") {
    memory.slots = result.alternatives;
    return turn([
      {
        kind: "chunks",
        chunks: out({ status: "slot_taken", alternatives: result.alternatives }),
      },
      {
        kind: "text",
        text: "That time was just booked by someone else. Choose one of the nearest free times.",
      },
    ]);
  }
  const code = result.code === "NOT_FOUND" ? "ITEM_REF_INVALID" : result.code;
  return turn([
    {
      kind: "chunks",
      chunks: out({
        status: "rejected",
        code,
        message: "That time can no longer be booked.",
      }),
    },
    { kind: "text", text: "That time is no longer available. Ask me for new times." },
  ]);
}

/** One turn of the scripted agent; `null` for an approval it doesn't know. */
export function agentTurn(store: MockStore, request: ChatRequest): AgentTurn | null {
  const memory = store.memory(request.conversationId);
  if (request.kind === "approval") {
    return approval(store, memory, request.approvalId, request.approved);
  }
  const text = request.kind === "message" ? request.text : request.scenarioId.replaceAll("-", " ");
  const t = store.config.terminology;
  const bookingNouns = [t.booking.one, t.booking.other]
    .filter(Boolean)
    .map((n) => lower(store, n ?? ""));
  // "Yes" to an offered call, or asking for one, shows the consultation's times (1.13).
  const offered = memory.callOffered;
  memory.callOffered = false;
  if (
    !EMAIL.test(text) &&
    ((offered && YES.test(text)) || (CALL.test(text) && !POLICY.test(text)))
  ) {
    return checkAvailability(store, memory, text, true);
  }
  const wantsBooking = BOOK.test(text) || bookingNouns.some((n) => lower(store, text).includes(n));
  if (EMAIL.test(text) && (wantsBooking || memory.slots.length > 0)) {
    return bookAppointment(store, memory, text);
  }
  if (wantsBooking && !POLICY.test(text.replace(BOOK, ""))) {
    return checkAvailability(store, memory, text);
  }
  if (POLICY.test(text)) return answerFromDocuments(store, memory, text);
  if (SEARCH.test(text)) return searchListings(store, memory, text);
  if (GREETING.test(text)) {
    return turn([
      {
        kind: "text",
        text: `Hello. I can answer questions about our ${noun(store, "catalogItem", 2)} and policies, and book ${article(noun(store, "booking", 1))} ${noun(store, "booking", 1)}. What are you looking for?`,
      },
    ]);
  }
  return answerFromDocuments(store, memory, text);
}
