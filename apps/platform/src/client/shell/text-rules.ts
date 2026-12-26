/**
 * The contracts' text rules (`singleLine`, `multiLine` in `@orvix-ai-crm/contracts`), written by
 * hand for the workspace editors (ADR-0020 U3; shared by the catalog and the knowledge base since
 * 1.10b, A3): the contract schemas would bring Zod into the editors' lazy chunks. Node property
 * tests compare these rules with the real schemas in both directions, with hostile input, so they
 * can't drift. Off the first load (`check:bundle`, 1.10b's knowledge check).
 */

/** Control characters, except tab, line feed and carriage return in multi-line text. */
const CONTROL = /\p{Cc}/u;
const CONTROL_EXCEPT_LINE_BREAKS = /[^\P{Cc}\t\n\r]/u;
/** Bidi embeddings, overrides and isolates (Trojan-Source-style spoofing). */
const BIDI_CONTROL = /[‪-‮⁦-⁩]/u;
const HAS_VISIBLE = /\S/u;
/** Everything `CONTROL` / `CONTROL_EXCEPT_LINE_BREAKS` or `BIDI_CONTROL` bans, one code point each. */
const HIDDEN_ONE_LINE = /\p{Cc}|[‪-‮⁦-⁩]/gu;
const HIDDEN_MULTI_LINE = /[^\P{Cc}\t\n\r]|[‪-‮⁦-⁩]/gu;

export type TextIssue = "blank" | "long" | "control" | "bidi";

/** Code points, as Zod's `.max()` counts them. */
export const codePoints = (text: string): number => Array.from(text).length;

/** `singleLine(max)` (or `multiLine(max)` with `multiline`): the first rule it breaks. */
export function textIssue(
  value: string,
  max: number,
  { multiline = false }: { multiline?: boolean } = {},
): TextIssue | undefined {
  if (value.length === 0) return "blank";
  if (codePoints(value) > max) return "long";
  if (!HAS_VISIBLE.test(value)) return "blank";
  if ((multiline ? CONTROL_EXCEPT_LINE_BREAKS : CONTROL).test(value)) return "control";
  if (BIDI_CONTROL.test(value)) return "bidi";
  return undefined;
}

/**
 * The characters the text rules ban (ADR-0020 A4): how many, and the UTF-16 index of the first
 * (`-1` when there are none). In multi-line text tab, line feed and carriage return are allowed.
 */
export function hiddenCharacters(
  value: string,
  { multiline = false }: { multiline?: boolean } = {},
): { count: number; index: number } {
  let count = 0;
  let index = -1;
  for (const match of value.matchAll(multiline ? HIDDEN_MULTI_LINE : HIDDEN_ONE_LINE)) {
    if (index === -1) index = match.index;
    count += 1;
  }
  return { count, index };
}

/** The text without the characters the rules ban; nothing else changes (A4). */
export function withoutHiddenCharacters(
  value: string,
  { multiline = false }: { multiline?: boolean } = {},
): string {
  return value.replace(multiline ? HIDDEN_MULTI_LINE : HIDDEN_ONE_LINE, "");
}

/** A title quoted in a toast, cut at about `max` characters on a word (design-system §11). */
export function toastTitle(title: string, max = 40): string {
  const chars = Array.from(title);
  if (chars.length <= max) return `“${title}”`;
  const cut = chars.slice(0, max).join("");
  const space = cut.lastIndexOf(" ");
  return `“${(space > max * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…”`;
}
