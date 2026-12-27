/**
 * Where a long word may break in a narrow day header (1.11b, ADR-0021 B3): soft hyphens, which show
 * only where a line really breaks. The headers use every pixel of padding first, so this serves the
 * squeezed cases ("Thanks-giving" with a side panel open). A small rule instead of the browser's
 * dictionaries, which some browsers download later or don't have: between two consonants, keeping a
 * pair that starts a syllable ("tr", "sh") together, and before a consonant only when a word has no
 * such place; at least three letters stay on each side.
 */

const SOFT_HYPHEN = "\u00AD";
const VOWEL = /[aeiouyàâäáãåæèéêëìíîïòóôöõøœùúûüýÿ]/iu;
const LATIN_WORD = /^[\p{Script=Latin}'’]+$/u;
const ONSET = /^(?:[bcdfgpt]r|[bcfgps]l|[cpstwg]h|s[ckmnpqtw]|tw)$/iu;
const MIN_WORD = 7;
const MIN_PART = 3;

export function hyphenate(word: string): string {
  const letters = Array.from(word);
  if (letters.length < MIN_WORD || !LATIN_WORD.test(word)) return word;
  const breaks: { at: number; strong: boolean }[] = [];
  letters.forEach((letter, i) => {
    if (!VOWEL.test(letter)) return;
    let next = i + 1;
    while (next < letters.length && !VOWEL.test(letters[next] as string)) next++;
    const between = next - i - 1;
    if (next === letters.length || between === 0) return;
    const pair = letters.slice(next - 2, next).join("");
    breaks.push(
      between === 1
        ? { at: next - 1, strong: false }
        : { at: ONSET.test(pair) ? next - 2 : next - 1, strong: true },
    );
  });
  const fits = breaks.filter(({ at }) => at >= MIN_PART && letters.length - at >= MIN_PART);
  const chosen = fits.some((b) => b.strong) ? fits.filter((b) => b.strong) : fits;
  const at = new Set(chosen.map((b) => b.at));
  return letters.map((letter, i) => (at.has(i) ? SOFT_HYPHEN + letter : letter)).join("");
}
