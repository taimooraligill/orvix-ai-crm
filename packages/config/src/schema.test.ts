import fc from "fast-check";
import { describe, expect, expectTypeOf, it } from "vitest";
import type * as z from "zod";
import { validAgency } from "./__fixtures__/agency";
import { validVertical } from "./__fixtures__/vertical";
import { formatIssues } from "./load";
import {
  type AgencyConfig,
  AgencyConfigSchema,
  type VerticalConfig,
  VerticalConfigSchema,
} from "./schema";
import { localeDirection } from "./text";

type Path = (string | number)[];

/** Set (or with `remove`, delete) a value at `path`, bypassing types: tests feed invalid input. */
function set(target: unknown, path: Path, value: unknown, remove = false): void {
  let node = target as Record<string | number, unknown>;
  for (const key of path.slice(0, -1)) node = node[key] as Record<string | number, unknown>;
  const last = path[path.length - 1] as string | number;
  if (remove) Reflect.deleteProperty(node, last);
  else node[last] = value;
}

function issuesOf(config: unknown): string[] {
  const result = VerticalConfigSchema.safeParse(config);
  return result.success ? [] : formatIssues(result.error);
}

function mutated(mutate: (config: VerticalConfig) => void): VerticalConfig {
  const config = validVertical();
  mutate(config);
  return config;
}

const words = (n: number) => Array.from({ length: n }, () => "word").join(" ");
const chars = (n: number) => "x".repeat(n);

/** One rule per row: [description, mutation, expected path, expected message fragment]. */
const REJECTIONS: [string, (c: VerticalConfig) => void, string, string][] = [
  // Root
  ["unknown top-level key", (c) => set(c, ["theme"], "dark"), "(root)", "Unrecognized key"],
  ["non-slug key", (c) => set(c, ["key"], "Real Estate"), "key", "lowercase slug"],
  // A demo or a client's site (1.13)
  ["no site", (c) => set(c, ["site"], undefined, true), "site", "Invalid option"],
  ["an unknown site", (c) => set(c, ["site"], "live"), "site", "Invalid option"],
  [
    "a demo without sample details",
    (c) => set(c, ["sampleContact"], undefined, true),
    "sampleContact",
    "is required on a demo",
  ],
  [
    "a business site with sample details",
    (c) => set(c, ["site"], "business"),
    "sampleContact",
    "must be left out on a business site",
  ],
  // Brand
  [
    "typo in a token name",
    (c) => set(c, ["brand", "tokens", "primay"], "#000000"),
    "brand.tokens",
    "Unrecognized key",
  ],
  [
    "#RGB shorthand",
    (c) => set(c, ["brand", "tokens", "primary"], "#ABC"),
    "brand.tokens.primary",
    "#RRGGBB",
  ],
  [
    "8-digit hex with alpha",
    (c) => set(c, ["brand", "tokens", "tint"], "#E8EDF4CC"),
    "brand.tokens.tint",
    "#RRGGBB",
  ],
  [
    "colour function",
    (c) => set(c, ["brand", "tokens", "secondary"], "oklch(0.3 0.1 250)"),
    "brand.tokens.secondary",
    "#RRGGBB",
  ],
  [
    "roundness above 1",
    (c) => set(c, ["brand", "tokens", "roundness"], 1.2),
    "brand.tokens.roundness",
    "<=1",
  ],
  [
    "roundness NaN",
    (c) => set(c, ["brand", "tokens", "roundness"], Number.NaN),
    "brand.tokens.roundness",
    "number",
  ],
  [
    "unknown heading style",
    (c) => set(c, ["brand", "tokens", "heading"], "mono"),
    "brand.tokens.heading",
    "sans",
  ],
  [
    "wordmark that doesn't spell the name",
    (c) => set(c, ["brand", "logo", "wordmark", "trail"], "Studios"),
    "brand.logo.wordmark",
    "label in name",
  ],
  [
    "absolute logo path",
    (c) => set(c, ["brand", "logo", "mark"], "/etc/mark.svg"),
    "brand.logo.mark",
    "relative path",
  ],
  [
    "logo path escaping the folder",
    (c) => set(c, ["brand", "logo", "mark"], "../mark.svg"),
    "brand.logo.mark",
    "relative path",
  ],
  [
    "non-SVG logo",
    (c) => set(c, ["brand", "logo", "mark"], "assets/mark.png"),
    "brand.logo.mark",
    ".svg",
  ],
  // Copy: limits
  [
    "hero headline over 8 words",
    (c) => set(c, ["copy", "hero", "headline"], words(9)),
    "copy.hero.headline",
    "at most 8 words (has 9)",
  ],
  [
    "hero headline over 60 characters",
    (c) => set(c, ["copy", "hero", "headline"], chars(61)),
    "copy.hero.headline",
    "at most 60 characters (has 61)",
  ],
  [
    "hero subhead over 160 characters",
    (c) => set(c, ["copy", "hero", "subhead"], chars(161)),
    "copy.hero.subhead",
    "at most 160",
  ],
  [
    "eyebrow over 32 characters",
    (c) => set(c, ["copy", "hero", "eyebrow"], chars(33)),
    "copy.hero.eyebrow",
    "at most 32",
  ],
  [
    "button over 3 words",
    (c) => set(c, ["copy", "hero", "primaryAction"], "Book a fitting today"),
    "copy.hero.primaryAction",
    "at most 3 words",
  ],
  [
    "button over 24 characters",
    (c) => set(c, ["copy", "cta", "action"], chars(25)),
    "copy.cta.action",
    "at most 24",
  ],
  [
    "CTA headline over 8 words",
    (c) => set(c, ["copy", "cta", "headline"], words(9)),
    "copy.cta.headline",
    "at most 8 words",
  ],
  ["only 2 value props", (c) => c.copy.valueProps.pop(), "copy.valueProps", ">=3"],
  [
    "5 value props",
    (c) =>
      c.copy.valueProps.push({ title: "Four", body: "Four." }, { title: "Five", body: "Five." }),
    "copy.valueProps",
    "<=4",
  ],
  [
    "value-prop title over 32",
    (c) => set(c, ["copy", "valueProps", 0, "title"], chars(33)),
    "copy.valueProps[0].title",
    "at most 32",
  ],
  [
    "value-prop body over 90",
    (c) => set(c, ["copy", "valueProps", 0, "body"], chars(91)),
    "copy.valueProps[0].body",
    "at most 90",
  ],
  [
    "FAQ question over 80",
    (c) => set(c, ["copy", "faq", 0, "question"], chars(81)),
    "copy.faq[0].question",
    "at most 80",
  ],
  [
    "FAQ answer over 280",
    (c) => set(c, ["copy", "faq", 0, "answer"], chars(281)),
    "copy.faq[0].answer",
    "at most 280",
  ],
  [
    "9 FAQs",
    (c) => {
      for (let i = 0; i < 6; i++) c.copy.faq.push({ question: `Question ${i}?`, answer: "Yes." });
    },
    "copy.faq",
    "<=8",
  ],
  [
    "duplicate FAQ question",
    (c) => set(c, ["copy", "faq", 1, "question"], "IS THIS A PERSON?"),
    "copy.faq[1].question",
    "duplicate",
  ],
  [
    "duplicate value-prop title",
    (c) => set(c, ["copy", "valueProps", 2, "title"], "Clear answers"),
    "copy.valueProps[2].title",
    "duplicate",
  ],
  // Copy: hygiene
  [
    "emoji",
    (c) => set(c, ["copy", "hero", "headline"], "Book a fitting 🎉"),
    "copy.hero.headline",
    "emoji",
  ],
  [
    "emoji via VS16",
    (c) => set(c, ["copy", "hero", "headline"], "We ❤️ suits"),
    "copy.hero.headline",
    "emoji",
  ],
  [
    "double space",
    (c) => set(c, ["copy", "hero", "subhead"], "Ask  anything."),
    "copy.hero.subhead",
    "double spaces",
  ],
  [
    "trailing whitespace",
    (c) => set(c, ["copy", "hero", "subhead"], "Ask anything. "),
    "copy.hero.subhead",
    "whitespace",
  ],
  [
    "line break",
    (c) => set(c, ["copy", "faq", 0, "answer"], "No.\nIt is an AI."),
    "copy.faq[0].answer",
    "control characters",
  ],
  [
    "non-NFC text",
    (c) => set(c, ["copy", "hero", "subhead"], "Café fittings."),
    "copy.hero.subhead",
    "NFC",
  ],
  [
    "bidi override",
    (c) => set(c, ["copy", "hero", "subhead"], "Ask ‮anything."),
    "copy.hero.subhead",
    "bidi",
  ],
  [
    "empty eyebrow",
    (c) => set(c, ["copy", "hero", "eyebrow"], ""),
    "copy.hero.eyebrow",
    "must not be empty",
  ],
  // Locale, currency, terminology, pipeline
  ["lower-case region", (c) => set(c, ["locale"], "en-us"), "locale", "canonical"],
  ["underscore locale", (c) => set(c, ["locale"], "en_US"), "locale", "canonical"],
  ["long language subtag", (c) => set(c, ["locale"], "english"), "locale", "canonical"],
  ["lower-case currency", (c) => set(c, ["currency"], "usd"), "currency", "ISO 4217"],
  ["unknown currency", (c) => set(c, ["currency"], "ABC"), "currency", "not a known"],
  [
    "missing plural form",
    (c) => set(c, ["terminology", "lead", "one"], undefined, true),
    "terminology.lead.one",
    "required",
  ],
  [
    "plural form the locale doesn't use",
    (c) => set(c, ["terminology", "booking", "few"], "Fittings"),
    "terminology.booking.few",
    "not a plural form",
  ],
  [
    "missing stage label",
    (c) => set(c, ["pipeline", "stages", "lost"], undefined, true),
    "pipeline.stages.lost",
    "",
  ],
  [
    "extra stage",
    (c) => set(c, ["pipeline", "stages", "archived"], "Archived"),
    "pipeline.stages",
    "",
  ],
  [
    "duplicate stage label",
    (c) => set(c, ["pipeline", "stages", "won"], "booked"),
    "pipeline.stages.won",
    "duplicate",
  ],
  // Services
  [
    "duration not a multiple of 5",
    (c) => set(c, ["services", 0, "durationMin"], 32),
    "services[0].durationMin",
    "multiple of 5",
  ],
  [
    "negative buffer",
    (c) => set(c, ["services", 0, "bufferMin"], -5),
    "services[0].bufferMin",
    ">=0",
  ],
  [
    "fractional price",
    (c) => set(c, ["services", 0, "priceCents"], 9.99),
    "services[0].priceCents",
    "int",
  ],
  [
    "duplicate service key",
    (c) => c.services.push({ ...structuredClone(c.services[0] as VerticalConfig["services"][0]) }),
    "services[1].key",
    "duplicate",
  ],
  [
    "service no resource offers",
    (c) =>
      c.services.push({
        key: "alteration",
        name: "Alteration",
        description: "Adjustments.",
        durationMin: 20,
        bufferMin: 5,
      }),
    "services[1]",
    "no resource",
  ],
  // Booking
  [
    "time-zone abbreviation",
    (c) => set(c, ["booking", "timezone"], "EST"),
    "booking.timezone",
    "IANA",
  ],
  ["UTC offset", (c) => set(c, ["booking", "timezone"], "+05:00"), "booking.timezone", "IANA"],
  [
    "unknown zone",
    (c) => set(c, ["booking", "timezone"], "America/Atlantis"),
    "booking.timezone",
    "recognises",
  ],
  [
    "slot step that doesn't divide an hour",
    (c) => set(c, ["booking", "slotStepMin"], 25),
    "booking.slotStepMin",
    "",
  ],
  [
    "horizon over 60 days",
    (c) => set(c, ["booking", "horizonDays"], 90),
    "booking.horizonDays",
    "<=60",
  ],
  [
    "lead time beyond the horizon",
    (c) => {
      c.booking.horizonDays = 1;
      c.booking.leadTimeHours = 24;
    },
    "booking.leadTimeHours",
    "shorter than",
  ],
  [
    "missing weekday",
    (c) => set(c, ["booking", "weeklyHours", "sun"], undefined, true),
    "booking.weeklyHours.sun",
    "",
  ],
  [
    "24:00",
    (c) => set(c, ["booking", "weeklyHours", "mon"], [["09:00", "24:00"]]),
    "booking.weeklyHours.mon[0][1]",
    "HH:MM",
  ],
  [
    "single-digit hour",
    (c) => set(c, ["booking", "weeklyHours", "mon"], [["9:00", "17:00"]]),
    "booking.weeklyHours.mon[0][0]",
    "HH:MM",
  ],
  [
    "overnight interval",
    (c) => set(c, ["booking", "weeklyHours", "mon"], [["17:00", "09:00"]]),
    "booking.weeklyHours.mon",
    "start must be before end",
  ],
  [
    "overlapping intervals",
    (c) =>
      set(
        c,
        ["booking", "weeklyHours", "mon"],
        [
          ["09:00", "13:00"],
          ["12:00", "17:00"],
        ],
      ),
    "booking.weeklyHours.mon",
    "break",
  ],
  [
    "touching intervals",
    (c) =>
      set(
        c,
        ["booking", "weeklyHours", "mon"],
        [
          ["09:00", "12:00"],
          ["12:00", "17:00"],
        ],
      ),
    "booking.weeklyHours.mon",
    "break",
  ],
  [
    "unsorted intervals",
    (c) =>
      set(
        c,
        ["booking", "weeklyHours", "mon"],
        [
          ["13:00", "17:00"],
          ["09:00", "12:00"],
        ],
      ),
    "booking.weeklyHours.mon",
    "break",
  ],
  [
    "resource offering an unknown service",
    (c) => set(c, ["booking", "resources", 0, "services"], ["tailoring"]),
    "booking.resources[0].services[0]",
    "unknown service",
  ],
  [
    "unknown resource kind",
    (c) => set(c, ["booking", "resources", 0, "kind"], "desk"),
    "booking.resources[0].kind",
    "",
  ],
  [
    "resource closed every day",
    (c) => {
      for (const day of Object.values(c.booking.weeklyHours)) day.length = 0;
    },
    "booking.resources[0]",
    "no opening hours",
  ],
  [
    "duplicate resource key",
    (c) =>
      c.booking.resources.push({ key: "sam", name: "Sam B", kind: "staff", services: ["fitting"] }),
    "booking.resources[1].key",
    "duplicate",
  ],
  [
    "impossible recurring holiday",
    (c) => set(c, ["booking", "holidays", 0, "date"], "02-30"),
    "booking.holidays[0].date",
    "real date",
  ],
  [
    "non-leap-year Feb 29",
    (c) => set(c, ["booking", "holidays", 0, "date"], "2027-02-29"),
    "booking.holidays[0].date",
    "real calendar date",
  ],
  [
    "slash date",
    (c) => set(c, ["booking", "holidays", 0, "date"], "12/25"),
    "booking.holidays[0].date",
    "MM-DD",
  ],
  [
    "duplicate holiday",
    (c) => c.booking.holidays.push({ date: "12-25", name: "Christmas again" }),
    "booking.holidays[1].date",
    "duplicate",
  ],
  // Catalog
  [
    "attribute shadowing a column",
    (c) => set(c, ["catalog", "attributes", 0, "key"], "price"),
    "catalog.attributes[0].key",
    "fixed catalog_items column",
  ],
  [
    "attribute key not camelCase",
    (c) => set(c, ["catalog", "attributes", 0, "key"], "jacket_size"),
    "catalog.attributes[0].key",
    "camelCase",
  ],
  [
    "duplicate attribute key",
    (c) => set(c, ["catalog", "attributes", 1, "key"], "size"),
    "catalog.attributes[1].key",
    "duplicate",
  ],
  [
    "unknown field type",
    (c) => set(c, ["catalog", "attributes", 0, "type"], "colour"),
    "catalog.attributes[0].type",
    "Invalid discriminator",
  ],
  [
    "integer min above max",
    (c) => set(c, ["catalog", "attributes", 0, "min"], 60),
    "catalog.attributes[0].max",
    "greater than or equal to min",
  ],
  [
    "duplicate enum option",
    (c) => set(c, ["catalog", "attributes", 1, "options", 1, "value"], "wool"),
    "catalog.attributes[1].options[1].value",
    "duplicate",
  ],
  [
    "one-option enum",
    (c) => set(c, ["catalog", "attributes", 1, "options"], [{ value: "wool", label: "Wool" }]),
    "catalog.attributes[1].options",
    ">=2",
  ],
  [
    "unknown card field",
    (c) => set(c, ["catalog", "cardFields"], ["colour"]),
    "catalog.cardFields[0]",
    "unknown attribute",
  ],
  [
    "text field as a filter",
    (c) => set(c, ["catalog", "filterFields"], ["notes"]),
    "catalog.filterFields[0]",
    "can't be a filter",
  ],
  [
    "unknown filter field",
    (c) => set(c, ["catalog", "filterFields"], ["weight"]),
    "catalog.filterFields[0]",
    "unknown attribute",
  ],
  [
    "a count noun without its other form",
    (c) => set(c, ["catalog", "attributes", 0, "countNoun"], { one: "size" }),
    "catalog.attributes[0].countNoun.other",
    "",
  ],
  [
    "a count noun with a form the locale doesn't use",
    (c) =>
      set(c, ["catalog", "attributes", 0, "countNoun"], { one: "size", other: "sizes", few: "x" }),
    "catalog.attributes[0].countNoun.few",
    "is not a plural form",
  ],
  [
    "a count noun missing a form the locale uses",
    (c) => set(c, ["catalog", "attributes", 0, "countNoun"], { other: "sizes" }),
    "catalog.attributes[0].countNoun.one",
    "is required",
  ],
  [
    "both a unit and a count noun",
    (c) => {
      set(c, ["catalog", "attributes", 0, "unit"], "cm");
      set(c, ["catalog", "attributes", 0, "countNoun"], { one: "size", other: "sizes" });
    },
    "catalog.attributes[0].countNoun",
    "unit or a count noun",
  ],
  [
    "missing interval labels",
    (c) => set(c, ["catalog", "priceIntervals"], undefined, true),
    "catalog.priceIntervals",
    "",
  ],
  [
    "a four-word interval label",
    (c) => set(c, ["catalog", "priceIntervals", "month"], "Rent it by month"),
    "catalog.priceIntervals.month",
    "at most 3 words",
  ],
  [
    "an interval label over 24 characters",
    (c) => set(c, ["catalog", "priceIntervals", "one_time"], "Bespoke tailoring ordering"),
    "catalog.priceIntervals.one_time",
    "",
  ],
  [
    "the same label for both intervals",
    (c) => set(c, ["catalog", "priceIntervals", "month"], "Made to order"),
    "catalog.priceIntervals.month",
    "must differ",
  ],
  [
    "an unknown interval key",
    (c) => set(c, ["catalog", "priceIntervals", "week"], "Weekly"),
    "catalog.priceIntervals",
    "",
  ],
  // Qualification
  [
    "qualification shadowing a lead column",
    (c) => set(c, ["qualification", "fields", 0, "key"], "email"),
    "qualification.fields[0].key",
    "fixed leads column",
  ],
  [
    "qualification budget field",
    (c) => set(c, ["qualification", "fields", 0, "key"], "budget"),
    "qualification.fields[0].key",
    "fixed leads column",
  ],
  [
    "optional qualification field",
    (c) => set(c, ["qualification", "fields", 0, "optional"], true),
    "qualification.fields[0].optional",
    "always nullable",
  ],
  // Agent, seed, evals
  [
    "missing AI disclosure",
    (c) => set(c, ["agent", "disclosure"], undefined, true),
    "agent.disclosure",
    "",
  ],
  [
    "disclosure over 80",
    (c) => set(c, ["agent", "disclosure"], chars(81)),
    "agent.disclosure",
    "at most 80",
  ],
  [
    "system prompt not Markdown",
    (c) => set(c, ["agent", "systemPromptPath"], "prompts/system.txt"),
    "agent.systemPromptPath",
    ".md",
  ],
  [
    "duplicate out-of-scope topic",
    (c) => c.agent.outOfScopeTopics.push("medical questions"),
    "agent.outOfScopeTopics[1]",
    "duplicate",
  ],
  [
    "seed path escaping the folder",
    (c) => set(c, ["seed", "docsDir"], "../shared/docs"),
    "seed.docsDir",
    "relative path",
  ],
  [
    "hidden seed file",
    (c) => set(c, ["seed", "leadsFile"], "seed/.leads.json"),
    "seed.leadsFile",
    "relative path",
  ],
  [
    "eval cases not .yaml",
    (c) => set(c, ["evals", "casesFile"], "evals/cases.yml"),
    "evals.casesFile",
    ".yaml",
  ],
  // Showcase (1.7)
  ["no showcase", (c) => set(c, ["showcase"], undefined, true), "showcase", "expected object"],
  ["no scenarios", (c) => set(c, ["showcase", "scenarios"], []), "showcase.scenarios", ">=1"],
  [
    "four scenarios",
    (c) =>
      set(
        c,
        ["showcase", "scenarios"],
        [1, 2, 3, 4].map((n) => ({ label: `Chip ${n}`, lead: `lead-${n}`, messages: 2 })),
      ),
    "showcase.scenarios",
    "<=3",
  ],
  [
    "a scenario label over 3 words",
    (c) => set(c, ["showcase", "scenarios", 0, "label"], "Ask about our suits"),
    "showcase.scenarios[0].label",
    "at most 3 words",
  ],
  [
    "a scenario label over 24 characters",
    (c) => set(c, ["showcase", "scenarios", 0, "label"], chars(25)),
    "showcase.scenarios[0].label",
    "at most 24 characters",
  ],
  [
    "one message",
    (c) => set(c, ["showcase", "scenarios", 0, "messages"], 1),
    "showcase.scenarios[0].messages",
    ">=2",
  ],
  [
    "five messages",
    (c) => set(c, ["showcase", "scenarios", 0, "messages"], 5),
    "showcase.scenarios[0].messages",
    "<=4",
  ],
  [
    "the same lead twice",
    (c) =>
      set(
        c,
        ["showcase", "scenarios"],
        [
          { label: "One", lead: "ada-moss", messages: 2 },
          { label: "Two", lead: "ada-moss", messages: 2 },
        ],
      ),
    "showcase.scenarios[1].lead",
    "duplicate",
  ],
  [
    "three listings",
    (c) => set(c, ["showcase", "listings"], ["a", "b", "c"]),
    "showcase.listings",
    "<=2",
  ],
  [
    "a listing twice",
    (c) => set(c, ["showcase", "listings"], ["a", "a"]),
    "showcase.listings[1]",
    "duplicate",
  ],
];

describe("VerticalConfigSchema", () => {
  it("accepts the valid fixture", () => {
    expect(issuesOf(validVertical())).toEqual([]);
  });

  it("has identical input and output types (no defaults or transforms)", () => {
    expectTypeOf<z.input<typeof VerticalConfigSchema>>().toEqualTypeOf<
      z.output<typeof VerticalConfigSchema>
    >();
  });

  it.each(REJECTIONS)("rejects %s", (_name, mutate, path, message) => {
    const issues = issuesOf(mutated(mutate));
    const match = issues.find((issue) => issue.startsWith(`${path}:`) && issue.includes(message));
    expect(match, `expected "${path}: …${message}…" in:\n${issues.join("\n")}`).toBeDefined();
  });

  it("accepts a real leap day and an omitted optional price", () => {
    const config = mutated((c) => {
      set(c, ["booking", "holidays", 0, "date"], "2028-02-29");
      set(c, ["services", 0, "priceCents"], undefined, true);
    });
    expect(issuesOf(config)).toEqual([]);
  });

  it("requires every Arabic plural form and reads right to left", () => {
    const forms = { zero: "x", one: "x", two: "x", few: "x", many: "x", other: "x" };
    const arabic = mutated((c) => {
      c.locale = "ar";
      for (const term of ["lead", "booking", "resource", "catalogItem"] as const) {
        c.terminology[term] = { ...forms };
      }
    });
    expect(issuesOf(arabic)).toEqual([]);
    expect(localeDirection(arabic.locale)).toBe("rtl");

    const missing = mutated((c) => {
      c.locale = "ar";
    });
    expect(issuesOf(missing)).toContain(
      'terminology.lead.few: is required: ar uses the "few" plural form',
    );
  });

  it("counts words with the locale's segmenter, not spaces", () => {
    // 9 Japanese words and no spaces: a whitespace split would count 1.
    const japanese = mutated((c) => {
      c.locale = "ja";
      for (const term of ["lead", "booking", "resource", "catalogItem"] as const) {
        c.terminology[term] = { other: "x" };
      }
      c.copy.hero.headline = "東京の新しい家を今すぐ予約してください";
    });
    expect(
      issuesOf(japanese).some((i) => i.startsWith("copy.hero.headline: must be at most 8 words")),
    ).toBe(true);
  });
});

/** Every path in a value, containers included (for fuzzing). */
function allPaths(value: unknown, prefix: Path = []): Path[] {
  if (value === null || typeof value !== "object") return [prefix];
  const children = Object.entries(value).flatMap(([key, child]) =>
    allPaths(child, [...prefix, Array.isArray(value) ? Number(key) : key]),
  );
  return prefix.length === 0 ? children : [prefix, ...children];
}

describe("VerticalConfigSchema robustness", () => {
  const paths = allPaths(validVertical());

  // ~1–2 s locally; the explicit timeout leaves room for parallel turbo runs and slower CI runners.
  it("never throws, whatever single value is corrupted or removed", { timeout: 30_000 }, () => {
    const junk = fc.anything({ maxDepth: 2, maxKeys: 4 });
    fc.assert(
      fc.property(fc.constantFrom(...paths), junk, fc.boolean(), (path, value, remove) => {
        const config = validVertical();
        set(config, path, value, remove);
        expect(() => VerticalConfigSchema.safeParse(config)).not.toThrow();
      }),
      { numRuns: 1000 },
    );
  });

  it("never throws on an invalid locale or time zone (the cross-field rules use both)", () => {
    fc.assert(
      fc.property(fc.string(), fc.string(), (locale, timezone) => {
        const config = mutated((c) => {
          c.locale = locale;
          c.booking.timezone = timezone;
        });
        expect(() => VerticalConfigSchema.safeParse(config)).not.toThrow();
      }),
    );
  });
});

type AgencyMutation = [string, (c: AgencyConfig) => void, string, string];

/** One rule per row (1.7, ADR-0013 "Revision 1.7"). */
const AGENCY_REJECTIONS: AgencyMutation[] = [
  ["missing copy", (c) => set(c, ["copy"], undefined, true), "copy", "expected object"],
  ["missing landing", (c) => set(c, ["landing"], undefined, true), "landing", "expected object"],
  [
    "agency hero over 8 words",
    (c) => set(c, ["copy", "hero", "headline"], words(9)),
    "copy.hero.headline",
    "at most 8 words",
  ],
  [
    "SEO title over 60 characters",
    (c) => set(c, ["landing", "seo", "title"], chars(61)),
    "landing.seo.title",
    "at most 60 characters",
  ],
  [
    "SEO description over 160",
    (c) => set(c, ["landing", "seo", "description"], chars(161)),
    "landing.seo.description",
    "at most 160 characters",
  ],
  [
    "http site URL",
    (c) => set(c, ["landing", "seo", "siteUrl"], "http://example.com"),
    "landing.seo.siteUrl",
    "https: origin",
  ],
  [
    "site URL with a path",
    (c) => set(c, ["landing", "seo", "siteUrl"], "https://example.com/landing"),
    "landing.seo.siteUrl",
    "https: origin",
  ],
  [
    "site URL with a trailing slash",
    (c) => set(c, ["landing", "seo", "siteUrl"], "https://example.com/"),
    "landing.seo.siteUrl",
    "https: origin",
  ],
  ["one trust item", (c) => set(c, ["landing", "trust"], ["Only one"]), "landing.trust", ">=2"],
  [
    "a long trust item",
    (c) => set(c, ["landing", "trust", 0], chars(33)),
    "landing.trust[0]",
    "at most 32 characters",
  ],
  [
    "section headline over 8 words",
    (c) => set(c, ["landing", "sections", "how", "headline"], words(9)),
    "landing.sections.how.headline",
    "at most 8 words",
  ],
  [
    "section label over 3 words",
    (c) => set(c, ["landing", "sections", "faq", "label"], "Your common questions here"),
    "landing.sections.faq.label",
    "at most 3 words",
  ],
  [
    "section lede over 160",
    (c) => set(c, ["landing", "sections", "demo", "lede"], chars(161)),
    "landing.sections.demo.lede",
    "at most 160 characters",
  ],
  [
    "an unknown section",
    (c) => set(c, ["landing", "sections", "pricing"], { label: "x", headline: "x" }),
    "landing.sections",
    "Unrecognized key",
  ],
  [
    "a missing section",
    (c) => set(c, ["landing", "sections", "faq"], undefined, true),
    "landing.sections.faq",
    "expected object",
  ],
  [
    "two steps",
    (c) => set(c, ["landing", "steps"], c.landing.steps.slice(0, 2)),
    "landing.steps",
    ">=3",
  ],
  [
    "step body over 90",
    (c) => set(c, ["landing", "steps", 1, "body"], chars(91)),
    "landing.steps[1].body",
    "at most 90 characters",
  ],
  [
    "duplicate step titles",
    (c) => set(c, ["landing", "steps", 1, "title"], "A CUSTOMER ASKS"),
    "landing.steps[1].title",
    "duplicate",
  ],
  ["no featured vertical", (c) => set(c, ["landing", "verticals"], []), "landing.verticals", ">=1"],
  [
    "a featured vertical twice",
    (c) => set(c, ["landing", "verticals"], ["demo-shop", "demo-shop"]),
    "landing.verticals[1]",
    "duplicate",
  ],
  [
    "a non-slug vertical",
    (c) => set(c, ["landing", "verticals", 0], "Demo Shop"),
    "landing.verticals[0]",
    "lowercase slug",
  ],
  [
    "an emoji in landing copy",
    (c) => set(c, ["landing", "trust", 1], "No sign-up 🚀"),
    "landing.trust[1]",
    "emoji",
  ],
];

function agencyIssues(config: unknown): string[] {
  const result = AgencyConfigSchema.safeParse(config);
  return result.success ? [] : formatIssues(result.error);
}

describe("AgencyConfigSchema", () => {
  it("accepts the valid fixture", () => {
    expect(agencyIssues(validAgency())).toEqual([]);
  });

  it("has identical input and output types (no defaults or transforms)", () => {
    expectTypeOf<z.input<typeof AgencyConfigSchema>>().toEqualTypeOf<
      z.output<typeof AgencyConfigSchema>
    >();
  });

  it.each(AGENCY_REJECTIONS)("rejects %s", (_name, mutate, path, message) => {
    const config = validAgency();
    mutate(config);
    const issues = agencyIssues(config);
    const match = issues.find((issue) => issue.startsWith(`${path}:`) && issue.includes(message));
    expect(match, `expected "${path}: …${message}…" in:\n${issues.join("\n")}`).toBeDefined();
  });

  it("uses the same brand rules as a vertical", () => {
    const config = validAgency();
    config.brand.tokens.primary = "#FFF";
    expect(agencyIssues(config)).toEqual([
      "brand.tokens.primary: must be an opaque #RRGGBB colour (no #RGB shorthand, alpha, or rgb()/oklch())",
    ]);
  });

  it("rejects vertical-only keys", () => {
    expect(AgencyConfigSchema.safeParse({ ...validAgency(), currency: "USD" }).success).toBe(false);
  });

  it("never throws on an invalid locale (the word limits use it)", () => {
    fc.assert(
      fc.property(fc.string(), (locale) => {
        expect(() => AgencyConfigSchema.safeParse({ ...validAgency(), locale })).not.toThrow();
      }),
    );
  });
});
