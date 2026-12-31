import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { NOW } from "./browser";
import { drawingFiles, nameOf } from "./kept";
import { type Entry, fileOf, picturesOf } from "./pictures";

const entry = (key: string, rest: Partial<Entry> = {}): Entry => ({
  key,
  page: key.split("/")[0] ?? "",
  title: key,
  kind: "state",
  sizes: [390, 1440],
  addresses: [`/__preview/${key}?bar=off`],
  ...rest,
});
const ids = (...entries: Entry[]) => picturesOf(entries).map(({ id }) => id);

describe("the list of pictures", () => {
  it("draws a state at both sizes in both themes", () => {
    expect(ids(entry("catalog/error")).sort()).toEqual([
      "catalog/error@1440-dark",
      "catalog/error@1440-light",
      "catalog/error@390-dark",
      "catalog/error@390-light",
    ]);
  });

  it("draws a main page at 768 px too, once", () => {
    const live = entry("insights/live-page", {
      kind: "live",
      addresses: ["/app/insights?bar=off"],
    });
    expect(ids(live).filter((id) => id.includes("@768"))).toEqual(["insights/live-page@768-dark"]);
    expect(ids(entry("insights/week")).some((id) => id.includes("@768"))).toBe(false);
  });

  it("names every look of a state, and leaves the usual one alone", () => {
    const chat = entry("chat/approval", {
      sizes: [390],
      addresses: ["", "&host=drawer", "&variant=long"].map(
        (look) => `/__preview/chat/approval?bar=off${look}`,
      ),
    });
    expect(ids(chat).filter((id) => id.endsWith("dark"))).toEqual([
      "chat/approval@390-dark",
      "chat/approval+drawer@390-dark",
      "chat/approval+long@390-dark",
    ]);
  });

  it("draws two screens of Properties", () => {
    const live = entry("catalog/live-page", { kind: "live", sizes: [390], addresses: ["/a"] });
    expect(ids(live)).toContain("catalog/live-page+second-screen@390-dark");
  });

  it("gives every picture a name and a file of its own", () => {
    const list = ids(entry("a/b"), entry("a/b-c"), entry("a-b/c"));
    expect(new Set(list.map(fileOf)).size).toBe(list.length);
  });
});

describe("the set kept on the laptop", () => {
  const drawn = {
    commit: "c".repeat(40),
    browser: "chromium 1",
    fonts: "inter",
    photos: "stand-ins",
    drawing: drawingFiles(),
  };

  it("is found again as long as nothing changed", () => {
    expect(nameOf({ ...drawn })).toBe(nameOf(drawn));
  });

  it.each([
    ["the approved commit", { commit: "d".repeat(40) }],
    ["the browser", { browser: "chromium 2" }],
    ["the machine's fonts", { fonts: "inter, arial" }],
    ["the photos", { photos: "{}" }],
    ["the drawing script", { drawing: [...drawn.drawing.slice(1), "// changed"] }],
  ])("is drawn again when %s changes", (_, change) => {
    expect(nameOf({ ...drawn, ...change })).not.toBe(nameOf(drawn));
  });
});

it("keeps the browser's clock at the gallery's time", () => {
  const types = join(
    import.meta.dirname,
    "../../apps/platform/src/client/preview/gallery/types.ts",
  );
  expect(readFileSync(types, "utf8")).toContain(`PREVIEW_TIME = "${NOW}"`);
});
