import { describe, expect, it } from "vitest";
import { INSIGHTS_SCENARIOS } from "../../mocks/insights";
import { CHAT_SCENARIOS, DOCS_SCENARIOS, LIVE_SCENARIOS } from "../../mocks/store";
import routeTree from "../../routeTree.gen.ts?raw";
import { CALENDAR_STATES } from "../calendar/states";
import { CATALOG_STATES } from "../catalog/states";
import { CHAT_STATES } from "../chat/states";
import { INSIGHTS_STATES } from "../insights/states";
import { KNOWLEDGE_STATES } from "../knowledge/states";
import { PIPELINE_STATES } from "../pipeline/states";
import {
  ENTRIES,
  entryFor,
  GALLERY,
  looksOf,
  type PageId,
  pictureAddresses,
  resolveAddress,
} from "./index";

/** The gallery is complete, and each address opens its own entry (ADR-0023). */

const LISTS = import.meta.glob<string>("./*.ts", { query: "?raw", import: "default", eager: true });
const AREAS = Object.keys(import.meta.glob("../*/states.ts")).map((file) =>
  file.slice(3, -"/states.ts".length),
);
const statesOf = (id: PageId) =>
  GALLERY.find((group) => group.id === id)?.entries.filter((one) => one.kind === "state") ?? [];

describe("the gallery is complete", () => {
  it("has the expected number of entries; change it with the list", () => {
    const counts = Object.fromEntries(
      GALLERY.map((group) => [group.id, statesOf(group.id).length]),
    );
    expect(counts).toEqual({
      landing: 3,
      chat: 19,
      frame: 5,
      pipeline: 26,
      catalog: 30,
      knowledge: 42,
      calendar: 80,
      insights: 25,
      "client-site": 3,
      errors: 5,
      design: 3,
    });
    expect(ENTRIES.filter((one) => one.kind === "live")).toHaveLength(12);
    expect(ENTRIES.filter((one) => one.kind === "scene")).toHaveLength(19);
  });

  it("each area's states are the gallery's, in its order", () => {
    const areas = {
      chat: CHAT_STATES,
      pipeline: PIPELINE_STATES,
      catalog: CATALOG_STATES,
      knowledge: KNOWLEDGE_STATES,
      calendar: CALENDAR_STATES,
      insights: INSIGHTS_STATES,
    };
    for (const [id, list] of Object.entries(areas)) {
      expect(statesOf(id as PageId).map((one) => one.id)).toEqual(list.map((state) => state.id));
    }
  });

  it("every folder with states is in the gallery", () => {
    const shown: Record<string, readonly PageId[]> = { app: ["landing", "frame", "errors"] };
    expect(AREAS.length).toBeGreaterThan(7);
    for (const folder of AREAS) {
      for (const id of shown[folder] ?? [folder as PageId]) {
        expect(statesOf(id).length, folder).toBeGreaterThan(0);
      }
    }
  });

  it("every route has its live page", () => {
    const block = /interface FileRoutesByTo \{([\s\S]*?)\}/.exec(routeTree)?.[1] ?? "";
    // `/app` only forwards to the pipeline.
    const routes = [...block.matchAll(/"([^"]+)":/g)].map((m) => m[1]).filter((r) => r !== "/app");
    expect(routes.length).toBeGreaterThan(5);
    const live = ENTRIES.filter((one) => one.kind === "live").map((one) => one.address);
    for (const route of routes) expect(live).toContain(route);
  });

  it("every scene of the mock API is listed", () => {
    const listed = (name: string) =>
      ENTRIES.filter((one) => one.kind === "scene")
        .map((one) => new URL(one.address, "http://x.invalid").searchParams.get(name))
        .filter((value) => value !== null)
        .sort();
    expect(listed("chat")).toEqual([...CHAT_SCENARIOS].sort());
    expect(listed("live")).toEqual([...LIVE_SCENARIOS].sort());
    expect(listed("docs")).toEqual([...DOCS_SCENARIOS].sort());
    expect(listed("insights")).toEqual([...INSIGHTS_SCENARIOS].sort());
  });
});

describe("addresses", () => {
  const looks = ENTRIES.flatMap((one) => looksOf(one).map((look) => ({ one, ...look })));

  it("no address and no key appears twice", () => {
    const addresses = looks.map((look) => look.address);
    expect(addresses.filter((a, i) => addresses.indexOf(a) !== i)).toEqual([]);
    const keys = ENTRIES.map((one) => one.key);
    expect(keys.filter((k, i) => keys.indexOf(k) !== i)).toEqual([]);
  });

  it("each one opens its own entry, in a picture too", () => {
    for (const { one, address } of looks) expect(entryFor(address)?.key, address).toBe(one.key);
    for (const one of ENTRIES) {
      for (const address of pictureAddresses(one)) {
        const at = resolveAddress(address);
        if (at.kind !== "entry") throw new Error(address);
        expect(at.entry.key).toBe(one.key);
        if (one.kind === "state") expect(at.look.bar, address).toBe(false);
      }
    }
    expect(ENTRIES.filter((one) => one.kind === "scene").flatMap(pictureAddresses)).toEqual([]);
  });

  it("the gallery and each of its pages open", () => {
    expect(resolveAddress("/__preview/")).toEqual({ kind: "gallery", page: null });
    for (const page of GALLERY) {
      expect(resolveAddress(`/__preview/${page.id}`)).toEqual({ kind: "gallery", page });
    }
  });

  it("anything else is unknown, a misspelt switch too", () => {
    for (const address of [
      "/__preview/nope",
      "/__preview/nope/idle",
      "/__preview/chat/nope",
      "/__preview/chat/idle/more",
      "/__preview/chat/idle?host=side",
      "/__preview/chat/idle?variant=tool",
      "/__preview/pipeline/board?host=hero",
      "/__preview/pipeline/board?bar=of",
      "/__preview/pipeline/board?dir=left",
      "/__preview/insights/week?pair=stronger",
      "/?chat=slo",
      "/app/pipeline?chat=slow",
      "/app/pipelines",
    ]) {
      expect(resolveAddress(address).kind, address).toBe("unknown");
    }
  });

  it("reads in plain words, without step numbers", () => {
    for (const one of ENTRIES) {
      expect(one.title, one.key).not.toMatch(/\d\.\d+[a-c]?\b/);
      expect(one.description, one.key).toMatch(/[.!)…]$/);
    }
  });
});

it("the lists import nothing outside their folder, so Playwright's runner can read them", () => {
  const lists = Object.entries(LISTS).filter(([file]) => !file.endsWith(".test.ts"));
  expect(lists.length).toBeGreaterThan(10);
  for (const [file, text] of lists) {
    for (const [, source] of text.matchAll(/from "([^"]+)"/g)) {
      expect(source, file).toMatch(/^\.\/[\w-]+$/);
    }
  }
});
