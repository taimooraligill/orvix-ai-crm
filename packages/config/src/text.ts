/**
 * Locale-aware text measurement for copy limits (design-system §12, ADR-0013).
 * Pure: only ECMAScript `Intl`, so it runs the same in Node, Workers and browsers.
 */

/** Scripts written right to left (ISO 15924 codes, as returned by `Intl.Locale#maximize()`). */
const RTL_SCRIPTS: ReadonlySet<string> = new Set([
  "Adlm",
  "Arab",
  "Hebr",
  "Mand",
  "Nkoo",
  "Rohg",
  "Samr",
  "Syrc",
  "Thaa",
  "Yezi",
]);

/**
 * True when `tag` is a valid BCP 47 tag already in canonical form (`en-GB`, not `en-gb`) with an
 * ISO 639 language of 2–3 letters. (`Intl` alone accepts `english`: 5–8-letter subtags are valid grammar.)
 */
export function isCanonicalLocale(tag: string): boolean {
  try {
    return (
      Intl.getCanonicalLocales(tag)[0] === tag && /^[a-z]{2,3}$/.test(new Intl.Locale(tag).language)
    );
  } catch {
    return false;
  }
}

/**
 * Text direction of a locale, derived from its likely script.
 * `Intl.Locale#getTextInfo()` is not Baseline and Node 22 has only the deprecated
 * `textInfo` getter, so the script is looked up instead.
 */
export function localeDirection(tag: string): "ltr" | "rtl" {
  const script = new Intl.Locale(tag).maximize().script;
  return script !== undefined && RTL_SCRIPTS.has(script) ? "rtl" : "ltr";
}

/** Plural categories the locale needs (`one`/`other` for English; six for Arabic). */
export function pluralCategories(tag: string): readonly string[] {
  return new Intl.PluralRules(tag).resolvedOptions().pluralCategories;
}

/** Words as the locale segments them (works for scripts without spaces, unlike `split(" ")`). */
export function countWords(text: string, locale: string): number {
  let count = 0;
  for (const segment of new Intl.Segmenter(locale, { granularity: "word" }).segment(text)) {
    if (segment.isWordLike) count += 1;
  }
  return count;
}

const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });

/** User-perceived characters, so accented or combining-mark text isn't over-counted. */
export function countGraphemes(text: string): number {
  let count = 0;
  for (const _segment of graphemes.segment(text)) count += 1;
  return count;
}

/** Emoji presentation characters, emoji forced by VS16, and keycaps. Plain ©, ® and ™ are allowed. */
const EMOJI = /\p{Emoji_Presentation}|\p{Extended_Pictographic}️|⃣/u;
/** Control characters (including newlines and tabs). */
const CONTROL = /\p{Cc}/u;
/** Bidi embeddings, overrides and isolates: direction comes from markup, never from copy. */
const BIDI_CONTROL = /[‪-‮⁦-⁩]/u;

/**
 * Hard problems with a single-line copy string. Returns human-readable messages; empty means clean.
 * Length limits are checked separately (they need the field's own limit).
 */
export function copyTextProblems(text: string): string[] {
  const problems: string[] = [];
  if (text.length === 0) problems.push("must not be empty");
  if (text !== text.trim()) problems.push("must not start or end with whitespace");
  if (/ {2}/.test(text)) problems.push("must not contain double spaces");
  if (CONTROL.test(text)) problems.push("must not contain control characters or line breaks");
  if (BIDI_CONTROL.test(text)) problems.push("must not contain bidi control characters");
  if (text !== text.normalize("NFC")) problems.push("must be Unicode NFC-normalised");
  if (EMOJI.test(text)) problems.push("must not contain emoji (voice rule, design-system §12)");
  return problems;
}

/** Hype words the voice rules avoid (design-system §12). Matches produce warnings, not errors. */
const HYPE_WORDS = [
  "best-in-class",
  "blazing",
  "cutting-edge",
  "disrupt",
  "disruptive",
  "effortless",
  "effortlessly",
  "game-changer",
  "game-changing",
  "magic",
  "magical",
  "next-gen",
  "next-generation",
  "revolutionary",
  "revolutionise",
  "revolutionize",
  "seamless",
  "seamlessly",
  "supercharge",
  "synergy",
  "unleash",
  "world-class",
] as const;

const HYPE_PATTERN = new RegExp(`(?<![\\p{L}-])(?:${HYPE_WORDS.join("|")})(?![\\p{L}-])`, "giu");

/** Advisory voice notes for a copy string (hype words, exclamation marks). */
export function copyVoiceWarnings(text: string): string[] {
  const warnings: string[] = [];
  const hype = text.match(HYPE_PATTERN);
  if (hype) warnings.push(`hype word${hype.length > 1 ? "s" : ""}: ${hype.join(", ")}`);
  if (text.includes("!")) warnings.push("exclamation mark (voice: calm, plain)");
  return warnings;
}
