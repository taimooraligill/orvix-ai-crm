import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { asciiDigits } from "./digits";

describe("asciiDigits", () => {
  it("reads digits in the scripts locales write numbers in", () => {
    expect(asciiDigits("٠١٩ ۰۴ ०९ ๓ 14:30")).toBe("019 04 09 3 14:30");
  });

  it("gives every decimal digit in Unicode its value: each script counts 0 to 9", () => {
    const wrong: string[] = [];
    let expected = 0;
    for (let code = 0; code <= 0x10ffff; code++) {
      if (code >= 0xd800 && code <= 0xdfff) continue;
      const ch = String.fromCodePoint(code);
      if (!/\p{Nd}/u.test(ch)) continue;
      if (asciiDigits(ch) !== String(expected)) wrong.push(`U+${code.toString(16)}`);
      expected = (expected + 1) % 10;
    }
    expect(wrong).toEqual([]);
  });

  it("round-trips any number a numbering system writes, and leaves other text alone (property)", () => {
    const system = fc.constantFrom(
      "latn",
      "arab",
      "arabext",
      "deva",
      "beng",
      "thai",
      "khmr",
      "mymr",
    );
    fc.assert(
      fc.property(system, fc.nat(99_999_999), (nu, n) => {
        const written = new Intl.NumberFormat(`en-u-nu-${nu}`, { useGrouping: false }).format(n);
        expect(asciiDigits(`${written}: x`)).toBe(`${n}: x`);
      }),
    );
  });
});
