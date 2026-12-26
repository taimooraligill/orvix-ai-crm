import type { ChunkPreview } from "@orvix-ai-crm/contracts";
import { isTitleLine } from "../knowledge/text";
import { codePoints } from "../shell/text-rules";

/**
 * The mock's preview chunker (ADR-0015 "Revision 1.10", full scope 2026-12-25; ADR-0020 A14). The
 * real, markdown-aware one (about 400 tokens with 15 % overlap) arrives in 3.2; this one shows a
 * document's sections with their heading paths and never loses text:
 *
 * - The title line is skipped only when it reads `# <title>` (A1); the title roots every path.
 * - Outside fenced code (```` ``` ```` or `~~~`), a `## ` heading, or a later `# ` heading, with
 *   text after the marker starts a section (`[title, heading]`); a heading with nothing under it is
 *   a chunk of its own; a heading whose text is blank once cleaned stays body text.
 * - Heading paths are cleaned for `ChunkPreview` (controls become spaces, bidi characters go, cut
 *   at 80 code points); the chunk keeps the text as written.
 * - A section over 4,000 code points is windowed at blank lines, then line breaks, then cut hard
 *   on a code point; over 500 sections, neighbours are packed together.
 *
 * Seed documents give exactly their seed chunks (`parseSeedDoc`, which stays strict for seed
 * files): a fast-check property in `mocks.test.ts` proves that and that no line goes missing.
 */

export const CHUNK_MAX = 4000;
const PATH_MAX = 80;
const MAX_CHUNKS = 500;

export interface PreviewSection {
  headingPath: string[];
  content: string;
}

const FENCE = /^ {0,3}(`{3,}|~{3,})/;

/** A heading-path entry `ChunkPreview` accepts, or `""`. */
function pathEntry(text: string): string {
  const clean = text
    .replace(/\p{Cc}/gu, " ")
    .replace(/[‪-‮⁦-⁩]/gu, "")
    .trim();
  return Array.from(clean).slice(0, PATH_MAX).join("").trim();
}

/** `## Heading` or `# Heading` (the line as written, and its text), when it starts a section. */
function headingOf(line: string): { line: string; text: string } | undefined {
  const marker = line.startsWith("## ") ? 3 : line.startsWith("# ") ? 2 : 0;
  if (marker === 0) return undefined;
  const text = line.slice(marker).trim();
  return text !== "" && pathEntry(text) !== "" ? { line: line.trimEnd(), text } : undefined;
}

export function previewSections(title: string, content: string): PreviewSection[] {
  const root = pathEntry(title) || "Document";
  let lines = content.replaceAll("\r\n", "\n").split("\n");
  if (isTitleLine((lines[0] ?? "").replace(/\r$/, ""), title)) lines = lines.slice(1);

  const sections: PreviewSection[] = [];
  let heading: { line: string; text: string } | null = null;
  let buffer: string[] = [];
  let fence: { char: string; length: number } | null = null;
  const flush = () => {
    const text = buffer.join("\n").trim();
    if (heading === null) {
      if (text !== "") sections.push({ headingPath: [root], content: text });
    } else {
      sections.push({
        headingPath: [root, pathEntry(heading.text)],
        content: text === "" ? heading.line : `${heading.line}\n\n${text}`,
      });
    }
    buffer = [];
  };
  for (const line of lines) {
    const opening = FENCE.exec(line);
    if (fence !== null) {
      const closes =
        opening !== null &&
        opening[1]?.[0] === fence.char &&
        (opening[1]?.length ?? 0) >= fence.length &&
        line.trim() === opening[1]?.trim();
      if (closes) fence = null;
      buffer.push(line);
      continue;
    }
    if (opening !== null) {
      fence = { char: opening[1]?.[0] ?? "`", length: opening[1]?.length ?? 3 };
      buffer.push(line);
      continue;
    }
    const next = headingOf(line);
    if (next) {
      flush();
      heading = next;
    } else {
      buffer.push(line);
    }
  }
  flush();

  const windowed = sections.flatMap((section) =>
    windows(section.content).map((part) => ({ headingPath: section.headingPath, content: part })),
  );
  return windowed.length > MAX_CHUNKS ? pack(windowed) : windowed;
}

/** Text in pieces of at most `CHUNK_MAX` code points: at blank lines, line breaks, then hard. */
function windows(text: string): string[] {
  if (codePoints(text) <= CHUNK_MAX) return [text];
  return greedy(text.split(/\n[ \t]*\n/), "\n\n", (paragraph) =>
    greedy(paragraph.split("\n"), "\n", hardCut),
  );
}

/** Joins parts with `glue` while they fit; a part that is too big alone is split by `split`. */
function greedy(parts: string[], glue: string, split: (part: string) => string[]): string[] {
  const out: string[] = [];
  let current = "";
  const push = () => {
    if (current !== "") out.push(current);
    current = "";
  };
  for (const part of parts) {
    if (part.trim() === "") continue;
    if (codePoints(part) > CHUNK_MAX) {
      push();
      out.push(...split(part));
      continue;
    }
    const joined = current === "" ? part : `${current}${glue}${part}`;
    if (codePoints(joined) <= CHUNK_MAX) current = joined;
    else {
      push();
      current = part;
    }
  }
  push();
  return out;
}

/** A line over the limit: cut on a code point, at the last space in a window's second half. */
function hardCut(line: string): string[] {
  const chars = Array.from(line);
  const out: string[] = [];
  let at = 0;
  while (at < chars.length) {
    let end = Math.min(at + CHUNK_MAX, chars.length);
    if (end < chars.length) {
      for (let i = end - 1; i > at + CHUNK_MAX / 2; i--) {
        if (chars[i] === " ") {
          end = i + 1;
          break;
        }
      }
    }
    out.push(chars.slice(at, end).join(""));
    at = end;
  }
  return out;
}

/** Over 500 sections: neighbours packed into chunks of at most `CHUNK_MAX` code points. */
function pack(sections: PreviewSection[]): PreviewSection[] {
  const out: PreviewSection[] = [];
  for (const section of sections) {
    const last = out.at(-1);
    const joined = last ? `${last.content}\n\n${section.content}` : "";
    if (last && codePoints(joined) <= CHUNK_MAX) last.content = joined;
    else out.push({ headingPath: section.headingPath, content: section.content });
  }
  return out;
}

/** The preview chunks for a document (random IDs; a rough token estimate, about 4 characters). */
export function previewChunks(title: string, content: string): ChunkPreview[] {
  return previewSections(title, content).map((section, ordinal) => ({
    id: crypto.randomUUID(),
    ordinal,
    headingPath: section.headingPath,
    content: section.content,
    tokenCount: Math.min(2000, Math.ceil(section.content.length / 4)),
  }));
}
