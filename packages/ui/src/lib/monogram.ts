/**
 * Monogram avatars (design-system §11, ADR-0015): up to two initials from a name, and a tone picked
 * deterministically from the name so a team reads as varied but stable. Graphemes come from
 * `Intl.Segmenter`, so combining marks and non-Latin scripts stay whole.
 */

export type MonogramTone = "primary" | "secondary" | "neutral";
const TONES: readonly MonogramTone[] = ["primary", "secondary", "neutral"];

const segmenter =
  typeof Intl !== "undefined" && "Segmenter" in Intl
    ? new Intl.Segmenter(undefined, { granularity: "grapheme" })
    : null;

const graphemesOf = (text: string): string[] =>
  segmenter ? Array.from(segmenter.segment(text), (s) => s.segment) : Array.from(text);

function firstLetter(word: string): string {
  const graphemes = graphemesOf(word);
  // Letters and digits, but not modifier letters (ʻokina, ʼ), which never start a monogram.
  return graphemes.find((g) => /^[\p{Lu}\p{Ll}\p{Lt}\p{Lo}\p{N}]/u.test(g)) ?? "";
}

/** "Maya Chen" → "MC"; "Priya" → "P"; empty or symbol-only names → "". */
export function initials(name: string, locale?: string): string {
  const letters = name
    .trim()
    .split(/\s+/u)
    .map(firstLetter)
    .filter((l) => l !== "");
  if (letters.length === 0) return "";
  const picked = letters.length === 1 ? [letters[0]] : [letters[0], letters[letters.length - 1]];
  // Upper-case each letter on its own: some expand (ß → SS, the ﬀ ligature → FF), and a monogram
  // keeps one grapheme per initial (fast-check found "ﬀ 0" → "FF0").
  return picked
    .map((letter) => graphemesOf((letter ?? "").toLocaleUpperCase(locale))[0] ?? "")
    .join("");
}

/** FNV-1a over code points → one of three brand scales. */
export function monogramTone(name: string): MonogramTone {
  let hash = 0x811c9dc5;
  for (const ch of name.trim().toLowerCase()) {
    hash ^= ch.codePointAt(0) ?? 0;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return TONES[hash % TONES.length] as MonogramTone;
}
