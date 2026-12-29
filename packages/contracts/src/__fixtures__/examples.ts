/**
 * Valid and invalid examples for every exported schema (test data only; not exported by the
 * package). `contracts.test.ts` fails if an exported schema has no entry here, and checks that
 * every valid example survives `JSON.stringify` → `JSON.parse` → validate unchanged.
 *
 * Demo data: fictional people (`example.com`, 555-01xx numbers) and a fictional street address.
 */

export type Invalid = { value: unknown; path?: (string | number)[] };
export type Examples = { valid: unknown[]; invalid: Invalid[] };

export const id = (n: number) => `3f1b8c2e-9d4a-4f6b-8a2c-${n.toString(16).padStart(12, "0")}`;
export const T0 = "2026-03-10T14:00:00.000Z";
export const T1 = "2026-03-10T14:30:00.000Z";
export const TOKEN = "eyJ0IjoiZGVtbyIsInMiOjF9.c2lnbmF0dXJlLXNpZ25hdHVyZQ";

export const credit = () => ({
  authorName: "Jane Doe",
  authorUrl: "https://unsplash.com/@janedoe?utm_source=orvix_ai_crm&utm_medium=referral",
  sourceName: "Unsplash",
  sourceUrl: "https://unsplash.com/?utm_source=orvix_ai_crm&utm_medium=referral",
});
export const image = () => ({
  url: "/media/listings/garnet-row/1-960.webp",
  alt: "Front of a two-story brick home with a covered porch",
  width: 1920,
  height: 1280,
  variants: [
    { url: "/media/listings/garnet-row/1-960.avif", width: 960, type: "image/avif" },
    { url: "/media/listings/garnet-row/1-1920.avif", width: 1920, type: "image/avif" },
  ],
  credit: null,
});
export const video = () => ({
  url: "/media/listings/garnet-row/walkthrough-1080.mp4",
  posterUrl: "/media/listings/garnet-row/walkthrough-poster.webp",
  alt: "Walkthrough of the living room and kitchen",
  durationSec: 12,
  credit: { ...credit(), sourceName: "Coverr", sourceUrl: "https://coverr.co" },
});
export const location = () => ({
  label: "Park Slope, Brooklyn, NY",
  addressLine: "418 Garnet Row",
  area: "Park Slope",
  locality: "Brooklyn",
  region: "NY",
  postalCode: "11215",
  countryCode: "US",
});
export const service = () => ({
  key: "in-person-showing",
  name: "In-person showing",
  durationMin: 30,
});
export const resource = () => ({
  id: id(1),
  key: "maya-chen",
  name: "Maya Chen",
  kind: "agent",
  roleTitle: "Senior Buyer's Agent",
  avatarUrl: "/media/team/maya-chen-256.webp",
});
export const slot = () => ({
  slotToken: TOKEN,
  start: T0,
  end: T1,
  label: "Tue, Mar 10 · 10:00–10:30 AM EDT",
  timeZone: "America/New_York",
  service: service(),
  resource: resource(),
});
export const booking = () => ({
  id: id(2),
  refCode: "CF-7K3M9Q",
  status: "confirmed",
  start: T0,
  end: T1,
  label: "Tue, Mar 10 · 10:00–10:30 AM EDT",
  timeZone: "America/New_York",
  service: service(),
  resource: resource(),
  lead: { id: id(3), name: "Jordan Lee" },
  catalogItem: { id: id(4), title: "Three-bed brick townhouse with garden" },
  channel: "agent",
  version: 1,
  createdAt: T0,
  updatedAt: T0,
});
export const attributes = () => ({
  bedrooms: 3,
  bathrooms: 2.5,
  areaSqft: 1850,
  parking: "garage",
  features: ["yard", "fireplace"],
  neighborhood: "Park Slope",
});
const itemFields = () => ({
  title: "Three-bed brick townhouse with garden",
  subtitle: "Renovated 1899 rowhouse, two blocks from the park",
  category: "townhouse",
  priceCents: 189_500_000,
  priceInterval: "one_time",
  summary: "A sunlit three-bedroom townhouse with a private garden and a renovated kitchen.",
  description:
    "Built in 1899 and renovated in 2021, this brick townhouse keeps its original moldings.\n\nThe garden faces south.",
  highlights: ["Private south-facing garden", "Chef's kitchen", "Two blocks from the park"],
  location: location(),
  media: {
    images: [image(), { ...image(), url: "/media/listings/garnet-row/2-1920.webp" }],
    video: video(),
  },
  attributes: attributes(),
  active: true,
});
export const catalogItem = () => ({
  id: id(4),
  origin: "inherited",
  ...itemFields(),
  currency: "USD",
  createdAt: T0,
  updatedAt: T0,
});
export const catalogCard = () => ({
  id: id(4),
  origin: "own",
  title: "Three-bed brick townhouse with garden",
  subtitle: null,
  category: "townhouse",
  priceCents: 320_000,
  priceInterval: "month",
  currency: "USD",
  summary: "A sunlit three-bedroom townhouse for rent.",
  highlights: ["Private garden"],
  locationLabel: "Park Slope, Brooklyn, NY",
  coverImage: image(),
  imageCount: 5,
  hasVideo: true,
  attributes: attributes(),
  active: true,
});
const leadFields = () => ({
  id: id(3),
  name: "Jordan Lee",
  email: "jordan.lee@example.com",
  phone: "+1 (555) 010-0199",
  stage: "booked",
  urgency: "high",
  intent: "Buy a three-bed home near the park this spring.",
  score: 82,
  budgetMinCents: 150_000_000,
  budgetMaxCents: 200_000_000,
  budgetInterval: "one_time",
  currency: "USD",
  source: "agent",
  createdAt: T0,
  updatedAt: T1,
});
export const leadCard = () => ({
  ...leadFields(),
  nextBooking: { id: id(2), start: T0, label: "Tue, Mar 10 · 10:00 AM EDT" },
});
export const citation = () => ({
  handle: "c3",
  target: {
    kind: "chunk",
    chunkId: id(5),
    documentId: id(6),
    title: "Buyer FAQ",
    headingPath: ["Showings", "What to bring"],
  },
});
const documentSummary = () => ({
  id: id(6),
  origin: "inherited",
  title: "Buyer FAQ",
  sourceType: "seed",
  catalogItemId: null,
  status: "ready",
  chunkCount: 4,
  bytes: 5120,
  createdAt: T0,
  updatedAt: T0,
});
const chunk = () => ({
  id: id(5),
  ordinal: 0,
  headingPath: ["Showings"],
  content: "Bring a photo ID to every showing.",
  tokenCount: 9,
});
const hours = () => ({
  mon: [["09:00", "17:30"]],
  tue: [
    ["10:00", "13:00"],
    ["14:00", "18:00"],
  ],
  wed: [["09:00", "17:30"]],
  thu: [["09:00", "17:30"]],
  fri: [["09:00", "17:30"]],
  sat: [["10:00", "14:00"]],
  sun: [],
});
const exception = () => ({
  id: id(7),
  resourceId: id(1),
  kind: "blackout",
  start: T0,
  end: T1,
  note: "Team training",
});
const evalRun = () => ({
  id: id(8),
  gitSha: "9313470",
  mode: "replay",
  provider: "google",
  model: "gemini-3.5-flash-lite",
  k: 3,
  cases: 10,
  passedFirst: 9,
  passedEvery: 8,
  p50Ms: 1200,
  p95Ms: 3400,
  tokens: 48_000,
  startedAt: T0,
});
const insightsPeriod = (over: object = {}) => ({
  conversations: 12,
  replayConversations: 1,
  bookings: { byAssistant: 3, picked: 1 },
  replies: { finished: 30, stopped: 1, failed: 0 },
  replyMs: { p50: 1800, p95: 4200 },
  firstWordsMs: { p50: 830, p95: 1400 },
  tokensPerConversation: { p50: 3200, p95: null },
  ...over,
});
const insightsDay = (over: object = {}) => ({
  day: "2026-03-10",
  conversations: 6,
  bookings: 2,
  replies: 14,
  replyMs: { p50: null, p95: null },
  ...over,
});
const problem = (code: string, status: number) => ({
  type: `https://demo.example.com/problems/${code.toLowerCase().replaceAll("_", "-")}`,
  title: "Problem",
  status,
  detail: null,
  code,
});
const modelSlot = () => ({
  slotToken: TOKEN,
  label: "Tue, Mar 10 · 10:00 AM EDT",
  resource: "Maya Chen",
});
const modelBooking = () => ({
  refCode: "CF-7K3M9Q",
  label: "Tue, Mar 10 · 10:00 AM EDT",
  service: "In-person showing",
  resource: "Maya Chen",
});
export const EXAMPLES: Record<string, Examples> = {
  // ── time ──
  Instant: {
    valid: [T0, "1999-12-31T23:59:59.999Z"],
    invalid: [
      { value: "2026-03-10T14:00:00Z" },
      { value: "2026-03-10T09:00:00.000-05:00" },
      { value: "2026-02-30T00:00:00.000Z" },
    ],
  },
  LocalDate: {
    valid: ["2026-03-10", "2028-02-29"],
    invalid: [{ value: "2026-02-29" }, { value: "10/03/2026" }],
  },
  LlmLocalDate: {
    valid: ["2026-03-10"],
    invalid: [{ value: "2026-13-01" }, { value: "2026-3-1" }],
  },
  TimeOfDay: {
    valid: ["09:30", "00:00", "23:59"],
    invalid: [{ value: "24:00" }, { value: "9:30" }],
  },
  TimeZone: {
    valid: ["UTC", "America/New_York", "Europe/London"],
    invalid: [{ value: "EST" }, { value: "+05:00" }, { value: "Europe/Atlantis" }],
  },
  WeeklyHours: {
    valid: [hours()],
    invalid: [
      { value: { ...hours(), sun: [["10:00", "09:00"]] }, path: ["sun"] },
      { value: { ...hours(), sun: undefined }, path: ["sun"] },
    ],
  },

  // ── primitives ──
  Uuid: {
    valid: [id(1), "01938a7e-2b4c-7d8e-9f01-23456789abcd"],
    invalid: [{ value: "00000000-0000-0000-0000-000000000001" }],
  },
  UserId: {
    valid: ["Xh3kL9mQ2pR7tV1wY5zA8bC4dE6fG0hJ"],
    invalid: [{ value: "short" }, { value: "has space in it" }],
  },
  Slug: { valid: ["in-person-showing"], invalid: [{ value: "In Person" }, { value: "-x" }] },
  FieldKey: { valid: ["bedroomsMin"], invalid: [{ value: "Bedrooms" }, { value: "bedrooms-min" }] },
  RefCode: {
    valid: ["CF-7K3M9Q", "cf-7k3m9q", "AB12CD"],
    invalid: [{ value: "CF" }, { value: "CF 7K3M9Q" }],
  },
  SlotToken: {
    valid: [TOKEN],
    invalid: [{ value: "short" }, { value: `${TOKEN}=` }, { value: "x".repeat(257) }],
  },
  Cursor: { valid: ["eyJvZmZzZXQiOjUwfQ"], invalid: [{ value: "a b" }] },
  CitationHandle: {
    valid: ["c1", "c999"],
    invalid: [{ value: "c0" }, { value: "c1000" }, { value: "C1" }],
  },
  GitSha: {
    valid: ["9313470", "93134701e3cf1ae92f13ef7315d1c4505de2f106"],
    invalid: [{ value: "931347" }, { value: "ABCDEF0" }],
  },
  PersonName: {
    valid: ["Jordan Lee", "José Ñúñez", "李小龙"],
    invalid: [{ value: "" }, { value: "   " }, { value: "Line\nbreak" }, { value: "evil‮eman" }],
  },
  Email: { valid: ["jordan.lee@example.com"], invalid: [{ value: "jordan@" }, { value: "a@b" }] },
  LlmEmail: { valid: ["Jordan.Lee+demo@Example.com"], invalid: [{ value: "not an email" }] },
  Phone: {
    valid: ["+1 (555) 010-0199", "555.010.0199", "+442079460000"],
    invalid: [{ value: "123" }, { value: "call me" }, { value: "+1 555 010 0199 0199 0199" }],
  },
  Contact: {
    valid: [{ name: "Jordan Lee", email: "jordan.lee@example.com", phone: null }],
    invalid: [{ value: { name: "Jordan Lee", email: "jordan.lee@example.com" }, path: ["phone"] }],
  },
  Currency: { valid: ["USD", "EUR", "GBP", "JPY"], invalid: [{ value: "usd" }, { value: "ABC" }] },
  MinorUnits: { valid: [0, 189_500_000], invalid: [{ value: -1 }, { value: 1.5 }] },
  WholeUnits: { valid: [0, 500_000], invalid: [{ value: -1 }, { value: 499.99 }] },
  MediaUrl: {
    valid: [
      "/media/listings/garnet-row/1-1920.webp",
      "https://images.example.com/photo-123.jpg?w=1920&fm=webp",
    ],
    invalid: [
      { value: "javascript:alert(1)" },
      { value: "data:image/png;base64,AAAA" },
      { value: "http://images.example.com/a.jpg" },
      { value: "//images.example.com/a.jpg" },
      { value: "/media/../secrets" },
      { value: "https://user:pass@example.com/a.jpg" },
      { value: "https://127.0.0.1/a.jpg" },
      { value: "media/a.jpg" },
    ],
  },
  HttpsUrl: {
    valid: ["https://unsplash.com/@janedoe?utm_source=orvix_ai_crm&utm_medium=referral"],
    invalid: [
      { value: "/media/a.webp" },
      { value: "http://unsplash.com/@janedoe" },
      { value: "javascript:alert(1)" },
      { value: "https://user:pass@example.com/" },
    ],
  },
  MediaCredit: {
    valid: [
      credit(),
      { ...credit(), authorUrl: null },
      { authorName: null, authorUrl: null, sourceName: "Coverr", sourceUrl: "https://coverr.co" },
    ],
    invalid: [
      { value: { ...credit(), authorName: null }, path: ["authorUrl"] },
      { value: { ...credit(), sourceUrl: "http://unsplash.com" }, path: ["sourceUrl"] },
      { value: { ...credit(), sourceName: "" }, path: ["sourceName"] },
    ],
  },
  MediaVariant: {
    valid: [
      { url: "/media/a-960.avif", width: 960, type: "image/avif" },
      {
        url: "https://images.unsplash.com/photo-1600585154340-be6161a56a0c?ixid=M3w1&w=1920&fm=webp&fit=crop",
        width: 1920,
        type: "image/webp",
      },
    ],
    invalid: [
      { value: { url: "/media/a.gif", width: 960, type: "image/gif" }, path: ["type"] },
      { value: { url: "/media/a.avif", width: 0, type: "image/avif" }, path: ["width"] },
    ],
  },
  MediaImage: {
    valid: [image(), { ...image(), width: null, height: null, variants: [], credit: credit() }],
    invalid: [
      { value: { ...image(), alt: "" }, path: ["alt"] },
      {
        value: { ...image(), variants: [image().variants[0], image().variants[0]] },
        path: ["variants"],
      },
      { value: { ...image(), credit: undefined }, path: ["credit"] },
    ],
  },
  MediaVideo: {
    valid: [video(), { ...video(), credit: null }],
    invalid: [{ value: { ...video(), posterUrl: "javascript:void(0)" }, path: ["posterUrl"] }],
  },
  CountryCode: { valid: ["US", "GB"], invalid: [{ value: "us" }, { value: "USA" }] },
  Location: {
    valid: [
      location(),
      { ...location(), addressLine: null, area: null, region: null, postalCode: null },
    ],
    invalid: [{ value: { ...location(), countryCode: "United States" }, path: ["countryCode"] }],
  },
  Ok: { valid: [{ ok: true }], invalid: [{ value: { ok: false } }] },

  // ── errors ──
  ProblemIssue: {
    valid: [{ path: ["contact", "email"], message: "must be an email address" }],
    invalid: [{ value: { path: [-1], message: "x" } }],
  },
  Problem: {
    valid: [
      problem("NOT_FOUND", 404),
      { ...problem("SLOT_TAKEN", 409), alternatives: [slot()] },
      { ...problem("VALIDATION_FAILED", 400), issues: [{ path: ["text"], message: "too long" }] },
      { ...problem("RATE_LIMITED", 429), retryAfterSec: 30 },
      { ...problem("UNAVAILABLE", 503), retryAfterSec: null },
    ],
    invalid: [
      { value: problem("NOT_FOUND", 400), path: ["status"] },
      { value: problem("SLOT_TAKEN", 409), path: ["alternatives"] },
      { value: { ...problem("INTERNAL", 500), stack: "Error: at x" } },
    ],
  },

  // ── booking ──
  ServiceRef: { valid: [service()], invalid: [{ value: { ...service(), durationMin: 0 } }] },
  ResourceSummary: {
    valid: [resource(), { ...resource(), roleTitle: null, avatarUrl: null }],
    invalid: [{ value: { ...resource(), avatarUrl: "javascript:x" }, path: ["avatarUrl"] }],
  },
  SlotOffer: { valid: [slot()], invalid: [{ value: { ...slot(), end: T0 }, path: ["end"] }] },
  CatalogItemRef: {
    valid: [{ id: id(4), title: "Townhouse" }],
    invalid: [{ value: { id: "4", title: "x" } }],
  },
  Booking: {
    valid: [booking(), { ...booking(), lead: null, catalogItem: null, status: "cancelled" }],
    invalid: [{ value: { ...booking(), version: 0 }, path: ["version"] }],
  },
  BookingCreateRequest: {
    valid: [
      {
        slotToken: TOKEN,
        contact: { name: "Jordan Lee", email: "jordan.lee@example.com", phone: null },
        catalogItemId: id(4),
        idempotencyKey: id(9),
      },
    ],
    invalid: [{ value: { slotToken: TOKEN, tenantId: id(1) } }],
  },
  BookingRescheduleRequest: {
    valid: [{ slotToken: TOKEN, version: 2 }],
    invalid: [{ value: { slotToken: TOKEN } }],
  },
  BookingCancelRequest: { valid: [{ version: 1 }], invalid: [{ value: { version: "1" } }] },
  AvailabilityQuery: {
    valid: [
      { serviceKey: "in-person-showing", from: "2026-03-10", to: "2026-03-16" },
      {
        serviceKey: "virtual-showing",
        from: "2026-03-10",
        to: "2026-03-10",
        resourceKey: "maya-chen",
      },
      {
        serviceKey: "virtual-showing",
        from: "2026-03-10",
        to: "2026-03-10",
        resourceKey: "maya-chen",
        excludeBookingId: id(3),
      },
    ],
    invalid: [
      { value: { serviceKey: "x", from: "2026-03-16", to: "2026-03-10" }, path: ["to"] },
      {
        value: { serviceKey: "x", from: "2026-03-10", to: "2026-03-10", excludeBookingId: "abc" },
        path: ["excludeBookingId"],
      },
      { value: { serviceKey: "x", from: "2026-03-01", to: "2026-05-01" }, path: ["to"] },
    ],
  },
  AvailabilityResponse: {
    valid: [{ timeZone: "America/New_York", slots: [slot()] }],
    invalid: [{ value: { timeZone: "EST", slots: [] } }],
  },

  // ── catalog ──
  AttributeValue: {
    valid: ["garage", "Old Fourth Ward", "2026-12-10", 3, 2.5, true, ["yard"]],
    // Text follows the wire rule for all text (1.10a, ADR-0014 "Revision 1.10").
    invalid: [
      { value: null },
      { value: { a: 1 } },
      { value: "" },
      { value: "   " },
      { value: "Decatur\u202e" },
      { value: "Decatur\u2066x" },
      { value: "Line\nbreak" },
      { value: "Bell\u0007" },
      { value: "x".repeat(501) },
    ],
  },
  Attributes: { valid: [attributes()], invalid: [{ value: { "Not-A-Key": 1 } }] },
  CatalogMedia: {
    valid: [
      { images: [image()], video: null },
      { images: [], video: video() },
    ],
    invalid: [
      { value: { images: Array.from({ length: 21 }, image), video: null }, path: ["images"] },
    ],
  },
  CatalogItem: {
    valid: [
      catalogItem(),
      { ...catalogItem(), location: null, media: { images: [], video: null } },
    ],
    invalid: [
      { value: { ...catalogItem(), description: "Has a \u0007 bell" }, path: ["description"] },
      { value: { ...catalogItem(), highlights: Array(9).fill("x") }, path: ["highlights"] },
    ],
  },
  CatalogCard: {
    valid: [
      catalogCard(),
      { ...catalogCard(), coverImage: null, locationLabel: null, hasVideo: false },
    ],
    invalid: [{ value: { ...catalogCard(), description: "long text" } }],
  },
  CatalogItemCreateRequest: {
    valid: [itemFields()],
    invalid: [
      { value: { ...itemFields(), currency: "USD" } },
      { value: { ...itemFields(), priceCents: 1.5 } },
    ],
  },
  CatalogItemPatchRequest: {
    valid: [{ title: "New title" }, { priceCents: 1000, active: false }],
    invalid: [{ value: {} }, { value: { id: id(4) } }],
  },
  RangeFilter: {
    valid: [
      { min: 3, max: null },
      { min: 1, max: 2.5 },
    ],
    invalid: [{ value: { min: null, max: null } }, { value: { min: 5, max: 2 }, path: ["max"] }],
  },
  OptionsFilter: { valid: [{ anyOf: ["garage"] }], invalid: [{ value: { anyOf: [] } }] },
  ToggleFilter: { valid: [{ equals: true }], invalid: [{ value: { equals: "yes" } }] },
  CatalogFilterValue: {
    valid: [{ min: 3, max: null }, { anyOf: ["condo"] }, { equals: false }],
    invalid: [{ value: { gt: 3 } }],
  },
  CatalogSearchRequest: {
    valid: [
      {
        query: "garden",
        category: "townhouse",
        priceInterval: "one_time",
        price: { min: null, max: 200_000_000 },
        filters: {
          bedrooms: { min: 3, max: null },
          parking: { anyOf: ["garage"] },
          pool: { equals: true },
        },
        sort: "price_asc",
        includeInactive: false,
        cursor: null,
        limit: 24,
      },
    ],
    invalid: [
      {
        value: {
          query: null,
          category: null,
          priceInterval: null,
          price: null,
          filters: {},
          sort: "cheapest",
          includeInactive: false,
          cursor: null,
          limit: 24,
        },
        path: ["sort"],
      },
    ],
  },
  CatalogSearchResponse: {
    valid: [{ items: [catalogCard()], nextCursor: null }],
    invalid: [{ value: { items: [], nextCursor: "a b" } }],
  },

  // ── chat ──
  ChatText: {
    valid: ["Can I see the 3-bed on Garnet Row next Tuesday afternoon?", "Line one\nLine two"],
    invalid: [{ value: "" }, { value: "x".repeat(601) }, { value: "null\u0000byte" }],
  },
  ChatRequest: {
    valid: [
      {
        kind: "message",
        conversationId: id(10),
        text: "Hi",
        turnstileToken: "XXXX.DUMMY.TOKEN.XXXX",
      },
      { kind: "approval", conversationId: id(10), approvalId: "aprv_7f3k2m9q", approved: true },
      { kind: "replay", conversationId: id(10), scenarioId: "book-happy-weekday" },
    ],
    invalid: [
      { value: { kind: "message", conversationId: id(10), text: "Hi" }, path: ["turnstileToken"] },
      { value: { kind: "approval", conversationId: id(10), approvalId: "a b", approved: true } },
      { value: { kind: "history", conversationId: id(10) } },
    ],
  },
  ReplayRecording: {
    valid: [
      {
        scenarioId: "book-happy-weekday",
        gitSha: "9313470",
        provider: "google",
        model: "gemini-3.5-flash-lite",
        recordedAt: T0,
      },
    ],
    invalid: [{ value: { scenarioId: "x", gitSha: "nope" } }],
  },
  ChatMessageMetadata: {
    valid: [
      {
        mode: "live",
        conversationId: id(10),
        turn: 1,
        turnsLeft: 11,
        provider: "google",
        model: "gemini-3.5-flash-lite",
      },
      {
        mode: "replay",
        conversationId: id(10),
        turn: 2,
        turnsLeft: 10,
        reason: "budget",
        recording: {
          scenarioId: "book-happy-weekday",
          gitSha: "9313470",
          provider: "groq",
          model: "openai/gpt-oss-120b",
          recordedAt: T0,
        },
      },
    ],
    invalid: [
      {
        value: { mode: "replay", conversationId: id(10), turn: 1, turnsLeft: 11, reason: "budget" },
      },
    ],
  },
  CitationTarget: {
    valid: [citation().target, { kind: "catalogItem", catalogItemId: id(4), title: "Townhouse" }],
    invalid: [{ value: { kind: "url", href: "https://example.com" } }],
  },
  Citation: {
    valid: [citation()],
    invalid: [{ value: { ...citation(), handle: "c:abc" }, path: ["handle"] }],
  },
  CitationsPart: {
    valid: [{ items: [citation()] }, { items: [] }],
    invalid: [{ value: { items: [{}] } }],
  },
  NoticePart: {
    valid: [
      { level: "warning", code: "RATE_LIMITED", message: "Slow down a little.", retryAfterSec: 20 },
      {
        level: "info",
        code: "REPLAY_ACTIVE",
        message: "Showing a recorded conversation.",
        retryAfterSec: null,
      },
    ],
    invalid: [
      { value: { level: "info", code: "OOPS", message: "x", retryAfterSec: null }, path: ["code"] },
    ],
  },
  TranscriptMessage: {
    valid: [
      {
        id: id(11),
        role: "assistant",
        text: "Garnet Row has a south-facing garden [[c3]].",
        citations: [citation()],
        toolCalls: [{ name: "search_catalog", outcome: "completed" }],
        createdAt: T0,
      },
    ],
    invalid: [
      {
        value: {
          id: id(11),
          role: "system",
          text: "",
          citations: [],
          toolCalls: [],
          createdAt: T0,
        },
      },
    ],
  },
  Transcript: {
    valid: [{ id: id(10), mode: "live", leadId: id(3), turnCount: 2, messages: [], createdAt: T0 }],
    invalid: [
      {
        value: {
          id: id(10),
          mode: "live",
          leadId: null,
          turnCount: 13,
          messages: [],
          createdAt: T0,
        },
      },
    ],
  },

  // ── leads ──
  LeadCard: {
    valid: [
      leadCard(),
      { ...leadCard(), name: null, email: null, phone: null, nextBooking: null, score: null },
    ],
    invalid: [{ value: { ...leadCard(), stage: "viewing" }, path: ["stage"] }],
  },
  LeadDetail: {
    valid: [
      {
        ...leadFields(),
        qualification: {
          bedroomsMin: 3,
          propertyTypes: ["townhouse"],
          financing: null,
          moveBy: "2026-06-01",
        },
        conversationId: id(10),
        bookings: [booking()],
      },
    ],
    invalid: [
      {
        value: {
          ...leadFields(),
          qualification: { "bad key": 1 },
          conversationId: null,
          bookings: [],
        },
      },
    ],
  },
  LeadListQuery: {
    valid: [
      {},
      { stage: "new", q: "Lee", cursor: "abc" },
      { urgency: "high", source: "agent", sort: "next_showing" },
      { stage: "won", sort: "score" },
    ],
    invalid: [
      { value: { limit: "10" } },
      { value: { urgency: "urgent" }, path: ["urgency"] },
      { value: { source: "email" }, path: ["source"] },
      { value: { sort: "oldest" }, path: ["sort"] },
    ],
  },
  LeadListResponse: {
    valid: [{ items: [leadCard()], nextCursor: "next" }],
    invalid: [{ value: { items: [] } }],
  },
  LeadPatchRequest: { valid: [{ stage: "won" }], invalid: [{ value: { stage: "closed" } }] },
  LeadExtractionBase: {
    valid: [
      {
        name: "Jordan Lee",
        email: "jordan.lee@example.com",
        phone: null,
        intent: "Buy a three-bed home",
        urgency: "med",
        budgetMinWholeUnits: 1_500_000,
        budgetMaxWholeUnits: null,
        budgetInterval: "one_time",
      },
      {
        name: null,
        email: null,
        phone: null,
        intent: "Rent a two-bedroom apartment",
        urgency: "high",
        budgetMinWholeUnits: null,
        budgetMaxWholeUnits: 2800,
        budgetInterval: "month",
      },
    ],
    invalid: [{ value: { name: null }, path: ["email"] }],
  },

  // ── knowledge ──
  DocumentContent: {
    valid: ["# Buyer FAQ\n\nBring a photo ID.", "é".repeat(10_240)],
    invalid: [{ value: "é".repeat(10_241) }, { value: "" }],
  },
  DocumentSummary: {
    valid: [documentSummary()],
    invalid: [{ value: { ...documentSummary(), status: "done" } }],
  },
  ChunkPreview: { valid: [chunk()], invalid: [{ value: { ...chunk(), ordinal: -1 } }] },
  DocumentDetail: {
    valid: [
      { ...documentSummary(), content: "Bring a photo ID to every showing.", chunks: [chunk()] },
    ],
    invalid: [{ value: documentSummary() }],
  },
  DocumentListQuery: { valid: [{}, { cursor: "abc" }], invalid: [{ value: { page: "2" } }] },
  DocumentListResponse: {
    valid: [{ items: [documentSummary()], nextCursor: null }],
    invalid: [{ value: {} }],
  },
  DocumentCreateRequest: {
    valid: [{ title: "Parking rules", content: "Visitors park on the street." }],
    invalid: [{ value: { title: "Big", content: "x".repeat(20_481) }, path: ["content"] }],
  },
  DocumentPatchRequest: { valid: [{ title: "Renamed" }], invalid: [{ value: {} }] },

  // ── calendar ──
  Resource: {
    valid: [
      { ...resource(), origin: "inherited", services: ["in-person-showing"], weeklyHours: hours() },
    ],
    invalid: [
      {
        value: { ...resource(), origin: "own", services: [], weeklyHours: hours() },
        path: ["services"],
      },
    ],
  },
  AvailabilityException: {
    valid: [exception()],
    invalid: [{ value: { ...exception(), end: T0 }, path: ["end"] }],
  },
  CalendarQuery: {
    valid: [
      { from: "2026-03-09", to: "2026-03-15" },
      { from: "2026-03-09", to: "2026-04-20", resourceKey: "maya-chen" },
    ],
    invalid: [{ value: { from: "2026-03-09", to: "2026-04-21" }, path: ["to"] }],
  },
  CalendarResponse: {
    valid: [
      {
        timeZone: "America/New_York",
        resources: [
          { ...resource(), origin: "own", services: ["in-person-showing"], weeklyHours: hours() },
        ],
        bookings: [booking()],
        exceptions: [exception()],
        holidays: [{ date: "2026-12-25", name: "Christmas Day" }],
      },
    ],
    invalid: [
      { value: { timeZone: "UTC", resources: [], bookings: [] } },
      {
        value: { timeZone: "UTC", resources: [], bookings: [], exceptions: [] },
        path: ["holidays"],
      },
    ],
  },
  CalendarHoliday: {
    valid: [{ date: "2027-01-01", name: "New Year's Day" }],
    invalid: [
      { value: { date: "01-01", name: "New Year's Day" }, path: ["date"] },
      { value: { date: "2027-01-01", name: "New\u0000Year" }, path: ["name"] },
    ],
  },
  ResourceHoursRequest: {
    valid: [{ weeklyHours: hours() }],
    invalid: [{ value: { weeklyHours: {} } }],
  },
  AvailabilityExceptionCreateRequest: {
    valid: [{ resourceId: id(1), kind: "extra", start: T0, end: T1, note: null }],
    invalid: [{ value: { resourceId: id(1), kind: "holiday", start: T0, end: T1, note: null } }],
  },

  // ── insights ──
  InsightsQuery: { valid: [{ window: "7d" }], invalid: [{ value: { window: "1y" } }] },
  InsightsSummary: {
    valid: [
      {
        window: "7d",
        scope: "demo",
        timeZone: "America/New_York",
        from: "2026-03-04",
        to: "2026-03-10",
        generatedAt: T0,
        countingSince: "2026-03-09",
        lastConversationOn: "2026-03-10",
        current: insightsPeriod(),
        previous: null,
        days: [
          insightsDay({ day: "2026-03-08", conversations: null, bookings: null, replies: 0 }),
          insightsDay({ day: "2026-03-09", conversations: 0, bookings: 0, replies: 0 }),
          insightsDay({ replyMs: { p50: 1800, p95: null } }),
        ],
        models: [{ provider: "google", model: "gemini-3.5-flash-lite", replies: 30 }],
        actions: [{ tool: "check_availability", worked: 29, failed: 1, declined: 0 }],
      },
      // Nobody has talked to the assistant yet.
      {
        window: "30d",
        scope: "business",
        timeZone: "UTC",
        from: "2026-02-09",
        to: "2026-03-10",
        generatedAt: T0,
        countingSince: null,
        lastConversationOn: null,
        current: insightsPeriod({ conversations: 0 }),
        previous: null,
        days: [insightsDay({ conversations: null, bookings: null, replies: 0 })],
        models: [],
        actions: [],
      },
    ],
    invalid: [{ value: { window: "24h" }, path: ["window"] }],
  },
  EvalRunSummary: {
    valid: [evalRun()],
    invalid: [
      { value: { ...evalRun(), passedFirst: -1 }, path: ["passedFirst"] },
      { value: { ...evalRun(), cases: 0 }, path: ["cases"] },
    ],
  },
  InsightsPeriod: {
    valid: [insightsPeriod()],
    invalid: [{ value: { ...insightsPeriod(), conversations: 1.5 }, path: ["conversations"] }],
  },
  InsightsDay: {
    valid: [insightsDay()],
    // A clock time would say when somebody was there: days only (ADR-0022).
    invalid: [{ value: insightsDay({ day: T0 }), path: ["day"] }],
  },
  EvalRunsResponse: {
    valid: [
      { timeZone: "America/New_York", live: [], replay: [evalRun()] },
      { timeZone: "UTC", live: [{ ...evalRun(), mode: "live" }], replay: [] },
    ],
    invalid: [
      { value: { timeZone: "UTC", live: [{}], replay: [] } },
      { value: { runs: [evalRun()] } },
    ],
  },

  // ── system and realtime ──
  HealthResponse: { valid: [{ ok: true }], invalid: [{ value: { ok: "yes" } }] },
  MeResponse: {
    valid: [
      { session: null },
      {
        session: {
          user: { id: "Xh3kL9mQ2pR7tV1wY5zA8bC4dE6fG0hJ", isAnonymous: true, name: null },
          role: "guest",
          tenant: {
            id: id(12),
            verticalKey: "real-estate",
            displayName: "Cairnfield Realty",
            isSandbox: true,
            expiresAt: T1,
          },
        },
      },
    ],
    invalid: [{ value: {} }],
  },
  RealtimeEvent: {
    valid: [{ type: "lead.upserted", id: id(3) }],
    invalid: [
      { value: { type: "lead.deleted", id: id(3) } },
      { value: { type: "lead.upserted", id: id(3), name: "x" } },
    ],
  },

  // ── tools ──
  SearchKnowledgeBaseInput: {
    valid: [{ query: "parking at showings" }],
    invalid: [{ value: { query: "" } }],
  },
  SearchKnowledgeBaseOutput: {
    valid: [
      {
        results: [
          {
            handle: "c4",
            chunkId: id(5),
            documentId: id(6),
            title: "Buyer FAQ",
            headingPath: [],
            content: "Street parking.",
          },
        ],
      },
    ],
    invalid: [{ value: { results: Array(5).fill({}) } }],
  },
  SearchKnowledgeBaseModelOutput: {
    valid: [
      {
        results: [
          {
            handle: "c4",
            title: "Buyer FAQ",
            section: "Showings › Parking",
            content: "Street parking.",
          },
        ],
      },
    ],
    invalid: [{ value: { results: [{ handle: "c4", chunkId: id(5) }] } }],
  },
  SearchCatalogOutput: {
    valid: [{ total: 12, items: [{ handle: "c7", card: catalogCard() }] }],
    invalid: [
      { value: { total: 12, items: Array(6).fill({ handle: "c7", card: catalogCard() }) } },
    ],
  },
  SearchCatalogModelOutput: {
    valid: [
      {
        total: 12,
        items: [
          {
            handle: "c7",
            title: "Three-bed brick townhouse with garden",
            category: "townhouse",
            price: "$1,895,000",
            location: "Park Slope, Brooklyn, NY",
            facts: "3 bd · 2.5 ba · 1,850 sq ft",
            highlights: ["Private garden"],
            summary: "A sunlit townhouse with a garden.",
          },
        ],
      },
    ],
    invalid: [{ value: { total: 1, items: [{ handle: "c7", card: catalogCard() }] } }],
  },
  CheckAvailabilityInput: {
    valid: [
      {
        serviceKey: "in-person-showing",
        when: "next Tuesday afternoon",
        fromDate: null,
        toDate: null,
        resourceKey: null,
      },
      {
        serviceKey: "virtual-showing",
        when: "March 10",
        fromDate: "2026-03-10",
        toDate: "2026-03-10",
        resourceKey: "maya-chen",
      },
    ],
    invalid: [
      {
        value: {
          serviceKey: "x",
          when: "soonest",
          fromDate: "2026-03-12",
          toDate: "2026-03-10",
          resourceKey: null,
        },
        path: ["toDate"],
      },
      { value: { serviceKey: "x", when: "soonest" }, path: ["fromDate"] },
    ],
  },
  CheckAvailabilityOutput: {
    valid: [
      {
        status: "ok",
        timeZone: "America/New_York",
        from: "2026-03-10",
        to: "2026-03-16",
        slots: [slot()],
      },
      {
        status: "needs_clarification",
        question: "Which Tuesday do you mean?",
        options: ["Mar 10", "Mar 17"],
      },
      { status: "rejected", code: "UNKNOWN_SERVICE", message: "There is no such service." },
    ],
    invalid: [
      {
        value: {
          status: "ok",
          timeZone: "America/New_York",
          from: "2026-03-10",
          to: "2026-03-16",
          slots: Array(7).fill(slot()),
        },
      },
    ],
  },
  CheckAvailabilityModelOutput: {
    valid: [{ status: "ok", range: "Tue, Mar 10 – Mon, Mar 16", slots: [modelSlot()] }],
    invalid: [{ value: { status: "ok", range: "x", slots: [slot()] } }],
  },
  BookAppointmentInput: {
    valid: [
      {
        slotToken: TOKEN,
        name: "Jordan Lee",
        email: "jordan.lee@example.com",
        phone: null,
        itemRef: "c7",
      },
    ],
    invalid: [
      {
        value: {
          slotToken: TOKEN,
          name: "Jordan Lee",
          email: "jordan.lee@example.com",
          phone: null,
          itemRef: null,
          tenantId: id(1),
        },
      },
    ],
  },
  BookAppointmentOutput: {
    valid: [
      { status: "confirmed", booking: booking() },
      { status: "slot_taken", alternatives: [slot()] },
      {
        status: "rejected",
        code: "SLOT_TOKEN_EXPIRED",
        message: "That offer expired; check availability again.",
      },
    ],
    invalid: [{ value: { status: "slot_taken", alternatives: Array(4).fill(slot()) } }],
  },
  BookAppointmentModelOutput: {
    valid: [
      { status: "confirmed", booking: modelBooking() },
      { status: "slot_taken", alternatives: [modelSlot()] },
    ],
    invalid: [{ value: { status: "confirmed", booking: booking() } }],
  },
  RescheduleBookingInput: {
    valid: [{ refCode: "CF-7K3M9Q", email: "jordan.lee@example.com", slotToken: TOKEN }],
    invalid: [
      {
        value: {
          refCode: "CF-7K3M9Q",
          email: "jordan.lee@example.com",
          slotToken: TOKEN,
          version: 2,
        },
      },
    ],
  },
  RescheduleBookingOutput: {
    valid: [
      { status: "rescheduled", booking: booking() },
      { status: "not_found" },
      { status: "already_cancelled" },
    ],
    invalid: [{ value: { status: "not_found", hint: "wrong email" } }],
  },
  RescheduleBookingModelOutput: {
    valid: [
      { status: "rescheduled", booking: modelBooking() },
      { status: "slot_taken", alternatives: [] },
    ],
    invalid: [{ value: { status: "rescheduled", booking: booking() } }],
  },
  CancelBookingInput: {
    valid: [{ refCode: "CF-7K3M9Q", email: "jordan.lee@example.com" }],
    invalid: [{ value: { refCode: "CF-7K3M9Q" }, path: ["email"] }],
  },
  CancelBookingOutput: {
    valid: [
      { status: "cancelled", booking: { ...booking(), status: "cancelled" } },
      { status: "not_found" },
    ],
    invalid: [{ value: { status: "slot_taken", alternatives: [] } }],
  },
  CancelBookingModelOutput: {
    valid: [{ status: "cancelled", booking: modelBooking() }, { status: "already_cancelled" }],
    invalid: [{ value: { status: "cancelled" } }],
  },
};
