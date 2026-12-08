import type { SeedSource } from "../seed-files";

/**
 * Small valid seed files for `validVertical()` (test data only). Fresh objects on every call, so
 * tests can break a copy.
 */
export function validSeedSource(): {
  catalog: { items: Record<string, unknown>[] };
  leads: { leads: Record<string, unknown>[] };
  bookings: { bookings: Record<string, unknown>[]; exceptions: Record<string, unknown>[] };
  docs: { file: string; content: string }[];
} {
  return {
    catalog: {
      items: [
        {
          key: "navy-wool-suit",
          title: "Navy wool suit",
          subtitle: null,
          category: "suits",
          priceWholeUnits: 890,
          priceInterval: "one_time",
          summary: "A two-piece navy suit in mid-weight wool.",
          description: "Half-canvas construction.\n\nFree first alteration.",
          highlights: ["Half-canvas", "Free first alteration"],
          location: null,
          media: { images: [], video: null },
          attributes: { size: 40, fabric: "wool" },
          active: true,
          featured: true,
          listedDaysAgo: 30,
          updatedDaysAgo: 3,
        },
        {
          key: "linen-suit-hire",
          title: "Linen suit hire",
          subtitle: "Monthly hire",
          category: "suits",
          priceWholeUnits: 120,
          priceInterval: "month",
          summary: "A summer linen suit, hired by the month.",
          description: "Cleaned between hires.",
          highlights: [],
          location: null,
          media: { images: [], video: null },
          attributes: { size: 42, fabric: "linen", notes: "Unlined." },
          active: false,
          featured: false,
          listedDaysAgo: 90,
          updatedDaysAgo: 10,
        },
      ],
    },
    leads: {
      leads: [
        {
          key: "ada-moss",
          name: "Ada Moss",
          email: "ada.moss@example.com",
          phone: "+1 (312) 555-0142",
          stage: "booked",
          urgency: "high",
          intent: "A wool suit for a wedding.",
          score: 80,
          budget: { minWholeUnits: null, maxWholeUnits: 1000, interval: "one_time" },
          qualification: { occasion: "Wedding", eventDate: "+30d" },
          createdHoursAgo: 48,
          updatedHoursAgo: 20,
          conversation: {
            startedHoursAgo: 48,
            messages: [
              {
                role: "user",
                text: "Do you have a navy suit under $1,000?",
                citations: [],
                toolCalls: [],
                atMinute: 0,
              },
              {
                role: "assistant",
                text: "Yes: the navy wool suit is $890 [[c1]], and the first alteration is free [[c2]].",
                citations: [
                  { handle: "c1", target: { kind: "catalogItem", item: "navy-wool-suit" } },
                  { handle: "c2", target: { kind: "chunk", doc: "faq", heading: "Alterations" } },
                ],
                toolCalls: [{ name: "search_catalog", outcome: "completed" }],
                atMinute: 1,
              },
            ],
          },
        },
        {
          key: "ben-ito",
          name: "Ben Ito",
          email: null,
          phone: null,
          stage: "new",
          urgency: null,
          intent: null,
          score: null,
          budget: null,
          qualification: {},
          createdHoursAgo: 300,
          updatedHoursAgo: 300,
          conversation: null,
        },
      ],
    },
    bookings: {
      bookings: [
        {
          key: "ada-fitting",
          lead: "ada-moss",
          resource: "sam",
          service: "fitting",
          property: "navy-wool-suit",
          dayOffset: 2,
          time: "10:00",
          status: "confirmed",
          channel: "agent",
          createdHoursAgo: 47,
        },
        {
          key: "ben-old-fitting",
          lead: "ben-ito",
          resource: "sam",
          service: "fitting",
          property: null,
          dayOffset: -3,
          time: "11:00",
          status: "cancelled",
          channel: "widget",
          createdHoursAgo: 290,
        },
      ],
      exceptions: [
        {
          key: "sam-dentist",
          resource: "sam",
          kind: "blackout",
          dayOffset: 1,
          from: "14:00",
          to: "16:00",
          note: "Out of office",
        },
        {
          key: "sam-saturday",
          resource: "sam",
          kind: "extra",
          dayOffset: 0,
          from: "10:00",
          to: "12:00",
          note: null,
        },
      ],
    },
    docs: [
      {
        file: "faq.md",
        content:
          "# Studio FAQ\n\nHow fittings work.\n\n## Alterations\n\nThe first alteration is free.\n\n## Payment\n\nCards only.\n",
      },
    ],
  };
}

/** The same seed as files inside a vertical folder (for the Node loader tests). */
export function validSeedFiles(): Record<string, string> {
  const seed = validSeedSource();
  return {
    "seed/catalog.json": JSON.stringify(seed.catalog),
    "seed/leads.json": JSON.stringify(seed.leads),
    "seed/bookings.json": JSON.stringify(seed.bookings),
    ...Object.fromEntries(seed.docs.map((doc) => [`seed/docs/${doc.file}`, doc.content])),
  };
}

export const asSource = (seed: ReturnType<typeof validSeedSource>): SeedSource => seed;
