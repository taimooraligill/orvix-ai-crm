import { ChunkPreview, DocumentDetail } from "@orvix-ai-crm/contracts";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { isTitleLine } from "../knowledge/text";
import { CHUNK_MAX, previewChunks, previewSections } from "./chunker";
import { MockStore } from "./store";

/**
 * The mock's preview chunker (ADR-0015 "Revision 1.10", full scope; ADR-0020 A14): no text goes
 * missing (every non-blank line appears in a chunk; the chunks' text equals the body's apart from
 * whitespace), every chunk passes `ChunkPreview` and the whole document `DocumentDetail`, and the 8
 * seed documents give exactly their seed chunks.
 */

const strip = (text: string) => text.replace(/\s+/gu, "");

/** The body the chunks cover: the text without its title line (ADR-0020 A1). */
function bodyOf(title: string, content: string): string {
  const lines = content.replaceAll("\r\n", "\n").split("\n");
  return isTitleLine((lines[0] ?? "").replace(/\r$/, ""), title)
    ? lines.slice(1).join("\n")
    : lines.join("\n");
}

function detail(title: string, content: string): unknown {
  const chunks = previewChunks(title, content);
  return {
    id: "3b8f6c2a-1d4e-4f5a-9b6c-7d8e9f0a1b2c",
    origin: "own",
    title,
    sourceType: "upload",
    catalogItemId: null,
    status: "ready",
    chunkCount: chunks.length,
    bytes: new TextEncoder().encode(content).length,
    createdAt: "2026-12-10T15:00:00.000Z",
    updatedAt: "2026-12-10T15:00:00.000Z",
    content,
    chunks,
  };
}

function expectNothingLost(title: string, content: string) {
  const chunks = previewChunks(title, content);
  for (const chunk of chunks) {
    const parsed = ChunkPreview.safeParse(chunk);
    expect(parsed.success, JSON.stringify(chunk).slice(0, 200)).toBe(true);
  }
  expect(DocumentDetail.safeParse(detail(title, content)).success).toBe(true);
  const body = bodyOf(title, content);
  expect(strip(chunks.map((c) => c.content).join(""))).toBe(strip(body));
  const joined = chunks.map((c) => c.content).join("");
  for (const line of body.split("\n")) {
    const trimmed = line.trim();
    if (trimmed === "") continue;
    if (Array.from(trimmed).length <= CHUNK_MAX) {
      expect(
        chunks.some((c) => c.content.includes(trimmed)),
        `missing line: ${JSON.stringify(trimmed.slice(0, 80))}`,
      ).toBe(true);
    } else {
      expect(joined.includes(trimmed)).toBe(true);
    }
  }
}

const words = fc
  .array(
    fc.constantFrom("rent", "deposit", "pets", "keys", "lease", "  ", "é", "😀", "x\ty", "#", "##"),
    {
      minLength: 1,
      maxLength: 8,
    },
  )
  .map((w) => w.join(" "));
const LINES = fc.oneof(
  { weight: 6, arbitrary: words },
  { weight: 2, arbitrary: words.map((w) => `## ${w}`) },
  { weight: 1, arbitrary: words.map((w) => `# ${w}`) },
  { weight: 1, arbitrary: words.map((w) => `### ${w}`) },
  {
    weight: 2,
    arbitrary: fc.constantFrom(
      "",
      "   ",
      "```",
      "```bash",
      "~~~",
      "# a shell comment",
      "## ",
      "##",
      "#",
      "##   spaced heading  ",
      "## \u0007",
      "## tab\there",
      `## ${"h".repeat(100)}`,
      "\t",
    ),
  },
  { weight: 1, arbitrary: fc.constantFrom("w".repeat(4_200), `${"long words ".repeat(500)}end`) },
);
const doc = fc
  .tuple(
    fc.constantFrom(
      "Pet policy",
      "Area guide: around the square",
      "😀 emoji title",
      "t".repeat(120),
    ),
    fc.boolean(),
    fc.array(LINES, { maxLength: 40 }),
    fc.constantFrom("\n", "\r\n"),
  )
  .map(([title, titled, lines, eol]) => ({
    title,
    content: [...(titled ? [`# ${title}`, ""] : []), ...lines].join(eol),
  }))
  .filter(({ content }) => content.trim() !== "");

describe("the preview chunker loses no text", () => {
  it("for any Markdown-like document: every line appears, the text is all there, every chunk is valid", () => {
    fc.assert(
      fc.property(doc, ({ title, content }) => expectNothingLost(title, content)),
      { numRuns: 400 },
    );
  });

  it("shell comments in a code block don't start sections (the old fallback cut at 4,000)", () => {
    const content = `# Setup\n\nRun these:\n\n\`\`\`bash\n# install\nnpm ci\n## not a heading\n\`\`\`\n\n${"Details. ".repeat(700)}\n\n## After\n\nDone.`;
    const paths = previewSections("Setup", content).map((s) => s.headingPath.join(" › "));
    expect(paths.at(-1)).toBe("Setup › After");
    expect(paths.slice(0, -1).every((p) => p === "Setup")).toBe(true);
    expectNothingLost("Setup", content);
  });

  it("keeps a heading with nothing under it as its own chunk", () => {
    expect(previewSections("T", "# T\n\n## Empty\n\n## Full\n\nText")).toEqual([
      { headingPath: ["T", "Empty"], content: "## Empty" },
      { headingPath: ["T", "Full"], content: "## Full\n\nText" },
    ]);
  });

  it("windows a 20 KiB paragraph without breaks, on code points, with one heading path", () => {
    const content = `## Notes\n\n${"😀abc ".repeat(4_000)}`;
    const sections = previewSections("Big", content);
    expect(sections.length).toBeGreaterThan(5);
    expect(new Set(sections.map((s) => s.headingPath.join("›")))).toEqual(new Set(["Big›Notes"]));
    for (const s of sections) expect(Array.from(s.content).length).toBeLessThanOrEqual(CHUNK_MAX);
    expectNothingLost("Big", content);
  });

  it("packs thousands of tiny sections into at most 500 chunks", () => {
    const content = "## a\n".repeat(4_096);
    const chunks = previewChunks("Tiny", content);
    expect(chunks.length).toBeLessThanOrEqual(500);
    expectNothingLost("Tiny", content);
  });

  it("cleans heading paths for the contract and keeps the line as written", () => {
    const [section] = previewSections("T", `## tab\there ${"h".repeat(100)}  \n\nText`);
    expect(section?.headingPath[1]).toBe(`tab here ${"h".repeat(71)}`);
    expect(section?.content.startsWith(`## tab\there ${"h".repeat(100)}\n\n`)).toBe(true);
    expect(previewSections("T", "## \u0007\n\nText")).toEqual([
      { headingPath: ["T"], content: "## \u0007\n\nText" },
    ]);
  });

  it("gives the 8 seed documents exactly their seed chunks (apart from IDs)", () => {
    const store = new MockStore({ now: () => Date.parse("2026-12-10T15:00:00Z") });
    const seeds = [...store.documents.values()];
    expect(seeds).toHaveLength(8);
    for (const seed of seeds) {
      const ours = previewChunks(seed.title, seed.content).map(({ id: _id, ...rest }) => rest);
      const theirs = seed.chunks.map(({ id: _id, ...rest }) => rest);
      expect(ours, seed.title).toEqual(theirs);
    }
  });
});
