import { describe, expect, it } from "vitest";
import { validSeedSource } from "./__fixtures__/seed";
import { validVertical } from "./__fixtures__/vertical";
import type { VerticalConfig } from "./schema";
import { buildShowcase, showcaseProblems } from "./showcase";

/** The fixture seed with a self-hosted clip on the featured suit (as `pnpm media:build` writes). */
function seedWithClip() {
  const seed = validSeedSource();
  const items = seed.catalog.items as Record<string, unknown>[];
  (items[0] as { media: unknown }).media = {
    images: [],
    video: {
      url: "/media/demo-shop/navy-wool-suit-0123456789.mp4",
      posterUrl: "/media/demo-shop/navy-wool-suit-poster-0123456789.webp",
      alt: "A tailor pins the hem of a navy jacket",
      durationSec: 10,
      credit: {
        authorName: null,
        authorUrl: null,
        sourceName: "Coverr",
        sourceUrl: "https://coverr.co/videos/x",
      },
    },
  };
  return seed;
}

function config(mutate?: (c: VerticalConfig) => void): VerticalConfig {
  const c = validVertical();
  c.showcase = {
    scenarios: [{ label: "Ask about suits", lead: "ada-moss", messages: 2 }],
    listings: ["navy-wool-suit"],
  };
  mutate?.(c);
  return c;
}

describe("buildShowcase", () => {
  it("projects scenarios with renumbered citations and the cited showcase listing", () => {
    const result = buildShowcase(config(), seedWithClip());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const [scenario] = result.view.scenarios;
    expect(scenario?.label).toBe("Ask about suits");
    expect(scenario?.citations).toEqual(["Suit details", "Alterations"]);
    expect(scenario?.messages).toEqual([
      { role: "user", parts: [{ text: "Do you have a navy suit under $1,000?" }] },
      {
        role: "assistant",
        listing: "navy-wool-suit",
        parts: [
          { text: "Yes: the navy wool suit is $890 " },
          { cite: 1 },
          { text: ", and the first alteration is free " },
          { cite: 2 },
          { text: "." },
        ],
      },
    ]);
  });

  it("projects listings with the self-hosted still, card facts and credit", () => {
    const result = buildShowcase(config(), seedWithClip());
    expect(result.ok && result.view.listings).toEqual([
      {
        key: "navy-wool-suit",
        title: "Navy wool suit",
        price: 890,
        priceInterval: "one_time",
        place: "",
        facts: [
          { label: "Size", value: 40 },
          { label: "Fabric", value: "Wool" },
        ],
        still: {
          webp: "/media/demo-shop/navy-wool-suit-poster-0123456789.webp",
          avif: "/media/demo-shop/navy-wool-suit-poster-0123456789.avif",
          alt: "A tailor pins the hem of a navy jacket",
        },
        credit: { sourceName: "Coverr", sourceUrl: "https://coverr.co/videos/x", authorName: null },
      },
    ]);
  });

  it("never carries a lead's name, email or phone number", () => {
    const result = buildShowcase(config(), seedWithClip());
    const json = JSON.stringify(result);
    for (const secret of ["Ada Moss", "ada.moss@example.com", "555-0142", "ada-moss"]) {
      expect(json).not.toContain(secret);
    }
  });

  it("adds the confirmation card when a shown message completed a booking", () => {
    const seed = seedWithClip();
    const lead = (
      seed.leads.leads as { conversation: { messages: Record<string, unknown>[] } }[]
    )[0];
    const reply = lead?.conversation.messages[1] as { toolCalls: unknown[] };
    reply.toolCalls = [{ name: "book_appointment", outcome: "completed" }];
    const result = buildShowcase(config(), seed);
    expect(result.ok && result.view.scenarios[0]?.messages[1]?.booking).toEqual({
      service: expect.any(String),
      resource: "Sam",
      time: "10:00",
      reference: expect.stringMatching(/^[A-Z]{2,3}-[0-9A-Z]{6}$/),
    });
  });

  it.each([
    [
      "an unknown lead",
      (c: VerticalConfig) => {
        c.showcase.scenarios = [{ label: "Chip", lead: "nobody", messages: 2 }];
      },
      'showcase.scenarios[0].lead: no seed lead "nobody"',
    ],
    [
      "a lead without a conversation",
      (c: VerticalConfig) => {
        c.showcase.scenarios = [{ label: "Chip", lead: "ben-ito", messages: 2 }];
      },
      'showcase.scenarios[0].messages: "ben-ito" has 0 message(s), fewer than 2',
    ],
    [
      "more messages than the conversation has",
      (c: VerticalConfig) => {
        c.showcase.scenarios = [{ label: "Chip", lead: "ada-moss", messages: 3 }];
      },
      'showcase.scenarios[0].messages: "ada-moss" has 2 message(s), fewer than 3',
    ],
    [
      "an unknown listing",
      (c: VerticalConfig) => {
        c.showcase.listings = ["no-such-suit"];
      },
      'showcase.listings[0]: no seed listing "no-such-suit"',
    ],
    [
      "an inactive listing",
      (c: VerticalConfig) => {
        c.showcase.listings = ["linen-suit-hire"];
      },
      'showcase.listings[0]: "linen-suit-hire" is inactive',
    ],
  ])("reports %s", (_name, mutate, message) => {
    expect(showcaseProblems(config(mutate), seedWithClip())).toEqual([message]);
  });

  it("requires a self-hosted still for each listing", () => {
    expect(showcaseProblems(config(), validSeedSource())).toEqual([
      'showcase.listings[0]: "navy-wool-suit" needs a walkthrough clip with a self-hosted poster (/media/demo-shop/…)',
    ]);
  });

  it("requires the conversation to open with the visitor", () => {
    const seed = seedWithClip();
    const lead = (seed.leads.leads as { conversation: { messages: { role: string }[] } }[])[0];
    if (lead?.conversation.messages[0]) lead.conversation.messages[0].role = "assistant";
    expect(showcaseProblems(config(), seed)).toEqual([
      "showcase.scenarios[0]: the conversation must open with the visitor's message",
    ]);
  });
});
