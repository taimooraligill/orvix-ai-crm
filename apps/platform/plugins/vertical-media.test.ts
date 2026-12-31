import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it, onTestFinished } from "vitest";
import { HASHED_MEDIA, mediaProblems, mediaSets, scanMediaDir } from "./vertical-media.ts";
import { VERTICAL_PACKAGES } from "./vertical-seed.ts";

/** `/media/<key>/` serving and its cache rules (PLAN 1.6, ADR-0017 U4 with the owner's condition). */

describe("vertical media", () => {
  it("serves every real-estate clip and poster, all content-hashed, and no manifest", () => {
    const [set] = mediaSets(VERTICAL_PACKAGES);
    expect(set?.key).toBe("real-estate");
    expect(set?.problems).toEqual([]);
    expect(set?.files.length).toBe(6);
    expect(set?.files.filter((f) => f.endsWith(".mp4")).length).toBe(2);
    expect(set?.files.every((f) => HASHED_MEDIA.test(f))).toBe(true);
    expect(set?.files.some((f) => f.endsWith(".json"))).toBe(false);
    expect(mediaProblems(mediaSets(VERTICAL_PACKAGES))).toBeUndefined();
  });

  it("matches the fixtures' clip URLs (the catalog points at /media/<key>/<file>)", () => {
    const [set] = mediaSets(VERTICAL_PACKAGES);
    const catalog = readFileSync(path.join(set?.dir ?? "", "..", "seed", "catalog.json"), "utf8");
    const urls = [...catalog.matchAll(/"\/media\/real-estate\/([^"]+)"/g)].map((m) => m[1]);
    expect(urls.length).toBeGreaterThan(0);
    for (const file of urls) expect(set?.files).toContain(file);
  });

  it("rejects an unhashed name, naming the file (the build fails on it)", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "orvix-media-"));
    onTestFinished(() => rmSync(dir, { recursive: true }));
    writeFileSync(path.join(dir, "farmhouse-tour.mp4"), "x");
    writeFileSync(path.join(dir, "farmhouse-tour-0123456789.mp4"), "x");
    writeFileSync(path.join(dir, "credits.json"), "{}");
    const scan = scanMediaDir(dir);
    expect(scan).toEqual({
      files: ["farmhouse-tour-0123456789.mp4"],
      problems: ["farmhouse-tour.mp4"],
    });
    const message = mediaProblems([{ key: "demo", dir, ...scan }]);
    expect(message).toContain("verticals/demo/media/farmhouse-tour.mp4");
    expect(message).toContain("immutable");
    for (const bad of [
      "tour-0123456789.MP4",
      "tour-012345678.mp4",
      "tour-0123456789.svg",
      "../x-0123456789.mp4",
    ])
      expect(HASHED_MEDIA.test(bad), bad).toBe(false);
  });
});

/** Parses `_headers`: pattern lines, then indented `Name: value` lines (ledger row, 2026-12-09). */
function parseHeaders(text: string): { pattern: string; headers: [string, string][] }[] {
  const rules: { pattern: string; headers: [string, string][] }[] = [];
  for (const line of text.split("\n")) {
    if (line.trim() === "" || line.trimStart().startsWith("#")) continue;
    if (!/^\s/.test(line)) {
      rules.push({ pattern: line.trim(), headers: [] });
      continue;
    }
    const m = /^\s+([^:]+):\s*(.*)$/.exec(line);
    if (!m || rules.length === 0) throw new Error(`Unparsable _headers line: ${line}`);
    rules.at(-1)?.headers.push([(m[1] as string).trim(), (m[2] as string).trim()]);
  }
  return rules;
}

const toRegex = (pattern: string) =>
  new RegExp(`^${pattern.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*")}$`);

describe("public/_headers (Workers Static Assets)", () => {
  const text = readFileSync(new URL("../public/_headers", import.meta.url), "utf8");
  const rules = parseHeaders(text);

  it("stays within Cloudflare's limits: ≤ 100 rules, ≤ 2,000 characters per line", () => {
    expect(rules.length).toBeGreaterThan(0);
    expect(rules.length).toBeLessThanOrEqual(100);
    for (const line of text.split("\n")) expect(line.length).toBeLessThanOrEqual(2000);
  });

  it("caches only the hashed folders as immutable, with no overlapping Cache-Control rule", () => {
    const cache = rules.filter((r) => r.headers.some(([n]) => n.toLowerCase() === "cache-control"));
    expect(cache.map((r) => r.pattern).sort()).toEqual(["/assets/*", "/media/*"]);
    for (const r of cache)
      expect(r.headers).toEqual([["Cache-Control", "public, max-age=31536000, immutable"]]);
    // Overlapping rules would comma-join Cache-Control silently (ledger).
    for (const a of cache)
      for (const b of cache)
        if (a !== b) expect(toRegex(a.pattern).test(b.pattern.replace("*", "x"))).toBe(false);
    // The HTML shell, the service worker and the licences keep the default (revalidate).
    for (const path of ["/", "/index.html", "/app/pipeline", "/fonts/OFL-Inter.txt"])
      expect(
        cache.some((r) => toRegex(r.pattern).test(path)),
        path,
      ).toBe(false);
  });
});
