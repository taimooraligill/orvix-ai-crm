import { bookingReference, fixtureId } from "@orvix-ai-crm/config";
import type {
  Booking,
  CatalogCard,
  Citation,
  NoticePart,
  SearchCatalogOutput,
  SlotOffer,
} from "@orvix-ai-crm/contracts";
import type { BookingFlow, ChatMessage, ChatPart, ChatTerms, ContactDraft } from "@orvix-ai-crm/ui";
import realEstate from "@orvix-ai-crm/vertical-real-estate";
import type { CardFieldSpec, CardSpec } from "../../chat/format";
import { alternatives, freeSlots } from "../../mocks/availability";
import { UNSPLASH_ORIGIN, WITHDRAWN_PHOTO } from "../../mocks/image-cache";
import { catalogCard } from "../../mocks/routes";
import { MockStore } from "../../mocks/store";

/**
 * Deterministic sample conversations for the chat states (preview builds only; 1.8a). Everything
 * comes from the real-estate seed through the mock store at a fixed instant, so dates, prices and
 * slots render the same on every run (1.13 gallery and 1.14 baselines reuse them). The answers'
 * wording matches the seed documents and listings they cite. Sample data, never live output.
 */

/** Thursday 10 Dec 2026, 10:00 in Atlanta (`America/New_York`). */
export const PREVIEW_NOW = Date.parse("2026-12-10T15:00:00.000Z");

const config = realEstate;
const store = new MockStore({ now: () => PREVIEW_NOW });
const iso = (ms: number) => new Date(ms).toISOString();

export const brandName = config.brand.name;
export const locale = config.locale;
export const disclosure = config.agent.disclosure;

const t = config.terminology;
export const terms: ChatTerms = {
  booking: t.booking.one ?? t.booking.other,
  catalogItem: t.catalogItem.one ?? t.catalogItem.other,
  catalogItems: t.catalogItem.other,
};
const low = (s: string) => s.toLocaleLowerCase(locale);
export const intro = `Ask about ${low(terms.catalogItems)}, ${low(t.booking.other)} or our policies. I can book a ${low(terms.booking)} when you're ready.`;
export const composerLabel = `Message the ${brandName} assistant`;
export const placeholder = `Ask about ${low(terms.catalogItems)} or ${low(t.booking.other)}…`;
export const suggestions = ["Homes near Decatur", "Book a showing", "Can I rent with a dog?"];

export const cardSpec: CardSpec = {
  locale,
  fields: config.catalog.cardFields.flatMap((key): CardFieldSpec[] => {
    const field = config.catalog.attributes.find((a) => a.key === key);
    if (field === undefined) return [];
    if (field.type === "integer" || field.type === "number") {
      return [
        { key, type: field.type, label: field.label, ...(field.unit ? { unit: field.unit } : {}) },
      ];
    }
    if (field.type === "enum") {
      return [{ key, type: "enum" as const, label: field.label, options: field.options }];
    }
    return field.type === "text" ? [{ key, type: "text" as const, label: field.label }] : [];
  }),
};

// ── Seed lookups ──

function card(key: string): CatalogCard {
  const item = store.catalog.get(fixtureId(config.key, "catalog", key));
  if (item === undefined) throw new Error(`preview fixtures: no listing ${key}`);
  return catalogCard(item);
}

function chunkCitation(handle: string, docTitle: string, heading: string): Citation {
  const doc = [...store.documents.values()].find((d) => d.title === docTitle);
  const chunk = doc?.chunks.find((c) => c.headingPath.at(-1) === heading);
  if (doc === undefined || chunk === undefined) {
    throw new Error(`preview fixtures: no section "${heading}" in "${docTitle}"`);
  }
  return {
    handle,
    target: {
      kind: "chunk",
      chunkId: chunk.id,
      documentId: doc.id,
      title: doc.title,
      headingPath: chunk.headingPath,
    },
  };
}

const listingCitation = (handle: string, c: CatalogCard): Citation => ({
  handle,
  target: { kind: "catalogItem", catalogItemId: c.id, title: c.title },
});

const cottage = card("decatur-brick-cottage");
const bungalow = card("virginia-highland-bungalow");
const farmhouse = card("decatur-modern-farmhouse");

/** The bungalow's cover as a withdrawn photo: the CDN answers 404, the card shows its fallback. */
const withdrawnBungalow: CatalogCard = {
  ...bungalow,
  coverImage: bungalow.coverImage && {
    ...bungalow.coverImage,
    url: `${UNSPLASH_ORIGIN}/${WITHDRAWN_PHOTO}?w=1920&h=1280&fit=crop&fm=webp&q=70`,
    variants: bungalow.coverImage.variants.map((v) => ({
      ...v,
      url: `${UNSPLASH_ORIGIN}/${WITHDRAWN_PHOTO}?w=${v.width}&fm=${v.type.slice(6)}`,
    })),
  },
};

// ── Slots and bookings (Maya Chen, in-person showings, Saturday and Monday) ──

function pickSlots(): SlotOffer[] {
  const all =
    freeSlots(
      store,
      {
        serviceKey: "in-person-showing",
        from: "2026-12-12",
        to: "2026-12-14",
        resourceKey: "maya-chen",
      },
      100,
    ) ?? [];
  const byDay = new Map<string, SlotOffer[]>();
  for (const slot of all) {
    const day = slot.label.split(" · ")[0] ?? "";
    byDay.set(day, [...(byDay.get(day) ?? []), slot]);
  }
  return [...byDay.values()].slice(0, 2).flatMap((day) => {
    const step = Math.max(1, Math.floor(day.length / 3));
    return [day[0], day[step], day[step * 2]].filter((s): s is SlotOffer => s !== undefined);
  });
}

export const slots = pickSlots();
const chosen = slots[1] ?? slots[0];
if (chosen === undefined) throw new Error("preview fixtures: no free slots");
export const chosenSlot = chosen;
/**
 * The three free times nearest the one that was "just taken" (itself excluded), in time order.
 * The mock engine's `alternatives` returns the day's first slots; the server's will look around
 * the taken time (2.4), which is what the card should show.
 */
export const takenAlternatives = (alternatives(store, chosen, 100) ?? [])
  .filter((slot) => slot.slotToken !== chosen.slotToken)
  .sort(
    (a, b) =>
      Math.abs(Date.parse(a.start) - Date.parse(chosen.start)) -
      Math.abs(Date.parse(b.start) - Date.parse(chosen.start)),
  )
  .slice(0, 3)
  .sort((a, b) => a.start.localeCompare(b.start));

export const contact: ContactDraft = {
  name: "Jordan Ellis",
  email: "jordan.ellis@example.com",
  phone: "",
};

const bookingId = fixtureId(config.key, "booking", "preview-chat-booking");
export const booking: Booking = {
  id: bookingId,
  refCode: bookingReference(brandName, bookingId),
  status: "confirmed",
  start: chosen.start,
  end: chosen.end,
  label: chosen.label,
  timeZone: chosen.timeZone,
  service: chosen.service,
  resource: chosen.resource,
  lead: { id: fixtureId(config.key, "lead", "preview-chat-lead"), name: contact.name },
  catalogItem: { id: farmhouse.id, title: farmhouse.title },
  channel: "widget",
  version: 1,
  createdAt: iso(PREVIEW_NOW),
  updatedAt: iso(PREVIEW_NOW),
};

// ── Messages ──

let serial = 0;
const id = (label: string) => `preview-${label}-${++serial}`;
export const user = (text: string, extra: Partial<ChatMessage> = {}): ChatMessage => ({
  id: id("user"),
  role: "user",
  parts: [{ type: "text", text }],
  ...extra,
});
const assistant = (parts: ChatPart[], extra: Partial<ChatMessage> = {}): ChatMessage => ({
  id: id("assistant"),
  role: "assistant",
  parts,
  ...extra,
});

export const SEARCH_CALL = "call-search-homes";
export const AVAILABILITY_CALL = "call-check-saturday";

const homesQuestion = "Do you have any 3-bedroom homes near Decatur?";
const homesAnswer =
  "Yes, here are three homes near Decatur. The 1938 brick cottage [[c1]] has an updated kitchen and a large rear deck, and the bungalow in Virginia-Highland [[c2]] is two blocks from John Howell Park.\n\nIf you'd like more room, the new farmhouse near Decatur Square [[c3]] has five bedrooms and a screened porch.";

function searchOutput(cards: CatalogCard[]): SearchCatalogOutput {
  return { total: cards.length, items: cards.map((c, i) => ({ handle: `c${i + 1}`, card: c })) };
}

export function homesExchange(options: { withdrawn?: boolean } = {}): ChatMessage[] {
  const cards = [cottage, options.withdrawn ? withdrawnBungalow : bungalow, farmhouse];
  return [
    user(homesQuestion),
    assistant([
      {
        type: "tool-search_catalog",
        toolCallId: SEARCH_CALL,
        state: "output-available",
        output: searchOutput(cards),
      },
      { type: "text", text: homesAnswer, state: "done" },
      {
        type: "data-citations",
        data: { items: cards.map((c, i) => listingCitation(`c${i + 1}`, c)) },
      },
    ]),
  ];
}

export function homesQuestionOnly(): ChatMessage[] {
  return [user(homesQuestion)];
}

export function homesSearching(): ChatMessage[] {
  return [
    user(homesQuestion),
    assistant([{ type: "tool-search_catalog", toolCallId: SEARCH_CALL, state: "input-available" }]),
  ];
}

/** Mid-answer: the second marker is cut off (`[[c`) and hidden; no `data-citations` yet. */
export function homesStreaming(stopped = false): ChatMessage[] {
  const cut = homesAnswer.indexOf("[[c2]]") + 3;
  return [
    user(homesQuestion),
    assistant(
      [
        {
          type: "tool-search_catalog",
          toolCallId: SEARCH_CALL,
          state: "output-available",
          output: searchOutput([cottage, bungalow, farmhouse]),
        },
        { type: "text", text: homesAnswer.slice(0, cut), state: stopped ? "done" : "streaming" },
      ],
      stopped ? { stopped: true } : {},
    ),
  ];
}

export function homesFailed(): ChatMessage[] {
  const notice: NoticePart = {
    level: "error",
    code: "UNAVAILABLE",
    message: "The assistant is busy right now. Try again in a moment.",
    retryAfterSec: null,
  };
  return [
    user(homesQuestion),
    assistant([
      {
        type: "tool-search_catalog",
        toolCallId: SEARCH_CALL,
        state: "output-available",
        output: searchOutput([cottage, bungalow, farmhouse]),
      },
      {
        type: "text",
        text: `${homesAnswer.slice(0, homesAnswer.indexOf(" and the bungalow"))},`,
        state: "done",
      },
      { type: "data-citations", data: { items: [listingCitation("c1", cottage)] } },
      { type: "data-notice", data: notice },
    ]),
  ];
}

export function showingExchange(): ChatMessage[] {
  return [
    ...homesExchange(),
    user("Can I see the farmhouse this Saturday?"),
    assistant([
      {
        type: "tool-check_availability",
        toolCallId: AVAILABILITY_CALL,
        state: "output-available",
        output: {
          status: "ok",
          timeZone: config.booking.timezone,
          from: "2026-12-12",
          to: "2026-12-14",
          slots,
        },
      },
      {
        type: "text",
        text: "Maya Chen can show you the farmhouse [[c3]] on Saturday, and I've added Monday in case it suits you better. Choose a time: nothing is booked until you confirm [[c4]].",
        state: "done",
      },
      {
        type: "data-citations",
        data: {
          items: [
            listingCitation("c3", farmhouse),
            chunkCitation("c4", "How showings work", "Booking a showing"),
          ],
        },
      },
    ]),
  ];
}

export function showingsAnswer(): ChatMessage[] {
  return [
    user("How do showings work, and can I bring my partner?"),
    assistant([
      {
        type: "text",
        text: "Here's how showings work:\n\n- **In person:** 30 minutes at the home with one of our agents [[c1]].\n- **Virtual:** 20 minutes by video [[c1]].\n\nYou can bring anyone you like, including your partner. Let us know ahead of time if you need an accessible route or another accommodation [[c2]]. Please bring a photo ID to *in-person* showings [[c3]].",
        state: "done",
      },
      {
        type: "data-citations",
        data: {
          items: [
            chunkCitation("c1", "How showings work", "How long a showing takes"),
            chunkCitation("c2", "How showings work", "Who can attend"),
            chunkCitation("c3", "How showings work", "What to bring"),
          ],
        },
      },
    ]),
  ];
}

export function petsExchange(): ChatMessage[] {
  return [
    user("Can I rent with a dog?"),
    assistant([
      {
        type: "text",
        text: "Pets are considered for most of our rentals, and each listing states any limits on size or number [[c1]]. An assistance animal isn't a pet: there's no pet deposit or pet rent for it, and you can request one as an accommodation at any time [[c1]].",
        state: "done",
      },
      {
        type: "data-citations",
        data: { items: [chunkCitation("c1", "Renting with us", "Pets and assistance animals")] },
      },
    ]),
  ];
}

/**
 * The agent asked to book (a `book_appointment` approval request): the same card with read-only
 * details. `forged` uses a token the server never offered, so Approve stays disabled (D3).
 */
export function modelApproval(forged = false): ChatMessage[] {
  return [
    ...showingExchange(),
    user(`Please book Saturday at 11:15. I'm ${contact.name}, ${contact.email}.`),
    assistant([
      {
        type: "tool-book_appointment",
        toolCallId: "call-book-saturday",
        state: "approval-requested",
        approval: { id: "approval-preview-1" },
        input: {
          slotToken: forged ? "mock.not-offered-by-the-server" : chosenSlot.slotToken,
          name: contact.name,
          email: contact.email,
          phone: null,
          itemRef: "c3",
        },
      },
    ]),
  ];
}

// ── Booking flows (keyed by the picker's tool-call ID) ──

const pending = (phase: "pending" | "busy"): BookingFlow => ({
  phase,
  slotToken: chosen.slotToken,
  contact,
  contactMode: "edit",
  listingId: farmhouse.id,
});

export const flows = {
  approval: { [AVAILABILITY_CALL]: pending("pending") },
  approvalBusy: { [AVAILABILITY_CALL]: pending("busy") },
  booked: {
    [AVAILABILITY_CALL]: { phase: "booked", booking, email: contact.email, undoSecondsLeft: 10 },
  },
  undone: { [AVAILABILITY_CALL]: { phase: "undone", booking } },
  declined: { [AVAILABILITY_CALL]: { phase: "declined" } },
  slotTaken: {
    [AVAILABILITY_CALL]: {
      phase: "slot_taken",
      alternatives: takenAlternatives,
      contact,
      contactMode: "edit",
      listingId: farmhouse.id,
    },
  },
} satisfies Record<string, Record<string, BookingFlow>>;

/** For tests: everything the fixtures put on screen, to parse with the contract schemas. */
export const contractSamples = {
  cards: [cottage, bungalow, farmhouse, withdrawnBungalow],
  slots,
  takenAlternatives,
  booking,
};
