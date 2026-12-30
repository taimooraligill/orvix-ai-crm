import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import routeTreeSource from "../routeTree.gen.ts?raw";
import type { OrvixBrand } from "./brand-types";
import { agencyBrand, brandByKey, term } from "./brands";
import { workspaceCommands } from "./commands";
import { MessageLine, saveMessage } from "./editor-footer";
import { NAV } from "./nav";
import { parseWorkspaceSearch } from "./search";
import { sandboxStatus } from "./session";
import {
  fallbackKeys,
  type KeyLike,
  matchShortcut,
  shortcutKeys,
  shortcutPlatform,
} from "./shortcuts";
import { mayStay } from "./toast-area";

/** The shell's pure parts (ADR-0017): routes ↔ nav, search params, shortcuts, commands, brands. */

const VERTICAL: OrvixBrand = {
  key: "real-estate",
  name: "Demo Realty",
  site: "demo",
  sampleContact: null,
  locale: "en-US",
  dir: "ltr",
  logo: { name: "Demo Realty", mark: "<svg></svg>", wordmark: { lead: "Demo", trail: "Realty" } },
  terminology: {
    lead: { one: "Client", other: "Clients" },
    booking: { one: "Showing", other: "Showings" },
    resource: { one: "Agent", other: "Agents" },
    catalogItem: { one: "Property", other: "Properties" },
  },
  stages: { new: "New", qualified: "Qualified", booked: "Booked", won: "Won", lost: "Lost" },
  chat: {
    disclosure: "AI assistant.",
    suggestions: ["Ask about items"],
    cardSpec: { locale: "en-US", fields: [] },
  },
  qualification: [],
};
const AGENCY: OrvixBrand = {
  ...VERTICAL,
  key: "agency",
  name: "Agency",
  site: null,
  terminology: null,
  stages: null,
  chat: null,
  qualification: null,
};

/** Full paths declared in the generated route tree (`FileRoutesByFullPath`). */
function routePaths(): string[] {
  const block = /interface FileRoutesByFullPath \{([\s\S]*?)\}/.exec(routeTreeSource)?.[1] ?? "";
  return [...block.matchAll(/"([^"]+)":/g)].map((m) => m[1] as string);
}

describe("routes and the nav registry", () => {
  const paths = routePaths();

  it("reads the generated route tree", () => {
    expect(paths).toContain("/");
    expect(paths).toContain("/app");
  });

  it("every nav entry is a route, and every workspace page is in the nav", () => {
    for (const n of NAV) expect(paths, n.to).toContain(n.to);
    const pages = paths.filter((p) => /^\/app\/[^/]+$/.test(p));
    expect(pages.sort()).toEqual(NAV.map((n) => n.to).sort());
  });

  it("a page reads its params through its own parser: the router adds its parent's raw ones (1.11c, C7)", () => {
    const pages = import.meta.glob<string>("../routes/app/*.tsx", {
      query: "?raw",
      import: "default",
      eager: true,
    });
    const read = Object.entries(pages)
      .filter(([, source]) => source.includes("validateSearch:"))
      .map(([file, source]) => [
        file.slice(file.lastIndexOf("/") + 1),
        source.match(/Route\.useSearch\(\)/g)?.length,
        /parse\w+Search\(\{ \.\.\.Route\.useSearch\(\) \}\)/.test(source) ||
          /const raw = Route\.useSearch\(\);\s+const search = useMemo\(\(\) => parse\w+Search\(\{ \.\.\.raw \}\), \[raw\]\);/.test(
            source,
          ),
      ]);
    expect(read).toEqual(
      ["calendar.tsx", "catalog.tsx", "insights.tsx", "knowledge.tsx", "pipeline.tsx"].map((f) => [
        f,
        1,
        true,
      ]),
    );
  });

  it("has no /__preview route (preview pages stay outside the router, ADR-0016 U6)", () => {
    expect(paths.some((p) => p.includes("__preview"))).toBe(false);
  });

  it("puts exactly four destinations in the mobile dock, and unique ids", () => {
    expect(NAV.filter((n) => n.dock).length).toBe(4);
    expect(new Set(NAV.map((n) => n.id)).size).toBe(NAV.length);
  });

  it("labels the catalog with the vertical's term", () => {
    expect(NAV.find((n) => n.id === "catalog")?.label(VERTICAL)).toBe("Properties");
    expect(NAV.find((n) => n.id === "catalog")?.label(AGENCY)).toBe("Catalog");
    expect(NAV.find((n) => n.id === "pipeline")?.description(VERTICAL)).toContain("client");
  });
});

describe("workspace search params", () => {
  it("keeps a known panel and drops anything else", () => {
    expect(parseWorkspaceSearch({ panel: "ai" }, { preview: false })).toEqual({ panel: "ai" });
    expect(parseWorkspaceSearch({ panel: "appearance" }, { preview: false })).toEqual({
      panel: "appearance",
    });
    for (const panel of ["none", "AI", "", 1, null, ["ai"], { ai: true }])
      expect(parseWorkspaceSearch({ panel }, { preview: false })).toEqual({});
  });

  it("accepts preset and dir only in preview builds, and only safe scope keys", () => {
    const raw = { preset: "navy", dir: "rtl", extra: "x" };
    expect(parseWorkspaceSearch(raw, { preview: false })).toEqual({});
    expect(parseWorkspaceSearch(raw, { preview: true })).toEqual({ preset: "navy", dir: "rtl" });
    for (const preset of ['"]{}', "Navy", "a b", "x".repeat(40), "-lead"])
      expect(parseWorkspaceSearch({ preset }, { preview: true })).toEqual({});
    expect(parseWorkspaceSearch({ dir: "ltr" }, { preview: true })).toEqual({});
  });
});

const key = (k: Partial<KeyLike>): KeyLike => ({
  key: "",
  metaKey: false,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  ...k,
});

describe("keyboard shortcuts (D8)", () => {
  it("detects the platform", () => {
    expect(shortcutPlatform({ userAgentData: { platform: "macOS" } })).toBe("mac");
    expect(shortcutPlatform({ platform: "MacIntel" })).toBe("mac");
    expect(shortcutPlatform({ userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)" })).toBe("mac");
    expect(shortcutPlatform({ platform: "Win32" })).toBe("other");
    expect(shortcutPlatform({ platform: "Linux x86_64" })).toBe("other");
    expect(shortcutPlatform({})).toBe("other");
  });

  it("⌘K / ⌘J on macOS; Ctrl+K / Ctrl+J elsewhere", () => {
    expect(matchShortcut(key({ key: "k", metaKey: true }), "mac")).toBe("command");
    expect(matchShortcut(key({ key: "j", metaKey: true }), "mac")).toBe("assistant");
    expect(matchShortcut(key({ key: "k", ctrlKey: true }), "mac")).toBeNull();
    expect(matchShortcut(key({ key: "K", ctrlKey: true }), "other")).toBe("command");
    expect(matchShortcut(key({ key: "j", ctrlKey: true }), "other")).toBe("assistant");
    expect(matchShortcut(key({ key: "k", metaKey: true }), "other")).toBeNull();
  });

  it("Alt+J falls back on Windows and Linux only, matched by the physical key", () => {
    expect(matchShortcut(key({ key: "∆", code: "KeyJ", altKey: true }), "other")).toBe("assistant");
    expect(matchShortcut(key({ key: "∆", code: "KeyJ", altKey: true }), "mac")).toBeNull();
    expect(fallbackKeys("assistant", "other")).toEqual(["Alt", "J"]);
    expect(fallbackKeys("assistant", "mac")).toBeUndefined();
    expect(fallbackKeys("command", "other")).toBeUndefined();
  });

  it("matches non-Latin layouts by code, and ignores Shift, repeats and composition", () => {
    expect(matchShortcut(key({ key: "л", code: "KeyK", ctrlKey: true }), "other")).toBe("command");
    expect(matchShortcut(key({ key: "k", ctrlKey: true, shiftKey: true }), "other")).toBeNull();
    expect(matchShortcut(key({ key: "k", ctrlKey: true, repeat: true }), "other")).toBeNull();
    expect(matchShortcut(key({ key: "k", ctrlKey: true, isComposing: true }), "other")).toBeNull();
    expect(matchShortcut(key({ key: "k" }), "other")).toBeNull();
    expect(matchShortcut(key({ key: "/", ctrlKey: true }), "other")).toBeNull();
  });

  it("shows platform key caps", () => {
    expect(shortcutKeys("command", "mac")).toEqual(["⌘", "K"]);
    expect(shortcutKeys("assistant", "other")).toEqual(["Ctrl", "J"]);
  });
});

describe("command menu entries", () => {
  const base = { brand: VERTICAL, dark: true, hasRail: true, railCollapsed: false } as const;

  it("lists every page first, then the actions, with unique ids", () => {
    const commands = workspaceCommands({ ...base, platform: "other" });
    const go = commands.filter((c) => c.group === "Go to");
    expect(go.map((c) => c.id)).toEqual(NAV.map((n) => `go:${n.id}`));
    expect(go.find((c) => c.id === "go:catalog")?.label).toBe("Properties");
    expect(commands.slice(go.length).every((c) => c.group === "Actions")).toBe(true);
    expect(new Set(commands.map((c) => c.id)).size).toBe(commands.length);
  });

  it("names the mode and rail actions for the current state, and drops the rail on phones", () => {
    const dark = workspaceCommands({ ...base, platform: "mac" });
    expect(dark.find((c) => c.id === "mode")?.label).toBe("Switch to light mode");
    expect(dark.find((c) => c.id === "rail")?.label).toBe("Collapse the sidebar");
    const light = workspaceCommands({ ...base, dark: false, railCollapsed: true, platform: "mac" });
    expect(light.find((c) => c.id === "mode")?.label).toBe("Switch to dark mode");
    expect(light.find((c) => c.id === "rail")?.label).toBe("Expand the sidebar");
    const phone = workspaceCommands({ ...base, hasRail: false, platform: "mac" });
    expect(phone.some((c) => c.id === "rail")).toBe(false);
  });
});

describe("brands", () => {
  it("finds brands by key and requires the agency", () => {
    expect(brandByKey([AGENCY, VERTICAL], "real-estate")).toBe(VERTICAL);
    expect(brandByKey([AGENCY, VERTICAL], "clinic")).toBeUndefined();
    expect(brandByKey([AGENCY], null)).toBeUndefined();
    expect(agencyBrand([VERTICAL, AGENCY])).toBe(AGENCY);
    expect(() => agencyBrand([VERTICAL])).toThrow(/agency/);
  });

  it("picks the plural form the locale needs, with generic nouns for the agency", () => {
    expect(term(VERTICAL, "lead", 1)).toBe("Client");
    expect(term(VERTICAL, "lead", 0)).toBe("Clients");
    expect(term(VERTICAL, "booking")).toBe("Showings");
    expect(term(AGENCY, "catalogItem")).toBe("Catalog");
  });

  it("describes the guest's sandbox", () => {
    const now = Date.parse("2026-12-09T10:00:00Z");
    expect(sandboxStatus(null, false, now)).toBe("Sample data · your own copy");
    expect(sandboxStatus("2026-12-10T09:30:00Z", true, now)).toBe("Your copy · resets in 24 h");
    expect(sandboxStatus("2026-12-09T10:05:00Z", true, now)).toBe("Your copy · resets in 1 h");
  });
});

describe("a toast that is showing keeps its place (1.14a)", () => {
  // Beside an open sheet at 1440 px: the sheet is 464 px wide, the toast stands left of it.
  const toast = { left: 393, right: 809, top: 780, bottom: 841 };
  const column = { left: 265, right: 1425, top: 0, bottom: 900 };

  it("stays when a sheet closes, though the middle is now elsewhere", () => {
    expect(mayStay(toast, null, [])).toBe(true);
  });

  it("moves away from what it may never cover: a sheet, a message box, the dock", () => {
    const sheet = { left: 600, right: 1064, top: 12, bottom: 888 };
    expect(mayStay(toast, null, [sheet])).toBe(false);
    expect(mayStay(toast, null, [{ ...sheet, left: 809 }])).toBe(true);
    expect(mayStay(toast, null, [{ left: 0, right: 390, top: 780, bottom: 841 }])).toBe(true);
    expect(mayStay(toast, null, [{ left: 0, right: 1440, top: 841, bottom: 900 }])).toBe(true);
    expect(mayStay(toast, null, [{ left: 0, right: 1440, top: 840, bottom: 900 }])).toBe(false);
  });

  it("goes with its column when a side panel takes the room it stands in", () => {
    expect(mayStay(toast, column, [])).toBe(true);
    expect(mayStay(toast, { ...column, right: 800 }, [])).toBe(false);
    expect(mayStay(toast, { ...column, left: 400 }, [])).toBe(false);
  });
});

describe("the editors' line after a failed save and a change made elsewhere (1.14a)", () => {
  const failure = "Your changes weren't saved. Try again in a moment.";
  /** What the line says, by the role that announces it. */
  const line = (failed: string | null, changed: boolean) => {
    const message = saveMessage({ failure: failed, changed, what: "property", onReload: () => {} });
    const markup = renderToStaticMarkup(createElement(MessageLine, { message }));
    const said = (role: string) =>
      (markup.match(new RegExp(`role="${role}"[^>]*>(.*?)</div>`))?.[1] ?? "?")
        .replace(/<[^>]+>/g, "|")
        .replace(/\|+/g, "|")
        .replaceAll("&#x27;", "'")
        .replace(/^\||\|$/g, "");
    return { status: said("status"), alert: said("alert") };
  };

  it("says both in one alert, with Reload: a failure never hides the change", () => {
    expect(line(failure, true)).toEqual({
      status: "",
      alert:
        "Your changes weren't saved, and this property changed since you opened it. Reloading drops your edits.|Reload",
    });
  });

  it("says one of them alone, and nothing without either", () => {
    expect(line(failure, false)).toEqual({ status: "", alert: failure });
    expect(line(null, true)).toEqual({
      status: "This property changed since you opened it. Reloading drops your edits.|Reload",
      alert: "",
    });
    expect(line(null, false)).toEqual({ status: "", alert: "" });
  });
});
