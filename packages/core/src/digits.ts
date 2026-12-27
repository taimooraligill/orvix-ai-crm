const isDigit = (code: number) => /\p{Nd}/u.test(String.fromCodePoint(code));

/**
 * Decimal digits of any script as 0–9 (1.11b): a locale may write dates and times in its own digits
 * ("١٤:٣٠"), and people type them that way. Unicode keeps each script's ten digits in a row, zero
 * first, so a digit's value is its place in that row.
 */
export function asciiDigits(text: string): string {
  return text.replace(/\p{Nd}/gu, (ch) => {
    // Fullwidth and mathematical digits are 0–9 in another style.
    const plain = ch.normalize("NFKC");
    if (/^[0-9]$/.test(plain)) return plain;
    const code = ch.codePointAt(0) as number;
    let zero = code;
    while (isDigit(zero - 1)) zero--;
    return String((code - zero) % 10);
  });
}
