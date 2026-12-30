import type { DocumentSummary } from "@orvix-ai-crm/contracts";
import { LIMITS, utf8ByteLength } from "@orvix-ai-crm/contracts/values";
import type { OrvixBrand } from "../shell/brand-types";
import { term } from "../shell/brands";
import { codePoints, textIssue, withoutHiddenCharacters } from "../shell/text-rules";

/**
 * A document's text for the knowledge editor (ADR-0020 D11, A1, A2, A5, A6, A11). Pure, so node
 * property tests pin every rule:
 *
 * - **The title line** is the first line only when it reads `# <title>` (the title trimmed, as
 *   `parseSeedDoc` derives it). The editor shows the title in its own field and keeps that line,
 *   its break and the blank lines after it byte for byte. A title line is never added.
 * - **Line endings:** a textarea's value has line feeds only (WHATWG "newlines normalized"), so the
 *   editor works on that view; joining gives back the original body while the view is unchanged,
 *   and puts CRLF back into an edited body when every break of the original was CRLF. So
 *   `joinDocument(splitDocument(c, t), t, view) === c` for every text.
 */

export interface DocumentParts {
  /** The title line as written, without its line break ("" when the text has none). */
  titleLine: string;
  /** The title line's break and the blank lines after it, byte for byte ("" when none). */
  gap: string;
  /** The body as stored. */
  body: string;
  /** The body as a textarea shows it: line feeds only. */
  view: string;
  /** Every line break in the text is CRLF, and there is at least one. */
  crlf: boolean;
}

/** CRLF and lone CR become LF, as a textarea's value does. */
export const lineFeeds = (text: string): string => text.replace(/\r\n?/g, "\n");

/** `# <title>`, with the title trimmed (A1); `line` has no line break. */
export function isTitleLine(line: string, title: string): boolean {
  return line.startsWith("# ") && line.slice(2).trim() === title;
}

const count = (text: string, pattern: RegExp): number => (text.match(pattern) ?? []).length;

function allCrlf(text: string): boolean {
  const lf = count(text, /\n/g);
  return lf > 0 && count(text, /\r\n/g) === lf && count(text, /\r/g) === lf;
}

/** The first line without its break (a CR before the LF belongs to the break). */
function firstLine(text: string): string {
  const end = text.indexOf("\n");
  const line = end === -1 ? text : text.slice(0, end);
  return line.endsWith("\r") ? line.slice(0, -1) : line;
}

export function splitDocument(content: string, title: string): DocumentParts {
  const crlf = allCrlf(content);
  const line = firstLine(content);
  if (!isTitleLine(line, title)) {
    return { titleLine: "", gap: "", body: content, view: lineFeeds(content), crlf };
  }
  let at = line.length;
  const lineBreak = /^(?:\r\n|\n|\r)/.exec(content.slice(at));
  if (lineBreak) {
    at += lineBreak[0].length;
    for (;;) {
      const blank = /^[ \t]*(?:\r\n|\n|\r)/.exec(content.slice(at));
      if (!blank) break;
      at += blank[0].length;
    }
    if (/^[ \t]*$/.test(content.slice(at))) at = content.length;
  }
  const body = content.slice(at);
  return {
    titleLine: line,
    gap: content.slice(line.length, at),
    body,
    view: lineFeeds(body),
    crlf,
  };
}

/** The text Save sends for this title and body view (the title already trimmed). */
export function joinDocument(parts: DocumentParts, title: string, view: string): string {
  const body = view === parts.view ? parts.body : parts.crlf ? view.replace(/\n/g, "\r\n") : view;
  if (parts.titleLine === "") return body;
  const line = parts.titleLine.slice(2).trim() === title ? parts.titleLine : `# ${title}`;
  let gap = parts.gap;
  // Text added under a title line that had nothing after it: a blank line between them.
  if (body !== "" && !/(?:\r\n|\n|\r)$/.test(gap)) {
    const sep = parts.crlf ? "\r\n" : "\n";
    gap = `${gap.replace(/[ \t]+$/, "")}${sep}${sep}`;
  }
  return line + gap + body;
}

/**
 * "This document changed since you opened it" (A12): a newer version with another title or text. A
 * status flip (indexing finished) or an `updatedAt` that moved alone isn't a change, whoever caused
 * it. Nor is an older version: writes don't clear the database's read cache (ADR-0002), so a refetch
 * after a save can bring back the one before it. `Instant` has one format, so text compares.
 */
export function changedSince(
  opened: Pick<DocumentSummary, "title"> & { content: string; updatedAt: string | null },
  latest: Pick<DocumentSummary, "title" | "updatedAt"> & { content: string },
): boolean {
  return (
    opened.updatedAt !== null &&
    latest.updatedAt > opened.updatedAt &&
    (latest.title !== opened.title || latest.content !== opened.content)
  );
}

/** What the counter counts (A6): the UTF-8 bytes of exactly the text Save sends, title line included. */
export function sentBytes(parts: DocumentParts, title: string, view: string): number {
  return utf8ByteLength(joinDocument(parts, title.trim(), view));
}

/** The 1-based line of a UTF-16 index in a body view (line feeds only). */
export function lineOf(view: string, index: number): number {
  return count(view.slice(0, Math.max(0, index)), /\n/g) + 1;
}

// ── Sizes (A6) ──

/**
 * A size in KB (1,024 bytes) with one decimal: rounded down at or under the limit, up over it, so
 * "20 KB" never stands for more than 20,480 bytes; non-empty text never reads "0 KB".
 */
export function kilobytes(bytes: number, locale: string): string {
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  if (bytes <= 0) return `${number.format(0)} KB`;
  const tenths =
    bytes > LIMITS.documentBytes
      ? Math.ceil((bytes * 10) / 1024)
      : Math.max(1, Math.floor((bytes * 10) / 1024));
  return `${number.format(tenths / 10)} KB`;
}

/** "8.2 KB of 20 KB", or "20.1 KB of 20 KB · over the limit". */
export function counterText(bytes: number, locale: string): string {
  const of = `${kilobytes(bytes, locale)} of ${kilobytes(LIMITS.documentBytes, locale)}`;
  return bytes > LIMITS.documentBytes ? `${of} · over the limit` : of;
}

/** What the counter's live region says once typing pauses. */
export function counterAnnouncement(bytes: number, locale: string): string {
  const of = `${kilobytes(bytes, locale)} of ${kilobytes(LIMITS.documentBytes, locale)}`;
  return bytes > LIMITS.documentBytes ? `${of}, over the limit` : `${of} used`;
}

// ── Titles from uploads (A5) ──

export const UNTITLED = "Untitled document";
export const TITLE_MAX = 120;

/** The title a file's first line gives, when it is a valid `# ` line. */
export function titleFromText(text: string): string | undefined {
  const line = firstLine(text);
  if (!line.startsWith("# ")) return undefined;
  const title = line.slice(2).trim();
  return textIssue(title, TITLE_MAX) === undefined ? title : undefined;
}

/** "pet-policy.MD" → "Pet policy". */
export function titleFromFileName(name: string, locale: string): string {
  let stem = withoutHiddenCharacters(name.replace(/\.(?:md|txt)$/i, ""));
  if (!/\s/u.test(stem)) stem = stem.replace(/[-_]+/g, " ");
  stem = stem.replace(/\s+/gu, " ").trim();
  const chars = Array.from(stem);
  const head = chars[0];
  if (head === undefined) return UNTITLED;
  let title = head.toLocaleUpperCase(locale) + chars.slice(1).join("");
  if (codePoints(title) > TITLE_MAX) {
    const cut = Array.from(title).slice(0, TITLE_MAX).join("");
    const space = cut.lastIndexOf(" ");
    title = (space > TITLE_MAX * 0.5 ? cut.slice(0, space) : cut).trimEnd();
  }
  return textIssue(title, TITLE_MAX) === undefined ? title : UNTITLED;
}

// ── Labels (D10, A11) ──

/** "Demo document", "Edited demo document", "Your document", "<Property> details". */
export function sourceLabel(
  brand: OrvixBrand,
  doc: Pick<DocumentSummary, "sourceType" | "origin">,
): string {
  switch (doc.sourceType) {
    case "upload":
      return "Your document";
    case "seed":
      return doc.origin === "inherited" ? "Demo document" : "Edited demo document";
    case "catalog":
      return `${term(brand, "catalogItem", 1)} details`;
  }
}

/** "1 chunk", "5 chunks". */
export const chunksText = (n: number, locale: string): string =>
  `${new Intl.NumberFormat(locale).format(n)} ${n === 1 ? "chunk" : "chunks"}`;

/** "1 hidden character", "3 hidden characters". */
export const hiddenText = (n: number): string =>
  `${n} hidden ${n === 1 ? "character" : "characters"}`;
