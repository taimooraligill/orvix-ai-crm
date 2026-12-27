import fc from "fast-check";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CITATION_HANDLE_SOURCE,
  citationMarker,
  citationMarkers,
  ERROR_CODES,
  ERROR_STATUS,
  ERROR_TITLE,
  isRealtimeEventType,
  problemTypePath,
  REALTIME_EVENT_TYPES,
  TOOL_APPROVAL,
  TOOL_NAMES,
  utf8ByteLength,
} from "./values";

type Encoder = { encode(text: string): Uint8Array };
const { TextEncoder } = globalThis as unknown as { TextEncoder: new () => Encoder };

describe("values.ts stays Zod-free (U2)", () => {
  afterEach(() => {
    vi.doUnmock("zod");
    vi.resetModules();
  });

  it("loads with `zod` unavailable", async () => {
    vi.resetModules();
    vi.doMock("zod", () => {
      throw new Error("values.ts must not import zod");
    });
    const values = await import("./values");
    expect(values.LEAD_STAGES).toEqual(["new", "qualified", "booked", "won", "lost"]);
  });

  it("control: a module that imports zod fails to load under the same mock", async () => {
    vi.resetModules();
    vi.doMock("zod", () => {
      throw new Error("values.ts must not import zod");
    });
    await expect(import("./enums")).rejects.toThrow();
  });
});

describe("error codes", () => {
  it("map every code to exactly one status and title", () => {
    expect(Object.keys(ERROR_STATUS).sort()).toEqual([...ERROR_CODES].sort());
    expect(Object.keys(ERROR_TITLE).sort()).toEqual([...ERROR_CODES].sort());
    for (const code of ERROR_CODES) {
      expect(ERROR_STATUS[code]).toBeGreaterThanOrEqual(400);
      expect(ERROR_STATUS[code]).toBeLessThan(600);
    }
  });

  it("build problem type paths in kebab case", () => {
    expect(problemTypePath("SLOT_TAKEN")).toBe("/problems/slot-taken");
    expect(problemTypePath("NOT_FOUND")).toBe("/problems/not-found");
    const paths = ERROR_CODES.map(problemTypePath);
    expect(new Set(paths).size).toBe(paths.length);
    for (const path of paths) expect(path).toMatch(/^\/problems\/[a-z]+(?:-[a-z]+)*$/);
  });
});

describe("tools", () => {
  it("need approval for exactly the three writes (U6)", () => {
    expect(Object.keys(TOOL_APPROVAL).sort()).toEqual([...TOOL_NAMES].sort());
    const writes = TOOL_NAMES.filter((name) => TOOL_APPROVAL[name] === "user");
    expect(writes).toEqual(["book_appointment", "reschedule_booking", "cancel_booking"]);
  });
});

describe("citation markers (U5)", () => {
  it("find every [[cN]] marker, ignoring look-alikes", () => {
    const text = "Garden [[c3]] and kitchen [[c12]]; not [[c0]], [[c1000]], [c4] or [[C5]].";
    expect([...text.matchAll(citationMarkers())].map((match) => match[1])).toEqual(["c3", "c12"]);
  });

  it("return a fresh RegExp each call (no shared lastIndex)", () => {
    const first = citationMarkers();
    first.exec("[[c1]]");
    expect(first.lastIndex).toBeGreaterThan(0);
    expect(citationMarkers().lastIndex).toBe(0);
  });

  it("round-trip every valid handle", () => {
    const handle = fc.integer({ min: 1, max: 999 }).map((n) => `c${n}`);
    fc.assert(
      fc.property(handle, (h) => {
        expect(new RegExp(`^${CITATION_HANDLE_SOURCE}$`).test(h)).toBe(true);
        expect([...`x ${citationMarker(h)} y`.matchAll(citationMarkers())][0]?.[1]).toBe(h);
      }),
    );
  });
});

describe("realtime", () => {
  it("narrows known event types and refuses unknown ones", () => {
    for (const type of REALTIME_EVENT_TYPES) expect(isRealtimeEventType(type)).toBe(true);
    expect(isRealtimeEventType("lead.deleted")).toBe(false);
    expect(isRealtimeEventType(undefined)).toBe(false);
  });

  it("knows `availability.changed`, the agent's hours or exceptions (1.11b, ADR-0021 D4)", () => {
    expect(isRealtimeEventType("availability.changed")).toBe(true);
  });
});

describe("utf8ByteLength", () => {
  const encoder = new TextEncoder();

  it("matches TextEncoder for any string, including lone surrogates", () => {
    fc.assert(
      fc.property(fc.string({ unit: "binary", maxLength: 200 }), (text) => {
        expect(utf8ByteLength(text)).toBe(encoder.encode(text).length);
      }),
      { numRuns: 500 },
    );
    for (const text of ["", "a", "é", "€", "😀", "\uD800", "\uDC00x", "a\uD83D"]) {
      expect(utf8ByteLength(text)).toBe(encoder.encode(text).length);
    }
  });
});
