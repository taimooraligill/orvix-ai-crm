import { CITATION_HANDLE_SOURCE } from "@orvix-ai-crm/contracts/values";

/**
 * A safe Markdown subset for assistant text (ADR-0018 U3): paragraphs, bulleted and numbered
 * lists, bold, italic and `[[cN]]` citation markers. Nothing else becomes markup: links and images
 * keep only their text (retrieved text could carry links; there are no outbound links in answers),
 * headings become bold paragraphs, code and HTML stay plain text (React escapes it). An unclosed
 * marker stays literal text, so a half-streamed `**bold` never flashes as markup. Pure: it never
 * adds characters, it only drops syntax.
 */

export type Inline =
  | { kind: "text"; text: string }
  | { kind: "strong"; children: Inline[] }
  | { kind: "em"; children: Inline[] }
  | { kind: "cite"; handle: string }
  | { kind: "break" };

export type Block =
  | { kind: "paragraph"; inline: Inline[] }
  | { kind: "list"; ordered: boolean; start: number; items: Inline[][] };

const BULLET = /^\s{0,3}[-*+]\s+(.*)$/;
const ORDERED = /^\s{0,3}(\d{1,3})[.)]\s+(.*)$/;
const HEADING = /^\s{0,3}#{1,6}\s+(.*?)\s*#*\s*$/;
const CITE = new RegExp(`^\\[\\[(${CITATION_HANDLE_SOURCE})\\]\\]`);
/** A citation marker cut off at the end of a streaming chunk: `[`, `[[`, `[[c`, `[[c1`, `[[c12]`. */
const PARTIAL_CITE = /\[(?:\[(?:c(?:[1-9]\d{0,2}\]?)?)?)?$/;

export function parseRichText(source: string, options: { streaming?: boolean } = {}): Block[] {
  let text = source.replace(/\r\n?/g, "\n");
  if (options.streaming) text = text.replace(PARTIAL_CITE, "");
  const blocks: Block[] = [];
  let paragraph: string[] = [];
  let list: { ordered: boolean; start: number; items: string[] } | null = null;

  const flushParagraph = () => {
    if (paragraph.length > 0) {
      blocks.push({ kind: "paragraph", inline: inlineLines(paragraph) });
      paragraph = [];
    }
  };
  const flushList = () => {
    if (list !== null) {
      blocks.push({
        kind: "list",
        ordered: list.ordered,
        start: list.start,
        items: list.items.map((item) => parseInline(item)),
      });
      list = null;
    }
  };

  for (const line of text.split("\n")) {
    if (line.trim() === "") {
      flushParagraph();
      flushList();
      continue;
    }
    const bullet = BULLET.exec(line);
    const ordered = bullet ? null : ORDERED.exec(line);
    if (bullet || ordered) {
      flushParagraph();
      const isOrdered = ordered !== null;
      const body = (bullet?.[1] ?? ordered?.[2] ?? "").trim();
      if (list === null || list.ordered !== isOrdered) {
        flushList();
        list = { ordered: isOrdered, start: isOrdered ? Number(ordered?.[1]) : 1, items: [] };
      }
      list.items.push(body);
      continue;
    }
    flushList();
    const heading = HEADING.exec(line);
    if (heading) {
      flushParagraph();
      const body = heading[1] ?? "";
      if (body !== "") {
        blocks.push({
          kind: "paragraph",
          inline: [{ kind: "strong", children: parseInline(body) }],
        });
      }
      continue;
    }
    paragraph.push(line.trim());
  }
  flushParagraph();
  flushList();
  return blocks;
}

function inlineLines(lines: readonly string[]): Inline[] {
  const out: Inline[] = [];
  lines.forEach((line, i) => {
    if (i > 0) out.push({ kind: "break" });
    out.push(...parseInline(line));
  });
  return out;
}

/** Inline syntax: escapes, citations, links/images (text only), code (plain), bold, italic. */
export function parseInline(source: string): Inline[] {
  const out: Inline[] = [];
  let buffer = "";
  const pushText = (s: string) => {
    buffer += s;
  };
  const flush = () => {
    if (buffer !== "") {
      const last = out.at(-1);
      if (last?.kind === "text") last.text += buffer;
      else out.push({ kind: "text", text: buffer });
      buffer = "";
    }
  };

  let i = 0;
  while (i < source.length) {
    const rest = source.slice(i);
    const ch = source[i] as string;

    if (ch === "\\" && i + 1 < source.length && /[\\*_[\]`!()#-]/.test(source[i + 1] as string)) {
      pushText(source[i + 1] as string);
      i += 2;
      continue;
    }

    const cite = CITE.exec(rest);
    if (cite) {
      flush();
      out.push({ kind: "cite", handle: cite[1] as string });
      i += cite[0].length;
      continue;
    }

    // `![alt](url)` and `[text](url)`: keep the text, drop the target.
    const link = /^(!?)\[([^\]\n]*)\]\(([^)\s]*)(?:\s+"[^"]*")?\)/.exec(rest);
    if (link) {
      const label = link[2] ?? "";
      if (label !== "") {
        flush();
        out.push(...parseInline(label));
      }
      i += link[0].length;
      continue;
    }

    // Inline code: the backticks go, the content stays plain.
    if (ch === "`") {
      const close = source.indexOf("`", i + 1);
      if (close > i + 1) {
        pushText(source.slice(i + 1, close));
        i = close + 1;
        continue;
      }
    }

    if ((ch === "*" || ch === "_") && source[i + 1] === ch) {
      const marker = ch + ch;
      const close = findClose(source, i + 2, marker);
      if (close !== -1 && canOpen(source, i, 2) && canClose(source, close)) {
        flush();
        out.push({ kind: "strong", children: parseInline(source.slice(i + 2, close)) });
        i = close + 2;
        continue;
      }
    } else if (ch === "*" || ch === "_") {
      const close = findClose(source, i + 1, ch);
      if (close !== -1 && canOpen(source, i, 1) && canClose(source, close)) {
        flush();
        out.push({ kind: "em", children: parseInline(source.slice(i + 1, close)) });
        i = close + 1;
        continue;
      }
    }

    pushText(ch);
    i += 1;
  }
  flush();
  return out;
}

/** The next closing marker that isn't escaped or part of a longer run; -1 if none. */
function findClose(source: string, from: number, marker: string): number {
  let at = from;
  while (at < source.length) {
    const found = source.indexOf(marker, at);
    if (found === -1) return -1;
    const escaped = source[found - 1] === "\\";
    const longer =
      marker.length === 1 &&
      (source[found + 1] === marker || (found > 0 && source[found - 1] === marker));
    if (!escaped && !longer && found > from) return found;
    at = found + marker.length;
  }
  return -1;
}

/** An opening marker must be followed by non-space; `_` mustn't sit inside a word (snake_case). */
function canOpen(source: string, at: number, length: number): boolean {
  const next = source[at + length];
  if (next === undefined || /\s/.test(next)) return false;
  if (source[at] === "_" && at > 0 && /[\p{L}\p{N}]/u.test(source[at - 1] as string)) return false;
  return true;
}

/** A closing marker must follow non-space. */
function canClose(source: string, at: number): boolean {
  const previous = source[at - 1];
  return previous !== undefined && !/\s/.test(previous);
}

// ── Helpers for chips and announcements ──

/** Citation handles in order of first appearance (chip numbers follow this order). */
export function citationOrder(blocks: readonly Block[]): string[] {
  const seen: string[] = [];
  const visit = (nodes: readonly Inline[]) => {
    for (const node of nodes) {
      if (node.kind === "cite" && !seen.includes(node.handle)) seen.push(node.handle);
      if (node.kind === "strong" || node.kind === "em") visit(node.children);
    }
  };
  for (const block of blocks) {
    if (block.kind === "paragraph") visit(block.inline);
    else for (const item of block.items) visit(item);
  }
  return seen;
}

/** Plain text for a screen-reader announcement: syntax gone, chips read as "(source N)". */
export function plainText(
  blocks: readonly Block[],
  numberOf: (handle: string) => number | undefined,
): string {
  const inline = (nodes: readonly Inline[]): string =>
    nodes
      .map((node) => {
        switch (node.kind) {
          case "text":
            return node.text;
          case "break":
            return " ";
          case "cite": {
            const n = numberOf(node.handle);
            return n === undefined ? "" : ` (source ${n})`;
          }
          default:
            return inline(node.children);
        }
      })
      .join("");
  // List items are read as sentences: a full stop between them unless one already ends one.
  const sentence = (text: string) => (/[.!?…:;]\s*$/.test(text) ? text.trimEnd() : `${text}.`);
  return blocks
    .map((block) =>
      block.kind === "paragraph"
        ? inline(block.inline)
        : block.items
            .map((item, i, all) => {
              const text = inline(item).trim();
              return i === all.length - 1 ? text : sentence(text);
            })
            .join(" "),
    )
    .join(" ")
    .replace(/\s+/g, " ")
    .replace(/\s+([.,;:!?])/g, "$1")
    .trim();
}
