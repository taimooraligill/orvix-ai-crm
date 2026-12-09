import type {
  Booking,
  CatalogCard,
  Citation,
  ResourceSummary,
  SlotOffer,
} from "@orvix-ai-crm/contracts";
import type { ChatMessage, ChatTerms, PropertyCardView } from "../chat/types";

/**
 * Contract-shaped samples for the chat tests (packages/ui can't read the vertical seed). Neutral
 * names only (the brand-literal guard), fictional people, images as data URLs (no network).
 */

/** A 3:2 SVG that every browser decodes. */
export const OK_IMAGE =
  "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='30' height='20'><rect width='30' height='20' fill='%23889'/></svg>";
/** Bytes that claim to be WebP but don't decode: the `error` event fires, with no network. */
export const BROKEN_IMAGE = "data:image/webp;base64,AAAAAAAA";

export const terms: ChatTerms = {
  booking: "Visit",
  catalogItem: "Listing",
  catalogItems: "Listings",
};

export const resource: ResourceSummary = {
  id: "10000000-0000-4000-8000-000000000001",
  key: "sam-rivera",
  name: "Sam Rivera",
  kind: "agent",
  roleTitle: "Senior Agent",
  avatarUrl: null,
};

const slot = (n: number, day: string, hour: string): SlotOffer => ({
  slotToken: `mock.token-${n}`,
  start: `${day}T${hour}:00.000Z`,
  end: `${day}T${hour.slice(0, 2)}:30:00.000Z`,
  label: `Sat, Dec ${day.slice(8)} · ${hour} PM UTC`,
  timeZone: "UTC",
  service: { key: "visit", name: "In-person visit", durationMin: 30 },
  resource,
});

export const slots: SlotOffer[] = [
  slot(1, "2026-12-12", "14:00"),
  slot(2, "2026-12-12", "15:00"),
  slot(3, "2026-12-14", "16:00"),
];
export const alternativesSample: SlotOffer[] = [
  slot(4, "2026-12-12", "16:00"),
  slot(5, "2026-12-12", "17:00"),
  slot(6, "2026-12-14", "13:00"),
];

const image = (url: string, alt: string) => ({
  url,
  alt,
  width: 1920,
  height: 1280,
  variants: [],
  credit: {
    authorName: "Alex Doe",
    authorUrl: "https://example.com/alex",
    sourceName: "Example Photos",
    sourceUrl: "https://example.com/photos",
  },
});

const cardOf = (n: number, title: string, url: string, alt: string): CatalogCard => ({
  id: `20000000-0000-4000-8000-00000000000${n}`,
  origin: "inherited",
  title,
  subtitle: null,
  category: "house",
  priceCents: 50_000_000 + n * 1_000_000,
  priceInterval: "one_time",
  currency: "USD",
  summary: "A sample listing.",
  highlights: [],
  locationLabel: "Sample Town",
  coverImage: image(url, alt),
  imageCount: 5,
  hasVideo: n === 1,
  attributes: { bedrooms: 3 },
  active: true,
});

export const cards: CatalogCard[] = [
  cardOf(1, "Brick house with a porch", OK_IMAGE, "A brick house with a deep front porch"),
  cardOf(2, "Cottage with a garden", BROKEN_IMAGE, "A white cottage behind a flower garden"),
];

export const formatCard = (card: CatalogCard): PropertyCardView => ({
  id: card.id,
  title: card.title,
  priceLabel: `$${(card.priceCents / 100).toLocaleString("en-US")}`,
  factLabels: ["3 bedrooms", "2 bathrooms"],
  locationLabel: card.locationLabel,
  cover: card.coverImage,
  hasVideo: card.hasVideo,
});

export const chunkCitation = (handle: string, heading: string): Citation => ({
  handle,
  target: {
    kind: "chunk",
    chunkId: "30000000-0000-4000-8000-000000000001",
    documentId: "30000000-0000-4000-8000-000000000002",
    title: "How visits work",
    headingPath: ["How visits work", heading],
  },
});

export const listingCitation = (handle: string, card: CatalogCard): Citation => ({
  handle,
  target: { kind: "catalogItem", catalogItemId: card.id, title: card.title },
});

export const booking: Booking = {
  id: "40000000-0000-4000-8000-000000000001",
  refCode: "SR-7K3M9Q",
  status: "confirmed",
  start: slots[0]?.start ?? "",
  end: slots[0]?.end ?? "",
  label: slots[0]?.label ?? "",
  timeZone: "UTC",
  service: { key: "visit", name: "In-person visit", durationMin: 30 },
  resource,
  lead: { id: "50000000-0000-4000-8000-000000000001", name: "Jordan Ellis" },
  catalogItem: { id: cards[0]?.id ?? "", title: cards[0]?.title ?? "" },
  channel: "widget",
  version: 1,
  createdAt: "2026-12-10T15:00:00.000Z",
  updatedAt: "2026-12-10T15:00:00.000Z",
};

export const contact = { name: "Jordan Ellis", email: "jordan@example.com", phone: "" };

let serial = 0;
export const userMessage = (text: string): ChatMessage => ({
  id: `u-${++serial}`,
  role: "user",
  parts: [{ type: "text", text }],
});

/** Search results, then a picker with the first listing cited (a full booking conversation). */
export function bookingConversation(): ChatMessage[] {
  return [
    userMessage("Do you have houses?"),
    {
      id: "a-search",
      role: "assistant",
      parts: [
        {
          type: "tool-search_catalog",
          toolCallId: "call-search",
          state: "output-available",
          output: { total: 2, items: cards.map((card, i) => ({ handle: `c${i + 1}`, card })) },
        },
        { type: "text", text: "Here are two [[c1]] [[c2]].", state: "done" },
        {
          type: "data-citations",
          data: { items: cards.map((card, i) => listingCitation(`c${i + 1}`, card)) },
        },
      ],
    },
    userMessage("Can I see the first one?"),
    {
      id: "a-slots",
      role: "assistant",
      parts: [
        {
          type: "tool-check_availability",
          toolCallId: "call-slots",
          state: "output-available",
          output: { status: "ok", timeZone: "UTC", from: "2026-12-12", to: "2026-12-14", slots },
        },
        { type: "text", text: "Sam can show you the brick house [[c1]].", state: "done" },
        {
          type: "data-citations",
          data: { items: [listingCitation("c1", cards[0] as CatalogCard)] },
        },
      ],
    },
  ];
}
