import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { glideStarts, type Listed, listOf, nextList, type Placed, type Point } from "./flip";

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

describe("glides start where things stood (1.11a, 1.14a)", () => {
  const still: Point = { x: 0, y: 0 };
  const at = (key: string, holder: number, y: number, own = still): Placed => ({
    key,
    holder,
    place: { x: 0, y },
    own,
  });

  it("a row in a card that glides rides along and doesn't glide twice (probe 32)", () => {
    // The card and its row both move 84 px down: the card's glide carries the row.
    const before = new Map([
      ["card", { x: 0, y: 0 }],
      ["row", { x: 0, y: 40 }],
    ]);
    expect(glideStarts([at("card", -1, 84), at("row", 0, 124)], before)).toEqual([
      { x: 0, y: -84 },
      null,
    ]);
    // The row also moves up by one place inside the card: it glides only that difference.
    expect(glideStarts([at("card", -1, 84), at("row", 0, 88)], before)).toEqual([
      { x: 0, y: -84 },
      { x: 0, y: 36 },
    ]);
  });

  it("a new element and one that stayed don't glide", () => {
    const before = new Map([["a", { x: 0, y: 0 }]]);
    expect(glideStarts([at("a", -1, 0.4), at("new", -1, 60)], before)).toEqual([null, null]);
  });

  it("nothing moves on screen as the glides begin, at any depth and amid running ones", () => {
    const point = fc.record({
      x: fc.integer({ min: -900, max: 900 }),
      y: fc.integer({ min: -900, max: 900 }),
    });
    const element = fc.record({
      place: point,
      was: point,
      own: point,
      holder: fc.nat(),
      known: fc.boolean(),
    });
    fc.assert(
      fc.property(fc.array(element, { minLength: 1, maxLength: 12 }), (raw) => {
        // Each element's holder comes before it, or it has none.
        const items = raw.map((e, i) => ({ ...e, key: `${i}`, holder: (e.holder % (i + 1)) - 1 }));
        const before = new Map(items.filter((e) => e.known).map((e) => [e.key, e.was]));
        const starts = glideStarts(items, before);
        const sum = (i: number, by: (i: number) => Point): Point => {
          const holder = items[i]?.holder ?? -1;
          const base = holder < 0 ? still : sum(holder, by);
          return { x: base.x + by(i).x, y: base.y + by(i).y };
        };
        items.forEach((e, i) => {
          if (!e.known) return;
          const then = sum(i, (n) => items[n]?.own ?? still);
          const now = sum(i, (n) => starts[n] ?? items[n]?.own ?? still);
          expect(Math.abs(e.place.x + now.x - (e.was.x + then.x))).toBeLessThanOrEqual(0.5);
          expect(Math.abs(e.place.y + now.y - (e.was.y + then.y))).toBeLessThanOrEqual(0.5);
        });
      }),
    );
  });
});
