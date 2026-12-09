import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  compileQualification,
  localeDirection,
  type MaterializedSeed,
  materializeSeed,
  PRESETS,
  qualificationJsonSchema,
} from "@orvix-ai-crm/config";
import { loadSeedSource, validateVertical } from "@orvix-ai-crm/config/node";
import { beforeAll, describe, expect, it } from "vitest";
import vertical from "./index";

const here = path.dirname(fileURLToPath(import.meta.url));

describe("@orvix-ai-crm/vertical-real-estate", () => {
  // About 1 s alone (fixtures at 7 anchors, media and the landing showcase); the explicit timeout
  // leaves room for 21 parallel turbo tasks on a small runner (the 1.5 flake pattern).
  it("validates: schema, package name, logo SVG and system prompt", {
    timeout: 30_000,
  }, async () => {
    const report = await validateVertical(here);
    expect(report.errors).toEqual([]);
    expect(report.warnings).toEqual([]);
  });

  it("uses the Brass & Pine preset seeds (design-system §5; no primaryDark, so dark reuses primary)", () => {
    const pine = PRESETS.find((p) => p.key === "pine")?.seeds;
    const { roundness: _r, heading: _h, ...tokens } = vertical.brand.tokens;
    expect({ ...tokens, primaryDark: tokens.primary }).toEqual(pine);
  });

  it("is the US-market demo, left to right", () => {
    expect(vertical.locale).toBe("en-US");
    expect(vertical.currency).toBe("USD");
    expect(vertical.booking.timezone).toBe("America/New_York");
    expect(localeDirection(vertical.locale)).toBe("ltr");
  });

  it("compiles its qualification fields to a strict, nullable JSON Schema", () => {
    const schema = qualificationJsonSchema(vertical.qualification.fields);
    expect(schema.additionalProperties).toBe(false);
    expect(schema.required).toEqual(vertical.qualification.fields.map((field) => field.key));
    const empty = Object.fromEntries(
      vertical.qualification.fields.map((field) => [field.key, null]),
    );
    expect(compileQualification(vertical.qualification.fields).safeParse(empty).success).toBe(true);
  });
});

/** "17:30" → "5:30 PM" (how the docs write times). */
const clock = (time: string) => {
  const [h = 0, m = 0] = time.split(":").map(Number);
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};

describe("seed documents match the config (1.4, config-grounded)", () => {
  let corpus = "";
  beforeAll(async () => {
    const dir = path.join(here, vertical.seed.docsDir);
    const files = (await readdir(dir)).filter((f) => f.endsWith(".md"));
    expect(files).toHaveLength(8);
    corpus = (await Promise.all(files.map((f) => readFile(path.join(dir, f), "utf8")))).join("\n");
  });

  it("states the office hours, lead time and booking horizon", () => {
    const { weeklyHours, leadTimeHours, horizonDays } = vertical.booking;
    const [weekday] = weeklyHours.mon;
    const [saturday] = weeklyHours.sat;
    expect(weekday && saturday).toBeTruthy();
    if (!weekday || !saturday) return;
    expect(corpus).toContain(`Monday to Friday, ${clock(weekday[0])} to ${clock(weekday[1])}`);
    expect(corpus).toContain(`Saturday, ${clock(saturday[0])} to ${clock(saturday[1])}`);
    expect(weeklyHours.sun).toEqual([]);
    expect(corpus).toContain("closed on Sundays");
    expect(corpus).toContain(`${leadTimeHours} hours`);
    expect(corpus).toContain(`${horizonDays} days`);
  });

  it("states each service's length and names every holiday", () => {
    for (const service of vertical.services) {
      expect(corpus).toContain(
        `${service.name.toLowerCase()} takes ${service.durationMin} minutes`,
      );
    }
    for (const holiday of vertical.booking.holidays) expect(corpus).toContain(holiday.name);
  });

  it("introduces every agent with their role title", () => {
    for (const resource of vertical.booking.resources) {
      expect(corpus).toContain(`${resource.name}, ${resource.roleTitle}`);
    }
  });
});

describe("demo listings and leads (1.4)", () => {
  let seed: MaterializedSeed;
  beforeAll(async () => {
    const report = { target: "real-estate", errors: [] as string[], warnings: [] as string[] };
    const source = await loadSeedSource(here, vertical, report);
    expect(report.errors).toEqual([]);
    const result = source && materializeSeed(vertical, source, Date.now());
    if (!result?.ok) throw new Error(result?.errors.join("\n") ?? "no seed source");
    seed = result.seed;
  });

  /** Real ZIP codes for each demo area (see seed/market-notes.md). */
  const ZIPS: Record<string, string> = {
    Midtown: "30309",
    "Old Fourth Ward": "30312",
    "Virginia-Highland": "30306",
    Decatur: "30030",
    Brookhaven: "30319",
    Roswell: "30075",
  };

  it("has 24 listings: 16 for sale, 8 for rent, 2 inactive, 3 featured", () => {
    expect(seed.catalog).toHaveLength(24);
    expect(seed.catalog.filter((c) => c.priceInterval === "one_time")).toHaveLength(16);
    expect(seed.catalog.filter((c) => !c.active)).toHaveLength(2);
    expect(seed.featured).toHaveLength(3);
    for (const category of vertical.catalog.categories) {
      expect(seed.catalog.some((c) => c.category === category.key)).toBe(true);
    }
  });

  it("places every listing in a real Atlanta-area ZIP with a consistent neighborhood", () => {
    for (const item of seed.catalog) {
      const area = item.location?.area ?? "";
      expect(item.location?.region).toBe("GA");
      expect(item.location?.countryCode).toBe("US");
      expect(item.location?.postalCode).toBe(ZIPS[area]);
      expect(item.attributes.neighborhood).toBe(area);
    }
  });

  it("prices sales and rents inside the calibrated bands", () => {
    for (const item of seed.catalog) {
      const dollars = item.priceCents / 100;
      if (item.priceInterval === "one_time") {
        expect(dollars).toBeGreaterThanOrEqual(250_000);
        expect(dollars).toBeLessThanOrEqual(1_500_000);
      } else {
        expect(dollars).toBeGreaterThanOrEqual(1_200);
        expect(dollars).toBeLessThanOrEqual(4_000);
      }
    }
  });

  it("has about 30 leads across every stage, with Replay transcripts", () => {
    expect(seed.leads).toHaveLength(30);
    const stages = new Set(seed.leads.map((l) => l.stage));
    expect(stages.size).toBe(5);
    expect(seed.conversations.length).toBeGreaterThanOrEqual(4);
    expect(seed.conversations.every((c) => c.mode === "replay")).toBe(true);
    // Renters' budgets are monthly; buyers' are purchase prices (U2).
    for (const lead of seed.leads) {
      if (lead.qualification.lookingTo === "rent" && lead.budgetInterval !== null) {
        expect(lead.budgetInterval).toBe("month");
      }
    }
  });

  it("has 10 bookings (the cloned seed set stays small) and 2 calendar exceptions", () => {
    expect(seed.bookings).toHaveLength(10);
    expect(seed.exceptions.map((e) => e.kind).sort()).toEqual(["blackout", "extra"]);
  });
});
