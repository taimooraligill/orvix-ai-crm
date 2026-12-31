import { describe, expect, it } from "vitest";
import { type Approved, judge, matches, maybeAlike, parseApproved, type Result } from "./verdict";

const COMMIT = "a".repeat(40);
const approved = (lists: Partial<Approved> = {}): Approved => ({
  commit: COMMIT,
  changed: [],
  new: [],
  gone: [],
  ...lists,
});
const result = (id: string, rest: Partial<Result> = {}): Result => ({
  id,
  status: "same",
  difference: null,
  redrawn: null,
  stuck: [],
  problems: [],
  ms: 1,
  ...rest,
});
const word = { strong: 812, faint: 903 };
const reason = "the owner asked for it";
const [ERROR, WEEK] = ["catalog/error@390-dark", "calendar/week@1440-dark"] as const;
const both = { before: [ERROR, WEEK], after: [ERROR, WEEK] };

describe("the verdict", () => {
  it("has nothing to say when every picture is the same", () => {
    const { problems, counts } = judge([result(ERROR), result(WEEK)], approved(), both);
    expect(problems).toEqual([]);
    expect(counts).toEqual({ same: 2, changed: 0, new: 0, failed: 0 });
  });

  it("reports a change nobody listed, and accepts a listed one", () => {
    const results = [result(ERROR, { status: "changed", difference: word }), result(WEEK)];
    expect(judge(results, approved(), both).problems).toEqual([
      `${ERROR}: changed, not listed (812 px at 0.1, 903 px at 0.01)`,
    ]);
    const listed = approved({ changed: [{ pictures: "catalog/error@*", reason }] });
    expect(judge(results, listed, both).problems).toEqual([]);
  });

  it("reports a listed change that didn't happen", () => {
    const listed = approved({ changed: [{ pictures: WEEK, reason }] });
    expect(judge([result(WEEK)], listed, both).problems).toEqual([
      `${WEEK}: listed as changed, but it's the same`,
    ]);
  });

  it("reports states that came or went unless they're listed", () => {
    const ids = { before: [ERROR, WEEK], after: [WEEK, "catalog/new-one@390-dark"] };
    const results = [result(WEEK), result("catalog/new-one@390-dark", { status: "new" })];
    expect(judge(results, approved(), ids).problems).toEqual([
      "catalog/new-one@390-dark: new, not listed",
      `${ERROR}: gone, not listed`,
    ]);
    const listed = approved({
      new: [{ pictures: "catalog/new-one@*", reason }],
      gone: [{ pictures: "catalog/error@*", reason }],
    });
    expect(judge(results, listed, ids).problems).toEqual([]);
  });

  it("reports lines that name no picture, or the wrong list", () => {
    const listed = approved({
      changed: [{ pictures: "catalog/eror@*", reason }],
      new: [{ pictures: WEEK, reason }],
      gone: [{ pictures: ERROR, reason }],
    });
    expect(judge([result(ERROR), result(WEEK)], listed, both).problems).toEqual([
      "catalog/eror@*: listed as changed, but no picture",
      `${WEEK}: listed as new, but it isn't`,
      `${ERROR}: listed as gone, but it's there`,
    ]);
  });

  it("judges one machine's share without the others' pictures", () => {
    const listed = approved({ changed: [{ pictures: ERROR, reason }] });
    expect(judge([result(WEEK)], listed, both).problems).toEqual([]);
  });

  it("prints every redraw and every stuck try, and fails for neither", () => {
    const results = [
      result(ERROR, { redrawn: { strong: 0, faint: 52 } }),
      result(WEEK, { stuck: ["no picture in 40 s"] }),
    ];
    const { problems, notes } = judge(results, approved(), both);
    expect(problems).toEqual([]);
    expect(notes).toEqual([
      `${ERROR}: drawn again (0 px at 0.1, 52 px at 0.01); it didn't come back`,
      `${WEEK}: got stuck and was tried again (no picture in 40 s)`,
    ]);
  });

  it("fails for a picture that couldn't be drawn and for what was wrong on a page", () => {
    const results = [
      result(ERROR, { status: "failed" }),
      result(WEEK, { problems: ["asked for a real photo"] }),
    ];
    expect(judge(results, approved(), both).problems).toEqual([
      `${ERROR}: couldn't be drawn`,
      `${WEEK}: asked for a real photo`,
    ]);
  });
});

describe("approved.json", () => {
  const good = { commit: COMMIT, changed: [{ pictures: "a/b@*", reason }], new: [], gone: [] };

  it("reads a whole one", () => {
    expect(parseApproved(good)).toEqual(good);
  });

  it.each([
    ["a short commit", { ...good, commit: "abc1234" }, /full commit ID/],
    ["a list that's missing", { ...good, gone: undefined }, /`gone` must be a list/],
    ["a line without a reason", { ...good, changed: [{ pictures: "a/b@*" }] }, /needs a reason/],
    ["a line without a picture", { ...good, new: [{ reason }] }, /names its `pictures`/],
    ["a list it doesn't know", { ...good, chnaged: [] }, /no list called `chnaged`/],
  ])("refuses %s", (_, json, says) => {
    expect(() => parseApproved(json)).toThrow(says);
  });

  it("takes only `*` as a pattern", () => {
    expect(matches("chat/approval+drawer@*", "chat/approval+drawer@390-dark")).toBe(true);
    expect(matches("chat/approval@*", "chat/approval+drawer@390-dark")).toBe(false);
    expect(matches("chat/.*", "chat/approval@390-dark")).toBe(false);
  });
});

it("names states that may look the same everywhere, not only at one size", () => {
  const sizes = new Map([
    ["pipeline/drawer@390-dark", 40_000],
    ["pipeline/drawer@1440-dark", 90_000],
    // Drawn again, an icon's edge comes out a little lighter: still the same picture.
    ["pipeline/drawer-source@1440-dark", 91_096],
    ["pipeline/drawer-source@390-dark", 40_000],
    ["pipeline/drawer-long@390-dark", 40_000],
    ["pipeline/drawer-long@1440-dark", 96_000],
    ["pipeline/drawer-phone@390-dark", 40_000],
  ]);
  expect(maybeAlike(sizes)).toEqual([
    ["pipeline/drawer", "pipeline/drawer-source", ["390-dark", "1440-dark"]],
  ]);
});
