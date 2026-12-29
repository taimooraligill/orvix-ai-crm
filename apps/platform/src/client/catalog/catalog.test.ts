import { compileAttributes, type FieldSpec, fixtureId } from "@orvix-ai-crm/config";
import {
  AttributeValue,
  type CatalogItem,
  CatalogItemCreateRequest,
  CatalogSearchRequest,
  multiLine,
  singleLine,
} from "@orvix-ai-crm/contracts";
import realEstate from "@orvix-ai-crm/vertical-real-estate";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { cardSpecOf as cardSpecOfConfig } from "../chat/card-spec";
import { cardFactLabels } from "../chat/format";
import { catalogCard } from "../mocks/catalog";
import { MOCK_ROUTES, type RouteContext } from "../mocks/routes";
import { MockStore } from "../mocks/store";
import { CATALOG_STATES } from "../preview/catalog/states";
import type { OrvixBrand } from "../shell/brand-types";
import { DelayedDeletes, type DeleteToasts } from "../shell/delayed-delete";
import { PROPERTY_PREFIX, propertyCommand, propertySearchQuery } from "../shell/property-search";
import { blankDraft, changedFields, draftOf, fieldOfPath } from "./draft";
import { type Listed, listOf, nextList } from "./flip";
import { cardFacts, countText, filterChips, rangeText, toastTitle } from "./format";
import {
  availableSorts,
  type CatalogSearch,
  catalogRequest,
  clearedPatch,
  effectiveSort,
  isFiltered,
  minimumThresholds,
  parseCatalogSearch,
  parseRange,
} from "./search";
import { type CatalogFieldSpec, catalogSpecOf } from "./spec";
import { attributeIssue, attributesIssues, checkDraft, isIsoDate, textIssue } from "./validate";

/**
 * Step 1.10a (ADR-0020): the catalog's URL params, the "N+" rule (owner note 2), price only within
 * an interval (note 1), the request builder, the hand-written checks against the real contract
 * schemas and `compileAttributes` in both directions with hostile input (U3, note 4), drafts and
 * patches, the delayed delete (D7, note 6), the mock's attribute checks (U4), property search (D8)
 * and the state registry.
 */

const spec = catalogSpecOf(realEstate);
const brand: OrvixBrand = {
  key: realEstate.key,
  name: realEstate.brand.name,
  site: "demo",
  sampleContact: null,
  locale: realEstate.locale,
  dir: "ltr",
  logo: { name: realEstate.brand.name, mark: "<svg></svg>", wordmark: { lead: "A" } },
  terminology: realEstate.terminology,
  stages: realEstate.pipeline.stages,
  chat: null,
  qualification: null,
};
const T0 = Date.parse("2026-12-10T15:00:00Z");
const store = () => new MockStore({ now: () => T0 });
const field = (key: string) => spec.attributes.find((f) => f.key === key) as CatalogFieldSpec;

describe("search params", () => {
  it("keeps well-formed params and drops everything else", () => {
    const parsed = parseCatalogSearch({
      view: "table",
      q: "  farm   house ",
      category: "condo",
      interval: "month",
      price: "1500..3000",
      "f.bedrooms": "2..",
      "f.areaSqft": "..2000",
      sort: "price_desc",
      item: "new",
      panel: "ai",
      "f.Bad-Key": "1..",
      "f.bathrooms": "3..2",
      "f.yearBuilt": "abc",
    });
    expect(parsed).toEqual({
      view: "table",
      q: "farm house",
      category: "condo",
      interval: "month",
      price: "1500..3000",
      sort: "price_desc",
      item: "new",
      "f.bedrooms": "2..",
      "f.areaSqft": "..2000",
    });
  });

  it("drops a malformed item, category, interval, view or negative price", () => {
    expect(
      parseCatalogSearch({
        item: "nope",
        category: "Not A Slug",
        interval: "week",
        view: "board",
        price: "-5..10",
      }),
    ).toEqual({});
  });

  it("parses ranges and refuses reversed or empty ones", () => {
    expect(parseRange("3..")).toEqual({ min: 3, max: null });
    expect(parseRange("..7.5")).toEqual({ min: null, max: 7.5 });
    expect(parseRange("..")).toBeUndefined();
    expect(parseRange("9..1")).toBeUndefined();
    expect(parseRange(3)).toBeUndefined();
  });

  it("round-trips any range it accepts", () => {
    const n = fc.option(fc.integer({ min: -9999, max: 99999 }), { nil: null });
    fc.assert(
      fc.property(n, n, (min, max) => {
        fc.pre(min !== null || max !== null);
        fc.pre(min === null || max === null || min <= max);
        const text = `${min ?? ""}..${max ?? ""}`;
        expect(parseRange(text)).toEqual({ min, max });
      }),
    );
  });

  it("caps the field filters at the contract's limit of 6", () => {
    const raw = Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`f.k${i}`, "1.."]));
    expect(Object.keys(parseCatalogSearch(raw))).toHaveLength(6);
  });

  it("clears every filter but keeps the view, a still-valid sort and the editor", () => {
    const search: CatalogSearch = {
      view: "table",
      q: "x",
      interval: "one_time",
      price: "1..",
      "f.bedrooms": "2..",
      sort: "price_asc",
      item: "new",
    };
    const patch = clearedPatch(search);
    expect(patch).toEqual({
      q: undefined,
      category: undefined,
      interval: undefined,
      price: undefined,
      "f.bedrooms": undefined,
      sort: undefined,
    });
    expect(isFiltered({ ...search, ...patch })).toBe(false);
  });
});

describe("price needs an interval (owner note 1)", () => {
  it("offers price sorts only once For sale or For rent is chosen, Best match only with a query", () => {
    expect(availableSorts({})).toEqual(["newest"]);
    expect(availableSorts({ interval: "one_time" })).toEqual(["price_asc", "price_desc", "newest"]);
    expect(availableSorts({ q: "loft" })).toEqual(["relevance", "newest"]);
  });

  it("falls back to the default when a price sort has no interval or Best match no query", () => {
    expect(effectiveSort({ sort: "price_asc" })).toBe("newest");
    expect(effectiveSort({ sort: "price_asc", interval: "month" })).toBe("price_asc");
    expect(effectiveSort({ sort: "relevance" })).toBe("newest");
    expect(effectiveSort({ q: "loft" })).toBe("relevance");
    expect(effectiveSort({ q: "loft", sort: "newest" })).toBe("newest");
  });

  it("sends a price range only with an interval, in minor units", () => {
    const without = catalogRequest({ price: "300000..600000" }, spec);
    expect(without.price).toBeNull();
    expect(without.priceInterval).toBeNull();
    const withSale = catalogRequest({ interval: "one_time", price: "300000..600000" }, spec);
    expect(withSale.price).toEqual({ min: 30_000_000, max: 60_000_000 });
    expect(withSale.priceInterval).toBe("one_time");
  });

  it("never lists a rental before a sale by price when no interval is chosen", async () => {
    const s = store();
    const routes = MOCK_ROUTES["catalog.search"] as (
      c: RouteContext<"catalog.search">,
    ) => Promise<Response> | Response;
    const body = catalogRequest({ sort: "price_asc" }, spec);
    const res = await routes({
      store: s,
      request: new Request("http://x/api/catalog/search"),
      params: {},
      query: {},
      body: { ...body, cursor: null },
      spec: {} as never,
      delayMs: 0,
    } as never);
    const items = ((await res.json()) as { items: { priceInterval: string }[] }).items;
    // The request asked for "newest", not a raw price order that mixes rents and sale prices.
    expect(body.sort).toBe("newest");
    expect(items.length).toBe(24);
  });
});

describe('the "N+" rule (owner note 2)', () => {
  it("gives bedrooms 1+…5+ and bathrooms 2+…6+, and area Min/Max fields", () => {
    expect(minimumThresholds(field("bedrooms"))).toEqual([1, 2, 3, 4, 5]);
    expect(minimumThresholds(field("bathrooms"))).toEqual([2, 3, 4, 5, 6]);
    expect(minimumThresholds(field("areaSqft"))).toBeUndefined();
  });

  it("matches a 1.5-bath home with Any only, and values at or above the threshold", () => {
    const thresholds = minimumThresholds(field("bathrooms")) ?? [];
    expect(thresholds.filter((k) => 1.5 >= k)).toEqual([]);
    expect(thresholds.filter((k) => 2 >= k)).toEqual([2]);
  });

  it("keeps thresholds whole, ascending, inside (min, max], at most five, for any small range", () => {
    fc.assert(
      fc.property(
        fc.double({ min: -50, max: 50, noNaN: true }),
        fc.double({ min: 0, max: 10, noNaN: true }),
        fc.constantFrom("integer" as const, "number" as const),
        (min, span, type) => {
          const f: CatalogFieldSpec = {
            key: "x",
            label: "X",
            optional: false,
            type,
            min,
            max: min + span,
          };
          const t = minimumThresholds(f) ?? [];
          expect(t.length).toBeLessThanOrEqual(5);
          for (const [i, k] of t.entries()) {
            expect(Number.isInteger(k)).toBe(true);
            expect(k).toBeGreaterThan(min);
            expect(k).toBeLessThanOrEqual(min + span);
            if (i > 0) expect(k).toBe((t[i - 1] as number) + 1);
          }
        },
      ),
    );
  });

  it("labels ranges from the field spec", () => {
    expect(rangeText(field("bedrooms"), { min: 3, max: null }, "en-US")).toBe("3+");
    expect(rangeText(field("areaSqft"), { min: 1200, max: 2400 }, "en-US")).toBe(
      "1,200–2,400 sq ft",
    );
    expect(rangeText(field("areaSqft"), { min: null, max: 900 }, "en-US")).toBe("up to 900 sq ft");
  });
});

describe("the request", () => {
  it("is a valid contract request for any search the parser accepts", () => {
    const params = fc.record(
      {
        q: fc.string({ maxLength: 90 }),
        category: fc.constantFrom("condo", "ghost-type", "apartment"),
        interval: fc.constantFrom("one_time", "month", "week"),
        price: fc.constantFrom("100..200", "..5", "9.."),
        "f.bedrooms": fc.constantFrom("2..", "1..3", "x"),
        "f.areaSqft": fc.constantFrom("500..", "..800"),
        "f.unknown": fc.constantFrom("1.."),
        sort: fc.constantFrom("relevance", "price_asc", "newest", "bogus"),
      },
      { requiredKeys: [] },
    );
    fc.assert(
      fc.property(params, (raw) => {
        const request = catalogRequest(parseCatalogSearch(raw), spec);
        expect(CatalogSearchRequest.safeParse(request).success).toBe(true);
        expect(Object.keys(request.filters).every((k) => spec.filterFields.includes(k))).toBe(true);
      }),
    );
  });

  it("drops a category the vertical doesn't have", () => {
    expect(catalogRequest({ category: "castle" }, spec).category).toBeNull();
    expect(catalogRequest({ category: "condo" }, spec).category).toBe("condo");
  });
});

// ── U3: the hand-written checks agree with the real schemas, both ways ────────────────────────

const BIDI = ["‪", "‫", "‬", "‭", "‮", "⁦", "⁧", "⁨", "⁩"];
const hostile = fc.oneof(
  fc.string({ maxLength: 12 }),
  fc.string({ unit: "grapheme", maxLength: 12 }),
  fc.string({ unit: "binary", maxLength: 12 }),
  fc.constantFrom(
    "",
    " ",
    "\t",
    "\n",
    "a\nb",
    "a\rb",
    "a\tb",
    "\u0000",
    "\u007f",
    "\u0085",
    "😀😀",
    "é",
    "\ud800",
    ...BIDI.map((b) => `x${b}y`),
  ),
  fc
    .tuple(
      fc.string({ maxLength: 6 }),
      fc.constantFrom(...BIDI, "\u0007", "\n"),
      fc.string({ maxLength: 6 }),
    )
    .map((p) => p.join("")),
);

describe("U3: text checks vs `singleLine` / `multiLine`", () => {
  it("agree on every string, including control and bidi characters and boundary lengths", () => {
    for (const max of [1, 2, 5, 12]) {
      const one = singleLine(max);
      const many = multiLine(max);
      fc.assert(
        fc.property(hostile, (value) => {
          expect(textIssue(value, max) === undefined, JSON.stringify(value)).toBe(
            one.safeParse(value).success,
          );
          expect(
            textIssue(value, max, { multiline: true }) === undefined,
            JSON.stringify(value),
          ).toBe(many.safeParse(value).success);
        }),
        { numRuns: 400 },
      );
    }
  });

  it("agree at exactly the limit in code points (emoji and combining marks)", () => {
    for (const value of ["ab", "😀😀", "é", "😀😀😀"]) {
      expect(textIssue(value, 2) === undefined).toBe(singleLine(2).safeParse(value).success);
    }
  });
});

/** Every field type, for the attribute checks (real estate has five of the seven). */
const SYNTHETIC: FieldSpec[] = [
  { key: "label", type: "text", label: "Label", description: "x", maxLength: 3 },
  { key: "ratio", type: "number", label: "Ratio", description: "x", min: 0.5, max: 2.5 },
  { key: "count", type: "integer", label: "Count", description: "x", min: -2, max: 4 },
  { key: "pets", type: "boolean", label: "Pets", description: "x" },
  {
    key: "size",
    type: "enum",
    label: "Size",
    description: "x",
    options: [
      { value: "s", label: "S" },
      { value: "m-l", label: "M" },
    ],
  },
  {
    key: "tags",
    type: "multiEnum",
    label: "Tags",
    description: "x",
    options: [
      { value: "a", label: "A" },
      { value: "b", label: "B" },
      { value: "c", label: "C" },
    ],
    maxItems: 2,
  },
  { key: "since", type: "date", label: "Since", description: "x", optional: true },
];
const syntheticSpec = catalogSpecOf({
  ...realEstate,
  catalog: {
    ...realEstate.catalog,
    attributes: SYNTHETIC as never,
    cardFields: ["label"],
    filterFields: ["ratio"],
  },
});

const hostileValue = fc.oneof(
  hostile,
  fc.double({ noNaN: false }),
  fc.integer({ min: -10, max: 12 }),
  fc.constantFrom(
    0.5,
    1.5,
    2.5,
    2.5000001,
    -0,
    4,
    4.0,
    3.5,
    2 ** 53,
    Number.POSITIVE_INFINITY,
    Number.NaN,
  ),
  fc.boolean(),
  fc.constantFrom(
    null,
    undefined,
    {},
    "2028-02-29",
    "2026-02-29",
    "2026-04-31",
    "0000-01-01",
    "2026-1-01",
    "s",
    "m-l",
    "x",
  ),
  fc.array(fc.constantFrom("a", "b", "c", "d", "A", "", 1), { maxLength: 4 }),
);

describe("U3: attribute checks vs `compileAttributes` and the `AttributeValue` contract", () => {
  const cases = [
    ...spec.attributes.map(
      (f) => [f, realEstate.catalog.attributes.find((a) => a.key === f.key) as FieldSpec] as const,
    ),
    ...syntheticSpec.attributes.map(
      (f) => [f, SYNTHETIC.find((a) => a.key === f.key) as FieldSpec] as const,
    ),
  ];
  it.each(cases.map(([f, raw]) => [f.key, f, raw] as const))(
    "agree for %s on any value",
    (_key, f, raw) => {
      const schema = compileAttributes([raw]);
      fc.assert(
        fc.property(hostileValue, (value) => {
          fc.pre(value !== undefined);
          const theirs =
            schema.safeParse({ [f.key]: value }).success && AttributeValue.safeParse(value).success;
          expect(attributeIssue(f, value) === undefined, JSON.stringify(value)).toBe(theirs);
        }),
        { numRuns: 500 },
      );
    },
  );

  it("agree on whole records: missing required, optional absent, unknown keys", () => {
    const schema = compileAttributes(SYNTHETIC);
    const base = { label: "ab", ratio: 1, count: 0, pets: true, size: "s", tags: ["a"] };
    for (const record of [
      base,
      { ...base, since: "2028-02-29" },
      { ...base, ratio: undefined },
      { ...base, extra: 1 },
      {},
    ]) {
      const clean = Object.fromEntries(Object.entries(record).filter(([, v]) => v !== undefined));
      expect(
        attributesIssues(syntheticSpec.attributes, clean).length === 0,
        JSON.stringify(record),
      ).toBe(schema.safeParse(clean).success);
    }
  });

  it("checks calendar dates as `z.iso.date()` does", () => {
    expect(["2028-02-29", "0000-01-01", "2026-12-31"].every(isIsoDate)).toBe(true);
    expect(
      ["2026-02-29", "2026-04-31", "2026-13-01", "2026-1-01", "2026-00-10"].some(isIsoDate),
    ).toBe(false);
  });
});

// ── Drafts, patches and messages ──────────────────────────────────────────────────────────────

const seedItems = (): CatalogItem[] => [...store().catalog.values()];

describe("drafts", () => {
  it("round-trips every seed listing into a valid request with the same fields", () => {
    for (const item of seedItems()) {
      const result = checkDraft(draftOf(item, spec), spec);
      expect(result.ok, item.title).toBe(true);
      if (!result.ok) continue;
      const body = { ...result.body, media: item.media, location: item.location };
      expect(CatalogItemCreateRequest.safeParse(body).success, item.title).toBe(true);
      expect(result.body.priceCents).toBe(item.priceCents);
      expect(result.body.attributes).toEqual(item.attributes);
      expect(result.body.highlights).toEqual(item.highlights);
    }
  });

  it("finds no changes in an untouched listing, and exactly the changed fields otherwise", () => {
    const item = seedItems()[0] as CatalogItem;
    const before = checkDraft(draftOf(item, spec), spec);
    const after = checkDraft({ ...draftOf(item, spec), summary: "Changed.", price: "1" }, spec);
    if (!before.ok || !after.ok) throw new Error("expected valid drafts");
    expect(changedFields(before.body, before.body)).toEqual({});
    expect(Object.keys(changedFields(before.body, after.body)).sort()).toEqual([
      "priceCents",
      "summary",
    ]);
  });

  it("explains each problem with the field's own label and limits", () => {
    const draft = {
      ...blankDraft(spec),
      title: "",
      price: "1.2 million",
      summary: "ok",
      description: "ok",
      attributes: {
        ...blankDraft(spec).attributes,
        bedrooms: "12",
        bathrooms: "1.5",
        areaSqft: "",
        yearBuilt: "1999",
        parking: "",
        neighborhood: "x",
      },
    };
    const result = checkDraft(draft, spec);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    const byField = Object.fromEntries(result.issues.map((i) => [i.field, i.message]));
    expect(byField.title).toBe("Enter title");
    expect(byField.price).toBe("Enter the price as a number, such as 425000");
    expect(byField["attr.bedrooms"]).toBe("Bedrooms must be between 0 and 10");
    expect(byField["attr.areaSqft"]).toBe("Enter living area");
    expect(byField["attr.parking"]).toBe("Choose parking");
    expect(byField["attr.bathrooms"]).toBeUndefined();
  });

  it("maps a server issue's path back to its field", () => {
    expect(fieldOfPath(["body", "attributes", "bedrooms"])).toBe("attr.bedrooms");
    expect(fieldOfPath(["body", "priceCents"])).toBe("price");
    expect(fieldOfPath(["body", "highlights", 2])).toBe("highlights.2");
    expect(fieldOfPath(["query", "x"])).toBeUndefined();
  });
});

describe("display", () => {
  it("formats card facts in the right plural form, from config (answer 4)", () => {
    const card = (bedrooms: number, bathrooms: number) =>
      ({ attributes: { bedrooms, bathrooms, areaSqft: 880, neighborhood: "Midtown" } }) as never;
    expect(cardFacts(card(1, 1), spec)).toEqual([
      "1 bedroom",
      "1 bathroom",
      "880 sq ft",
      "Midtown",
    ]);
    expect(cardFacts(card(0, 2.5), spec)).toEqual([
      "0 bedrooms",
      "2.5 bathrooms",
      "880 sq ft",
      "Midtown",
    ]);
  });

  it("gives the chat and the catalog the same facts for every seed listing", () => {
    const chatSpec = cardSpecOfConfig(realEstate);
    let singles = 0;
    for (const item of seedItems()) {
      const card = catalogCard(item);
      expect(cardFacts(card, spec), item.title).toEqual(cardFactLabels(card, chatSpec));
      if (item.attributes.bedrooms === 1) {
        expect(cardFacts(card, spec)).toContain("1 bedroom");
        singles += 1;
      }
      if (item.attributes.bathrooms === 1) expect(cardFacts(card, spec)).toContain("1 bathroom");
    }
    expect(singles).toBeGreaterThan(0);
  });

  it("names the applied filters as chips, price only with an interval", () => {
    const chips = filterChips(
      { q: "loft", interval: "month", price: "1500..", "f.bedrooms": "2.." },
      spec,
    );
    expect(chips.map((c) => c.label)).toEqual([
      "Search: “loft”",
      "For rent",
      "Price: from $1,500",
      "Bedrooms: 2+",
    ]);
    expect(filterChips({ price: "1.." }, spec)).toEqual([]);
  });

  it("keeps toast titles short, cut on a word", () => {
    expect(toastTitle("Corner condo")).toBe("“Corner condo”");
    expect(toastTitle("Loft apartment in a converted mill, one block from the BeltLine")).toBe(
      "“Loft apartment in a converted mill, one…”",
    );
  });

  it("counts with the vertical's terms", () => {
    expect(countText(brand, 1, false)).toBe("1 property");
    expect(countText(brand, 12, false)).toBe("12 properties");
    expect(countText(brand, 50, true)).toBe("50+ properties");
  });
});

// ── D7: the delayed delete ─────────────────────────────────────────────────────────────────

function fakeToasts() {
  const open = new Map<
    string,
    { title: string; onRemove?: () => void; action?: { children: string; onClick: () => void } }
  >();
  let n = 0;
  const toasts: DeleteToasts = {
    add: (o) => {
      const id = `t${++n}`;
      open.set(id, { title: o.title, onRemove: o.onRemove, action: o.actionProps });
      return id;
    },
    close: (id) => {
      const t = id ? open.get(id) : undefined;
      if (!id || !t) return;
      open.delete(id);
      t.onRemove?.();
    },
  };
  return {
    toasts,
    open,
    expire: (title: string) => toasts.close([...open].find(([, t]) => t.title === title)?.[0]),
  };
}

function request(id: string, sent: string[], fail = false) {
  return {
    id,
    deleted: `Deleted ${id}`,
    failed: `Couldn't delete ${id}`,
    send: async () => {
      sent.push(id);
      if (fail) throw new Error("nope");
    },
    settle: async () => undefined,
  };
}

describe("D7: the delayed delete", () => {
  it("hides at once, sends when the toast closes, then releases the ID", async () => {
    const deletes = new DelayedDeletes();
    const { toasts, expire } = fakeToasts();
    const sent: string[] = [];
    deletes.start(request("a", sent), toasts);
    expect(deletes.isHidden("a")).toBe(true);
    expect(deletes.without([{ id: "a" }, { id: "b" }])).toEqual([{ id: "b" }]);
    expect(sent).toEqual([]);
    expire("Deleted a");
    await Promise.resolve();
    await new Promise((r) => setTimeout(r, 0));
    expect(sent).toEqual(["a"]);
    expect(deletes.isHidden("a")).toBe(false);
    expect(deletes.pending).toBe(0);
  });

  it("Undo shows the row again and never sends", async () => {
    const deletes = new DelayedDeletes();
    const { toasts, open } = fakeToasts();
    const sent: string[] = [];
    let undone = 0;
    deletes.start({ ...request("a", sent), onUndo: () => (undone += 1) }, toasts);
    [...open.values()][0]?.action?.onClick();
    await new Promise((r) => setTimeout(r, 0));
    expect(deletes.isHidden("a")).toBe(false);
    expect(sent).toEqual([]);
    expect(undone).toBe(1);
  });

  it("sends the first delete at once when a second starts (one Undo at a time)", async () => {
    const deletes = new DelayedDeletes();
    const { toasts, open } = fakeToasts();
    const sent: string[] = [];
    deletes.start(request("a", sent), toasts);
    deletes.start(request("b", sent), toasts);
    await new Promise((r) => setTimeout(r, 0));
    expect(sent).toEqual(["a"]);
    expect([...open.values()].map((t) => t.title)).toEqual(["Deleted b"]);
    expect(deletes.isHidden("b")).toBe(true);
  });

  it("brings a failed delete back with Retry, which starts it again", async () => {
    const deletes = new DelayedDeletes();
    const { toasts, open, expire } = fakeToasts();
    const sent: string[] = [];
    deletes.start(request("a", sent, true), toasts);
    expire("Deleted a");
    await new Promise((r) => setTimeout(r, 0));
    expect(deletes.isHidden("a")).toBe(false);
    const retry = [...open.values()].find((t) => t.title === "Couldn't delete a");
    expect(retry?.action?.children).toBe("Retry");
    retry?.action?.onClick();
    expect(deletes.isHidden("a")).toBe(true);
  });

  it("counts NOT_FOUND as done: no error toast, no Retry, the row stays out once the lists refetch", async () => {
    const deletes = new DelayedDeletes();
    const { toasts, open, expire } = fakeToasts();
    let settled = 0;
    deletes.start(
      {
        ...request("a", []),
        send: async () => {
          throw Object.assign(new Error("gone"), { code: "NOT_FOUND" });
        },
        settle: async () => {
          settled += 1;
        },
      },
      toasts,
    );
    expire("Deleted a");
    await new Promise((r) => setTimeout(r, 0));
    expect(settled).toBe(1);
    expect([...open.values()].map((t) => t.title)).toEqual([]);
    expect(deletes.pending).toBe(0);
  });

  it("sends every waiting delete with keepalive on pagehide", async () => {
    const deletes = new DelayedDeletes();
    const { toasts } = fakeToasts();
    const how: boolean[] = [];
    deletes.start(
      { ...request("a", []), send: async ({ keepalive }) => void how.push(keepalive) },
      toasts,
    );
    deletes.flushAll();
    await new Promise((r) => setTimeout(r, 0));
    expect(how).toEqual([true]);
  });
});

// ── U4: the mock checks attributes; D8: property search; the state registry ─────────────────

async function route<K extends "catalog.create" | "catalog.update">(
  id: K,
  s: MockStore,
  params: object,
  body: unknown,
) {
  const run = MOCK_ROUTES[id] as unknown as (c: RouteContext<K>) => Promise<Response> | Response;
  return run({
    store: s,
    request: new Request("http://x/api/catalog"),
    params,
    query: {},
    body,
    spec: { status: id === "catalog.create" ? 201 : 200 } as never,
    delayMs: 0,
  } as never);
}

describe("what glides when the listings change (1.11c, ADR-0021 C8)", () => {
  /** Whether each list in turn glides, from the first one. */
  const glides = (first: Listed, ...next: [ids: string, question?: string][]) => {
    let at = first;
    return next.map(([ids, question]) => {
      at = nextList(at, [...ids], question);
      return at.glides;
    });
  };

  it("a table's rows glide for a delete, its Undo and a failed delete coming back", () => {
    const first = listOf([..."abcd"], "newest");
    expect(glides(first, ["acd", "newest"], ["abcd", "newest"])).toEqual([true, true]);
    // Two deletes, then one comes back while another row leaves.
    expect(
      glides(first, ["acd", "newest"], ["ad", "newest"], ["abd", "newest"], ["bd", "newest"]),
    ).toEqual([true, true, true, true]);
    // A commit that changes nothing in between.
    expect(glides(first, ["acd", "newest"], ["acd", "newest"], ["abcd", "newest"])).toEqual([
      true,
      false,
      true,
    ]);
  });

  it("the answer to a filter, a search or a sort is there at once", () => {
    const first = listOf([..."abcd"], "newest");
    // The last rows stay until the answer comes: they still answer the old question.
    expect(glides(first, ["abcd", "newest"], ["bd", "condos"], ["abcd", "newest"])).toEqual([
      false,
      false,
      false,
    ]);
    // The same rows answer the new question too; a delete right after it glides.
    expect(glides(first, ["abcd", "price"], ["abd", "price"])).toEqual([false, true]);
    // A row that left before the question changed is new to it.
    expect(glides(first, ["bcd", "newest"], ["bcd", "price"], ["abcd", "price"])).toEqual([
      true,
      false,
      false,
    ]);
  });

  it("a new row, more rows and a new order are there at once", () => {
    const first = listOf([..."abcd"], "price");
    expect(glides(first, ["xabcd", "price"])).toEqual([false]);
    expect(glides(first, ["abcdef", "price"])).toEqual([false]);
    // An edited price moves its row past others: see-through rows would cross.
    expect(glides(first, ["bcda", "price"])).toEqual([false]);
    // Saving a demo listing swaps its ID for the copy's.
    expect(glides(first, ["aXcd", "price"])).toEqual([false]);
  });

  it("cards glide on every change", () => {
    const first = listOf([..."abcd"]);
    expect(glides(first, ["bd"], ["bd"], ["xdb"], ["abcd"])).toEqual([true, false, true, true]);
  });

  it("whatever leaves and comes back glides; one new row or one swap stops it (property)", () => {
    const lists = fc.uniqueArray(
      fc.string({ minLength: 1, maxLength: 4, unit: "grapheme-ascii" }),
      {
        minLength: 3,
        maxLength: 30,
      },
    );
    fc.assert(
      fc.property(lists, fc.infiniteStream(fc.boolean()), (raw, coin) => {
        const all = raw.map((s, i) => `${i}-${s.replaceAll(",", "")}`);
        const some = all.filter(() => coin.next().value);
        const fewer = nextList(listOf(all, "q"), some, "q");
        expect(fewer.glides).toBe(some.length !== all.length);
        expect(nextList(fewer, all, "q").glides).toBe(some.length !== all.length);
        expect(nextList(fewer, ["new", ...all], "q").glides).toBe(false);
        const [a, b, ...rest] = all as [string, string, ...string[]];
        expect(nextList(listOf(all, "q"), [b, a, ...rest], "q").glides).toBe(false);
      }),
    );
  });
});

describe("U4: the mock checks attributes against the vertical", () => {
  const farmhouse = fixtureId("real-estate", "catalog", "decatur-modern-farmhouse");
  it("answers VALIDATION_FAILED at body.attributes.<key> for a bad update", async () => {
    const s = store();
    const res = await route(
      "catalog.update",
      s,
      { id: farmhouse },
      { attributes: { ...s.catalog.get(farmhouse)?.attributes, bedrooms: 11 } },
    );
    expect(res.status).toBe(400);
    const problem = (await res.json()) as { code: string; issues: { path: unknown[] }[] };
    expect(problem.code).toBe("VALIDATION_FAILED");
    expect(problem.issues[0]?.path).toEqual(["body", "attributes", "bedrooms"]);
  });

  it("accepts a valid create and refuses unknown or missing attributes", async () => {
    const s = store();
    const result = checkDraft(
      {
        ...blankDraft(spec),
        title: "T",
        price: "1000",
        summary: "S",
        description: "D",
        attributes: {
          ...blankDraft(spec).attributes,
          bedrooms: "1",
          bathrooms: "1",
          areaSqft: "500",
          yearBuilt: "2000",
          parking: "street",
          neighborhood: "Midtown",
        },
      },
      spec,
    );
    if (!result.ok) throw new Error(JSON.stringify(result.issues));
    const body = { ...result.body, media: { images: [], video: null }, location: null };
    expect((await route("catalog.create", s, {}, body)).status).toBe(201);
    expect(
      (
        await route(
          "catalog.create",
          s,
          {},
          { ...body, attributes: { ...body.attributes, garden: true } },
        )
      ).status,
    ).toBe(400);
    const { parking: _p, ...missing } = body.attributes as Record<string, unknown>;
    expect((await route("catalog.create", s, {}, { ...body, attributes: missing })).status).toBe(
      400,
    );
  });
});

describe("D8: property search", () => {
  it("leaves pending deletes out and keeps the top 5", () => {
    const deletes = new DelayedDeletes();
    const { toasts } = fakeToasts();
    const cards = Array.from({ length: 8 }, (_, i) => ({ id: `p${i}` })) as never[];
    deletes.start(request("p1", []), toasts);
    const query = propertySearchQuery({ api: {} as never, now: () => T0 }, "farm", deletes);
    expect(query.queryKey).toEqual(["catalog", "search", "farm"]);
    expect(query.select(cards).map((c: { id: string }) => c.id)).toEqual([
      "p0",
      "p2",
      "p3",
      "p4",
      "p5",
    ]);
  });

  it("makes a found property a command named by its title with its price as the hint", () => {
    const card = {
      id: "x",
      title: "Corner condo",
      priceCents: 42_500_000,
      priceInterval: "one_time",
      currency: "USD",
    };
    const command = propertyCommand(brand, card as never);
    expect(command).toMatchObject({
      id: `${PROPERTY_PREFIX}x`,
      label: "Corner condo",
      group: "Properties",
      hint: "$425,000",
    });
  });
});

describe("the catalog spec and the state registry", () => {
  it("carries every attribute, the categories and the interval labels from config", () => {
    expect(spec.attributes.map((f) => f.key)).toEqual(
      realEstate.catalog.attributes.map((f) => f.key),
    );
    expect(spec.priceIntervals).toEqual({ one_time: "For sale", month: "For rent" });
    expect(spec.currency).toBe("USD");
  });

  it("has unique state IDs, each with a title, a description and a build", () => {
    const ids = CATALOG_STATES.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const state of CATALOG_STATES) {
      expect(state.title.length).toBeGreaterThan(0);
      expect(() => state.build()).not.toThrow();
      expect(/^[a-z-]+$/.test(state.id)).toBe(true);
    }
  });
});

describe("labels come from config only (owner note 3)", () => {
  it("no catalog source file spells the vertical's labels, terms or interval words", () => {
    const sources = import.meta.glob(["./*.ts", "./*.tsx", "!./*.test.ts"], {
      query: "?raw",
      import: "default",
      eager: true,
    }) as Record<string, string>;
    const words = new Set<string>([
      ...realEstate.catalog.attributes.map((f) => f.label),
      ...realEstate.catalog.attributes.flatMap((f) =>
        "options" in f ? f.options.map((o) => o.label) : [],
      ),
      ...realEstate.catalog.categories.map((c) => c.label),
      realEstate.catalog.priceIntervals.one_time,
      realEstate.catalog.priceIntervals.month,
      ...Object.values(realEstate.terminology).flatMap((t) => Object.values(t)),
    ]);
    const found: string[] = [];
    expect(Object.keys(sources).length).toBeGreaterThan(8);
    for (const [file, source] of Object.entries(sources)) {
      for (const word of words) {
        const quoted = new RegExp(
          `["'\`>]\\s*${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*["'\`<]`,
        );
        if (quoted.test(source)) found.push(`${file}: ${word}`);
      }
    }
    expect(found).toEqual([]);
  });
});
