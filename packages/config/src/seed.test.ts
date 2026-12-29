import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { validSeedSource } from "./__fixtures__/seed";
import { validVertical } from "./__fixtures__/vertical";
import { fairHousingProblems } from "./fair-housing";
import { FIXTURE_ANCHORS } from "./load";
import { VerticalConfigSchema } from "./schema";
import { fixtureId, type MaterializedSeed, materializeSeed, seedContractProblems } from "./seed";
import { headingSlug, parseSeedDoc } from "./seed-files";

const config = VerticalConfigSchema.parse(validVertical());
const NOW = Date.parse("2026-12-08T15:00:00Z"); // a Tuesday, 09:00 in Chicago

function seedAt(now: number, source = validSeedSource()): MaterializedSeed {
  const result = materializeSeed(config, source, now);
  if (!result.ok) throw new Error(result.errors.join("\n"));
  return result.seed;
}

function errorsAt(now: number, source: ReturnType<typeof validSeedSource>): string[] {
  const result = materializeSeed(config, source, now);
  return result.ok ? [] : result.errors;
}

describe("materializeSeed", () => {
  it("builds rows that pass their contract schemas at every anchor", () => {
    for (const anchor of [{ label: "now", ms: NOW }, ...FIXTURE_ANCHORS]) {
      const seed = seedAt(anchor.ms);
      expect(seedContractProblems(seed)).toEqual([]);
      expect(seed.catalog).toHaveLength(2);
      expect(seed.leads).toHaveLength(2);
    }
  });

  it("derives stable UUIDv5 IDs from vertical, kind and key", () => {
    const seed = seedAt(NOW);
    expect(seed.ids["catalog:navy-wool-suit"]).toBe(
      fixtureId("demo-shop", "catalog", "navy-wool-suit"),
    );
    expect(seedAt(NOW + 86_400_000).ids).toEqual(seed.ids);
    // Another vertical with the same fixture keys gets different IDs (copied verticals never collide).
    expect(fixtureId("other-shop", "catalog", "navy-wool-suit")).not.toBe(
      seed.ids["catalog:navy-wool-suit"],
    );
    expect(seed.ids["chunk:faq#alterations"]).toBeDefined();
  });

  // ~1.2 s alone; past Vitest's 5 s default under parallel `turbo run test` on 4 cores (1.2 gotcha).
  it("keeps upcoming bookings in the future and past ones in the past, for any now", {
    timeout: 30_000,
  }, () => {
    const nows = fc.integer({ min: Date.parse("2026-01-01"), max: Date.parse("2028-12-31") });
    fc.assert(
      fc.property(nows, (now) => {
        const seed = seedAt(now);
        const upcoming = seed.bookings.find((b) => b.refCode && b.status === "confirmed");
        const past = seed.bookings.find((b) => b.status === "cancelled");
        expect(Date.parse(upcoming?.start ?? "")).toBeGreaterThan(now);
        expect(Date.parse(past?.end ?? "")).toBeLessThan(now);
        for (const booking of seed.bookings) {
          expect(booking.createdAt < booking.start).toBe(true);
          // Weekdays only for Sam, never Christmas.
          const local = new Date(Date.parse(booking.start) - 6 * 3_600_000);
          expect([0, 6]).not.toContain(local.getUTCDay());
          expect(booking.start.slice(5, 10)).not.toBe("12-25");
        }
      }),
      { numRuns: 300 },
    );
  });

  it("rolls a Friday-relative booking over the weekend", () => {
    // Friday 2026-12-11 09:00 CST + 2 days = Sunday → Monday 2026-12-14 10:00 CST.
    const seed = seedAt(Date.parse("2026-12-11T15:00:00Z"));
    const booking = seed.bookings.find((b) => b.status === "confirmed");
    expect(booking?.start).toBe("2026-12-14T16:00:00.000Z");
    expect(booking?.label.replace(/\s/g, " ")).toBe("Mon, Dec 14 · 10:00 – 10:30 AM CST");
  });

  it("puts an extra opening on a closed day and a blackout inside open hours", () => {
    const seed = seedAt(NOW);
    const extra = seed.exceptions.find((e) => e.kind === "extra");
    const blackout = seed.exceptions.find((e) => e.kind === "blackout");
    expect(new Date(extra?.start ?? "").getUTCDay()).toBe(6); // Saturday 2026-12-12
    expect(blackout?.start).toBe("2026-12-09T20:00:00.000Z"); // Wed 14:00 CST
  });

  it("labels transcripts as Replay and seed leads as seed (U7)", () => {
    const seed = seedAt(NOW);
    expect(seed.conversations.map((c) => c.mode)).toEqual(["replay"]);
    expect(new Set(seed.leads.map((l) => l.source))).toEqual(new Set(["seed"]));
    const ada = seed.leads.find((l) => l.name === "Ada Moss");
    expect(ada?.qualification).toEqual({ occasion: "Wedding", eventDate: "2027-01-07" });
    expect(ada?.budgetMaxCents).toBe(100_000);
    expect(ada?.budgetInterval).toBe("one_time");
  });

  it("resolves citation handles to listings and document sections", () => {
    const [transcript] = seedAt(NOW).conversations;
    const citations = transcript?.messages[1]?.citations ?? [];
    expect(citations.map((c) => c.target.kind)).toEqual(["catalogItem", "chunk"]);
    expect(citations[1]?.target).toMatchObject({ headingPath: ["Studio FAQ", "Alterations"] });
  });

  describe("reports broken fixtures", () => {
    const cases: [string, (s: ReturnType<typeof validSeedSource>) => void, RegExp][] = [
      [
        "overlapping bookings",
        (s) => {
          const copy = { ...s.bookings.bookings[0], key: "ada-second", time: "10:30" };
          s.bookings.bookings.push(copy);
        },
        /overlap for sam/,
      ],
      [
        "a real-looking email",
        (s) => {
          s.leads.leads[0] = { ...s.leads.leads[0], email: "ada@gmail.com" };
        },
        /example\.com/,
      ],
      [
        "a phone outside 555-0100–0199",
        (s) => {
          s.leads.leads[0] = { ...s.leads.leads[0], phone: "+1 (312) 555-0200" };
        },
        /555-0100 to 555-0199/,
      ],
      [
        "a seed client with the sample visitor's address",
        (s) => {
          s.leads.leads[0] = { ...s.leads.leads[0], email: "Visitor@example.com" };
        },
        /sampleContact\.email: the seed client "ada-moss" has this address/,
      ],
      [
        "steering copy",
        (s) => {
          s.catalog.items[0] = { ...s.catalog.items[0], summary: "Perfect for families." };
        },
        /familial status/,
      ],
      [
        "an unknown attribute value",
        (s) => {
          s.catalog.items[0] = { ...s.catalog.items[0], attributes: { size: 40, fabric: "silk" } };
        },
        /attributes\.fabric/,
      ],
      [
        "an unknown qualification key",
        (s) => {
          s.leads.leads[1] = { ...s.leads.leads[1], qualification: { colour: "red" } };
        },
        /not a qualification field/,
      ],
      [
        "a booked lead without an upcoming booking",
        (s) => {
          s.bookings.bookings = s.bookings.bookings.filter((b) => b.key !== "ada-fitting");
        },
        /"booked" leads need an upcoming confirmed booking/,
      ],
      [
        "a citation marker without a citation",
        (s) => {
          const lead = s.leads.leads[0] as { conversation: { messages: { text: string }[] } };
          const message = lead.conversation.messages[1];
          if (message) message.text += " See [[c9]].";
        },
        /markers in the text must match/,
      ],
      [
        "a citation of a missing section",
        (s) => {
          const lead = s.leads.leads[0] as {
            conversation: { messages: { citations: { target: { heading?: string } }[] }[] };
          };
          const target = lead.conversation.messages[1]?.citations[1]?.target;
          if (target) target.heading = "Refunds";
        },
        /no section "## Refunds"/,
      ],
      [
        "a duplicated key",
        (s) => {
          s.catalog.items.push({ ...s.catalog.items[0] });
        },
        /"navy-wool-suit" is used twice/,
      ],
      [
        "a service the resource doesn't take",
        (s) => {
          s.bookings.bookings[0] = { ...s.bookings.bookings[0], service: "hemming" };
        },
        /no service "hemming"/,
      ],
      [
        "a blackout over a booking",
        (s) => {
          s.bookings.exceptions[0] = {
            ...s.bookings.exceptions[0],
            dayOffset: 2,
            from: "09:00",
            to: "12:00",
          };
        },
        /blocks booking "ada-fitting"/,
      ],
      [
        "a document without a title",
        (s) => {
          s.docs[0] = { file: "faq.md", content: "No title here." };
        },
        /must start with a `# Title` line/,
      ],
    ];
    it.each(cases)("%s", (_name, mutate, expected) => {
      const source = validSeedSource();
      mutate(source);
      const errors = errorsAt(NOW, source);
      expect(errors.join("\n")).toMatch(expected);
    });
  });
});

describe("parseSeedDoc", () => {
  it("splits the intro and ## sections with heading paths", () => {
    const parsed = parseSeedDoc(
      "# Guide\n\nIntro.\n\n## Step one\n\nDo this.\n\n## Step two\n\nThen that.",
    );
    expect(parsed).toEqual({
      title: "Guide",
      sections: [
        { headingPath: ["Guide"], content: "Intro." },
        { headingPath: ["Guide", "Step one"], content: "## Step one\n\nDo this." },
        { headingPath: ["Guide", "Step two"], content: "## Step two\n\nThen that." },
      ],
    });
    expect(headingSlug("Rescheduling & cancellation")).toBe("rescheduling-cancellation");
  });
});

describe("the sample details a demo's booking form opens with (1.13)", () => {
  const errorsOf = (contact: { email?: string; phone?: string }) => {
    const base = validVertical();
    const sampleContact = { ...base.sampleContact, ...contact } as typeof base.sampleContact;
    const result = materializeSeed({ ...base, sampleContact }, validSeedSource(), NOW);
    return result.ok ? [] : result.errors;
  };

  it("must reach nobody, by the rules for seed clients", () => {
    expect(errorsOf({})).toEqual([]);
    expect(errorsOf({ email: "visitor@gmail.com" })).toEqual([
      expect.stringMatching(/^sampleContact\.email: demo emails must use example\.com/),
    ]);
    expect(errorsOf({ phone: "+1 (312) 867-5309" })).toEqual([
      expect.stringMatching(/^sampleContact\.phone: demo phones must use a 555-0100/),
    ]);
  });

  it("aren't asked for on a business site", () => {
    const { sampleContact: _sample, ...base } = validVertical();
    const business = VerticalConfigSchema.parse({ ...base, site: "business" });
    expect(materializeSeed(business, validSeedSource(), NOW).ok).toBe(true);
  });
});

describe("fairHousingProblems", () => {
  it.each([
    "A family-friendly street.",
    "Perfect for couples.",
    "A safe neighborhood.",
    "Walking distance to a church.",
    "No Section 8.",
    "Large master bedroom.",
    "Adults only building.",
  ])("flags %j", (text) => {
    expect(fairHousingProblems(text)).not.toEqual([]);
  });

  it.each([
    "Three bedrooms and a fenced yard.",
    "Primary suite with a walk-in closet.",
    "Two blocks from the BeltLine Eastside Trail.",
    "Private patio and secured entry.",
    "We follow the Fair Housing Act, which protects familial status and religion.",
  ])("accepts %j", (text) => {
    expect(fairHousingProblems(text)).toEqual([]);
  });
});
