import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { sha1, utf8Bytes, uuidV5 } from "./uuid";

// `core` has no DOM or Node types (`types: []`); Vitest runs on Node, which has WebCrypto and
// `TextEncoder`. Declared locally so the reference checks typecheck without widening `core`.
declare const crypto: {
  subtle: { digest(algorithm: string, data: Uint8Array): Promise<ArrayBuffer> };
};
declare const TextEncoder: new () => { encode(text: string): Uint8Array };

const hex = (bytes: readonly number[]) =>
  bytes.map((byte) => byte.toString(16).padStart(2, "0")).join("");

const DNS = "6ba7b810-9dad-11d1-80b4-00c04fd430c8";

describe("sha1", () => {
  it("matches the FIPS 180 test vectors", () => {
    expect(hex(sha1(utf8Bytes("abc")))).toBe("a9993e364706816aba3e25717850c26c9cd0d89d");
    expect(hex(sha1([]))).toBe("da39a3ee5e6b4b0d3255bfef95601890afd80709");
    expect(hex(sha1(utf8Bytes("abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq")))).toBe(
      "84983e441c3bd26ebaae4aa1f95129e5e54670f1",
    );
  });

  it("equals WebCrypto SHA-1 for random byte strings (incl. block boundaries)", async () => {
    await fc.assert(
      fc.asyncProperty(fc.uint8Array({ maxLength: 300 }), async (bytes) => {
        const expected = new Uint8Array(await crypto.subtle.digest("SHA-1", bytes));
        expect(sha1([...bytes])).toEqual([...expected]);
      }),
      { numRuns: 300 },
    );
  });
});

describe("utf8Bytes", () => {
  it("equals TextEncoder for any string, lone surrogates included", () => {
    fc.assert(
      fc.property(fc.string({ unit: "binary", maxLength: 40 }), (text) => {
        expect(utf8Bytes(text)).toEqual([...new TextEncoder().encode(text)]);
      }),
      { numRuns: 500 },
    );
    expect(utf8Bytes("\ud800x")).toEqual([0xef, 0xbf, 0xbd, 0x78]);
  });
});

describe("uuidV5", () => {
  it("matches the RFC 9562 example (DNS namespace, www.example.com)", () => {
    expect(uuidV5(DNS, "www.example.com")).toBe("2ed6657d-e927-568b-95e1-2665a8aea6a2");
  });

  it("is deterministic, version 5 and RFC variant", () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 60 }), (name) => {
        const id = uuidV5(DNS, name);
        expect(uuidV5(DNS, name)).toBe(id);
        expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
      }),
    );
  });

  it("rejects a malformed namespace", () => {
    expect(() => uuidV5("not-a-uuid", "x")).toThrow(/not a UUID/);
  });
});
