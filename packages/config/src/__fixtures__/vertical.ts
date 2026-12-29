import type { VerticalConfig } from "../schema";

/** A small valid vertical for tests. Returns a fresh object, so each test can mutate its copy. */
export function validVertical(): VerticalConfig {
  const hours = (): VerticalConfig["booking"]["weeklyHours"] => ({
    mon: [["09:00", "17:00"]],
    tue: [["09:00", "17:00"]],
    wed: [["09:00", "17:00"]],
    thu: [["09:00", "17:00"]],
    fri: [["09:00", "17:00"]],
    sat: [],
    sun: [],
  });
  return {
    key: "demo-shop",
    site: "demo",
    sampleContact: {
      name: "Demo Visitor",
      email: "visitor@example.com",
      phone: "+1 (312) 555-0199",
    },
    locale: "en-US",
    currency: "USD",
    brand: {
      name: "Test Studio",
      logo: { mark: "assets/mark.svg", wordmark: { lead: "Test", trail: "Studio" } },
      tokens: {
        primary: "#1C3A66",
        secondary: "#0D2140",
        tint: "#E8EDF4",
        roundness: 0.5,
        heading: "sans",
      },
    },
    copy: {
      hero: {
        headline: "Book a fitting in one minute.",
        subhead: "Ask a question, pick a time and confirm.",
        primaryAction: "Book a fitting",
      },
      valueProps: [
        { title: "Clear answers", body: "Every answer cites its source." },
        { title: "No double bookings", body: "Times are checked before anything is booked." },
        { title: "You stay in control", body: "Nothing is booked until you confirm." },
      ],
      faq: [
        { question: "Is this a person?", answer: "No, it is an AI assistant." },
        { question: "Can I cancel?", answer: "Yes, at any time before your visit." },
        { question: "Is it free?", answer: "Yes, fittings are free." },
      ],
      cta: { headline: "Ready when you are.", action: "Book now" },
    },
    terminology: {
      lead: { one: "Client", other: "Clients" },
      booking: { one: "Fitting", other: "Fittings" },
      resource: { one: "Tailor", other: "Tailors" },
      catalogItem: { one: "Suit", other: "Suits" },
    },
    pipeline: {
      stages: {
        new: "New",
        qualified: "Qualified",
        booked: "Booked",
        won: "Won",
        lost: "Lost",
      },
    },
    services: [
      {
        key: "fitting",
        name: "Fitting",
        description: "A first fitting.",
        durationMin: 30,
        bufferMin: 10,
      },
    ],
    booking: {
      timezone: "America/Chicago",
      slotStepMin: 15,
      leadTimeHours: 2,
      horizonDays: 14,
      weeklyHours: hours(),
      resources: [{ key: "sam", name: "Sam", kind: "staff", services: ["fitting"] }],
      holidays: [{ date: "12-25", name: "Christmas Day" }],
    },
    catalog: {
      categories: [{ key: "suits", label: "Suits" }],
      attributes: [
        {
          key: "size",
          type: "integer",
          label: "Size",
          description: "Jacket size.",
          min: 34,
          max: 56,
        },
        {
          key: "fabric",
          type: "enum",
          label: "Fabric",
          description: "Main fabric.",
          options: [
            { value: "wool", label: "Wool" },
            { value: "linen", label: "Linen" },
          ],
        },
        {
          key: "notes",
          type: "text",
          label: "Notes",
          description: "Tailor notes.",
          maxLength: 120,
          optional: true,
        },
      ],
      cardFields: ["size", "fabric"],
      filterFields: ["price", "size"],
      priceIntervals: { one_time: "Made to order", month: "Monthly rental" },
    },
    qualification: {
      fields: [
        {
          key: "occasion",
          type: "text",
          label: "Occasion",
          description: "What the suit is for.",
          maxLength: 80,
        },
        {
          key: "eventDate",
          type: "date",
          label: "Event date",
          description: "When the client needs the suit.",
        },
      ],
    },
    agent: {
      persona: "the Test Studio assistant",
      disclosure: "AI assistant.",
      escalationMessage: "Would you like to book a call with a tailor?",
      outOfScopeTopics: ["Medical questions"],
      systemPromptPath: "prompts/system.md",
    },
    seed: {
      docsDir: "seed/docs",
      catalogFile: "seed/catalog.json",
      leadsFile: "seed/leads.json",
      bookingsFile: "seed/bookings.json",
    },
    evals: { casesFile: "evals/cases.yaml" },
    showcase: {
      scenarios: [{ label: "Ask about suits", lead: "ada-moss", messages: 2 }],
      listings: [],
    },
  };
}
