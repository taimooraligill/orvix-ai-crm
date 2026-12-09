import { citationMarkers } from "@orvix-ai-crm/contracts/values";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  alternativesSample,
  bookingConversation,
  cards,
  listingCitation,
  slots,
} from "../test/chat-samples";
import { glueCitations } from "./citations";
import {
  type Block,
  citationOrder,
  type Inline,
  parseInline,
  parseRichText,
  plainText,
} from "./rich-text";
import { defaultListingId, offeredSlots, searchedListings, verifyApproval } from "./verify";

/** Output text with chips written back as markers, in order. */
function flatten(blocks: readonly Block[]): string {
  const inline = (nodes: readonly Inline[]): string =>
    nodes
      .map((n) =>
        n.kind === "text"
          ? n.text
          : n.kind === "cite"
            ? `[[${n.handle}]]`
            : n.kind === "break"
              ? ""
              : inline(n.children),
      )
      .join("");
  return blocks
    .map((b) => (b.kind === "paragraph" ? inline(b.inline) : b.items.map(inline).join("")))
    .join("");
}

function isSubsequence(needle: string, haystack: string): boolean {
  let i = 0;
  for (const ch of haystack) if (ch === needle[i]) i++;
  return i === needle.length;
}

describe("parseRichText (U3: the safe Markdown subset)", () => {
  it("splits paragraphs on blank lines and keeps single line breaks", () => {
    expect(parseRichText("One\ntwo\n\nThree")).toEqual([
      {
        kind: "paragraph",
        inline: [{ kind: "text", text: "One" }, { kind: "break" }, { kind: "text", text: "two" }],
      },
      { kind: "paragraph", inline: [{ kind: "text", text: "Three" }] },
    ]);
  });

  it("parses bulleted and numbered lists, keeping a numbered list's start", () => {
    const blocks = parseRichText("Intro:\n- a\n* b\n\n3. c\n4) d");
    expect(blocks.map((b) => b.kind)).toEqual(["paragraph", "list", "list"]);
    expect(blocks[1]).toMatchObject({ ordered: false, items: [[{ text: "a" }], [{ text: "b" }]] });
    expect(blocks[2]).toMatchObject({ ordered: true, start: 3 });
  });

  it("renders bold and italic, and keeps unclosed or intra-word markers literal", () => {
    expect(parseInline("**bold** and *it* and _it_")).toEqual([
      { kind: "strong", children: [{ kind: "text", text: "bold" }] },
      { kind: "text", text: " and " },
      { kind: "em", children: [{ kind: "text", text: "it" }] },
      { kind: "text", text: " and " },
      { kind: "em", children: [{ kind: "text", text: "it" }] },
    ]);
    expect(parseInline("**half bold")).toEqual([{ kind: "text", text: "**half bold" }]);
    expect(parseInline("snake_case_name")).toEqual([{ kind: "text", text: "snake_case_name" }]);
    expect(parseInline("2 * 3 * 4")).toEqual([{ kind: "text", text: "2 * 3 * 4" }]);
  });

  it("turns valid [[cN]] markers into citations and leaves invalid ones as text", () => {
    expect(parseInline("A [[c3]] B")).toEqual([
      { kind: "text", text: "A " },
      { kind: "cite", handle: "c3" },
      { kind: "text", text: " B" },
    ]);
    for (const bad of ["[[c0]]", "[[c1000]]", "[[x1]]", "[[c:uuid]]", "[c1]"]) {
      expect(parseInline(bad)).toEqual([{ kind: "text", text: bad }]);
    }
  });

  it("never renders links, images, HTML, headings or code as markup", () => {
    const blocks = parseRichText(
      "# Title\n\nSee [the site](https://evil.example/x) and ![a photo](https://evil.example/p.png). <b>hi</b> `code`",
    );
    const text = flatten(blocks);
    expect(text).not.toContain("evil.example");
    expect(text).toContain("the site");
    expect(text).toContain("a photo");
    expect(text).toContain("<b>hi</b>");
    expect(text).toContain("code");
    expect(text).not.toContain("`");
    expect(blocks[0]).toEqual({
      kind: "paragraph",
      inline: [{ kind: "strong", children: [{ kind: "text", text: "Title" }] }],
    });
  });

  it("hides a citation marker cut off by a streaming chunk, only while streaming", () => {
    for (const cut of ["[", "[[", "[[c", "[[c1", "[[c12]"]) {
      expect(flatten(parseRichText(`Hello ${cut}`, { streaming: true }))).toBe("Hello");
      expect(flatten(parseRichText(`Hello ${cut}`))).toBe(`Hello ${cut}`);
    }
  });

  it("never throws and never adds characters (fast-check)", () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 300 }), fc.boolean(), (source, streaming) => {
        const out = flatten(parseRichText(source, { streaming }));
        expect(isSubsequence(out, source.replace(/\r\n?/g, "\n"))).toBe(true);
      }),
      { numRuns: 500 },
    );
  });

  it("keeps every valid marker as a citation, in order (fast-check)", () => {
    const piece = fc.oneof(
      fc.constantFrom("word", " ", "\n", "*", "**", "_", "-", ".", ",", "1. ", "- "),
      fc.integer({ min: 1, max: 999 }).map((n) => `[[c${n}]]`),
    );
    fc.assert(
      fc.property(fc.array(piece, { maxLength: 40 }), (pieces) => {
        const source = pieces.join("");
        const expected = [...source.matchAll(citationMarkers())].map((m) => m[1]);
        const got = [...flatten(parseRichText(source)).matchAll(citationMarkers())].map(
          (m) => m[1],
        );
        expect(got).toEqual(expected);
      }),
      { numRuns: 500 },
    );
  });
});

describe("citation helpers", () => {
  it("numbers handles by first appearance", () => {
    expect(citationOrder(parseRichText("x [[c7]] y [[c2]] z [[c7]]\n\n- [[c9]]"))).toEqual([
      "c7",
      "c2",
      "c9",
    ]);
  });

  it("reads chips as '(source N)' and drops unknown ones in announcements", () => {
    const blocks = parseRichText("Bring **ID** [[c1]]. Also [[c9]] this.");
    expect(plainText(blocks, (h) => (h === "c1" ? 1 : undefined))).toBe(
      "Bring ID (source 1). Also this.",
    );
  });

  it("reads list items as sentences, without doubling a full stop (1.8b gate)", () => {
    const blocks = parseRichText(
      "Here:\n\n- **Cottage** [[c1]]: a deep lot.\n- Bungalow\n- Farmhouse!",
    );
    expect(plainText(blocks, () => 1)).toBe(
      "Here: Cottage (source 1): a deep lot. Bungalow. Farmhouse!",
    );
  });

  it("glues a chip to the word before it and the punctuation after it", () => {
    const units = glueCitations(parseInline("the farmhouse [[c3]]. Next"));
    expect(units).toEqual([
      { kind: "node", node: { kind: "text", text: "the " } },
      { kind: "glue", lead: "farmhouse ", cites: ["c3"], tail: "." },
      { kind: "node", node: { kind: "text", text: " Next" } },
    ]);
    expect(glueCitations(parseInline("[[c1]][[c2]], ok"))).toEqual([
      { kind: "glue", lead: "", cites: ["c1", "c2"], tail: "," },
      { kind: "node", node: { kind: "text", text: " ok" } },
    ]);
  });
});

describe("verifyApproval (D3: only server-sent slots and listings)", () => {
  const messages = bookingConversation();

  it("collects offered slots and searched listings", () => {
    expect(offeredSlots(messages).map((s) => s.slotToken)).toEqual(slots.map((s) => s.slotToken));
    expect([...searchedListings(messages).keys()]).toEqual(["c1", "c2"]);
  });

  it("accepts an offered token with a searched listing", () => {
    const token = slots[1]?.slotToken ?? "";
    const result = verifyApproval({ slotToken: token, listingId: cards[0]?.id }, messages);
    expect(result.problem).toBeNull();
    expect(result.slot?.slotToken).toBe(token);
    expect(result.listing?.id).toBe(cards[0]?.id);
  });

  it("rejects a token the server never offered, and an unknown listing", () => {
    expect(verifyApproval({ slotToken: "mock.forged" }, messages)).toMatchObject({
      slot: null,
      problem: "slot",
    });
    const token = slots[0]?.slotToken ?? "";
    expect(verifyApproval({ slotToken: token, itemRef: "c9" }, messages).problem).toBe("listing");
    expect(
      verifyApproval(
        { slotToken: token, listingId: "20000000-0000-4000-8000-000000000099" },
        messages,
      ).problem,
    ).toBe("listing");
  });

  it("accepts alternatives from a REST SLOT_TAKEN problem as server offers", () => {
    const token = alternativesSample[0]?.slotToken ?? "";
    expect(verifyApproval({ slotToken: token }, messages).problem).toBe("slot");
    expect(verifyApproval({ slotToken: token }, messages, alternativesSample).problem).toBeNull();
  });

  it("defaults a picker's listing to the first searched listing cited in its message", () => {
    const picker = messages[3];
    if (!picker) throw new Error("fixture");
    expect(defaultListingId(picker, searchedListings(messages))).toBe(cards[0]?.id);
    const other = {
      ...picker,
      parts: [
        {
          type: "data-citations" as const,
          data: {
            items: [
              listingCitation("c5", {
                ...(cards[0] as (typeof cards)[number]),
                id: "20000000-0000-4000-8000-000000000077",
              }),
            ],
          },
        },
      ],
    };
    expect(defaultListingId(other, searchedListings(messages))).toBeNull();
  });
});
