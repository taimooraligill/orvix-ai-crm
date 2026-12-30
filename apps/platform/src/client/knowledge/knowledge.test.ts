import {
  DocumentCreateRequest,
  DocumentDetail,
  DocumentPatchRequest,
  type DocumentSummary,
  ENDPOINTS,
  type EndpointId,
} from "@orvix-ai-crm/contracts";
import { utf8ByteLength } from "@orvix-ai-crm/contracts/values";
import realEstate from "@orvix-ai-crm/vertical-real-estate";
import fc from "fast-check";
import { describe, expect, it, vi } from "vitest";
import { MOCK_ROUTES, type RouteContext } from "../mocks/routes";
import { MockStore } from "../mocks/store";
import { KNOWLEDGE_STATES } from "../preview/knowledge/states";
import type { OrvixBrand } from "../shell/brand-types";
import { DelayedDeletes, type DeleteToasts } from "../shell/delayed-delete";
import { hiddenCharacters, textIssue, withoutHiddenCharacters } from "../shell/text-rules";
import { settleForCreate, uploadsOf } from "./queries";
import { parseKnowledgeSearch } from "./search";
import {
  changedSince,
  counterText,
  isTitleLine,
  joinDocument,
  kilobytes,
  lineFeeds,
  sentBytes,
  sourceLabel,
  splitDocument,
  titleFromFileName,
  titleFromText,
  UNTITLED,
} from "./text";
import { LIMIT_SENTENCE, prepareUpload, readUpload, uploadMessage, withoutHidden } from "./upload";
import { checkCreate, checkPatch, contentIssue, titleIssue } from "./validate";

/**
 * Step 1.10b (ADR-0020 D10–D12, A1–A13): the `?doc=` param, the title line and line endings (the
 * byte-for-byte round trip as a property), the counter's rounding, titles from uploads, the
 * hand-written checks against the real contract schemas in both directions with hostile input,
 * reading uploads (extension, size, strict UTF-8, the byte-order mark, hidden characters), labels,
 * a create that settles pending upload deletes first (Q2), and the state registry.
 */

const T0 = Date.parse("2026-12-10T15:00:00Z");
const store = () => new MockStore({ now: () => T0 });
const brand: OrvixBrand = {
  key: realEstate.key,
  name: realEstate.brand.name,
  site: "demo",
  sampleContact: null,
  locale: realEstate.locale,
  dir: "ltr",
  logo: { name: realEstate.brand.name, mark: "<svg></svg>", wordmark: { lead: "A" } },
  terminology: realEstate.terminology,
  stages: realEstate.pipeline.stages,
  chat: null,
  qualification: null,
};

describe("the ?doc= param", () => {
  it("keeps a UUID (lower-cased) or `new`, and drops everything else", () => {
    expect(parseKnowledgeSearch({ doc: "new" })).toEqual({ doc: "new" });
    expect(parseKnowledgeSearch({ doc: "3B8F6C2A-1D4E-4F5A-9B6C-7D8E9F0A1B2C" })).toEqual({
      doc: "3b8f6c2a-1d4e-4f5a-9b6c-7d8e9f0a1b2c",
    });
    for (const doc of ["", "old", "3b8f6c2a", 42, null, ["new"]]) {
      expect(parseKnowledgeSearch({ doc })).toEqual({});
    }
    expect(parseKnowledgeSearch({ panel: "ai", item: "new" })).toEqual({});
  });
});

// ── A1, A2: the title line and line endings ──────────────────────────────────────────────

const CHARS = ["a", "b", " ", "\t", "\n", "\r", "\r\n", "#", "## ", "# ", "﻿", "é", "😀", "x"];
const anyText = fc.string({ unit: fc.constantFrom(...CHARS), maxLength: 60 });
const lineBreak = fc.constantFrom("\n", "\r\n", "\r", "");
const titleText = fc
  .string({
    unit: fc.constantFrom("a", "B", " ", "é", "😀", "#", "-"),
    minLength: 1,
    maxLength: 20,
  })
  .filter((t) => t.trim() !== "")
  .map((t) => t.trim());
/** A document with a title line, its spacing and a body with mixed line endings. */
const titled = fc
  .tuple(
    titleText,
    fc.constantFrom("", " ", "  "),
    lineBreak,
    fc.array(fc.constantFrom("\n", "\r\n", " \n", "\t\r\n"), { maxLength: 3 }),
    anyText,
  )
  .map(([title, pad, brk, blanks, body]) => ({
    title,
    content: `# ${pad}${title}${pad}${brk}${blanks.join("")}${body}`,
  }));
const untitled = fc.tuple(titleText, anyText).map(([title, content]) => ({ title, content }));

describe("A1, A2: the title line and the byte-for-byte round trip", () => {
  it("join(split(c)) === c for every text and title (CRLF, mixed, lone CR, BOM)", () => {
    fc.assert(
      fc.property(fc.oneof(titled, untitled), ({ title, content }) => {
        const parts = splitDocument(content, title);
        expect(joinDocument(parts, title, parts.view)).toBe(content);
        expect(parts.view).toBe(lineFeeds(parts.body));
        expect(parts.view.includes("\r")).toBe(false);
      }),
      { numRuns: 2000 },
    );
  });

  it("splits the first line off only when it reads `# <title>` (trimmed)", () => {
    expect(splitDocument("# Pet policy\n\nText", "Pet policy")).toMatchObject({
      titleLine: "# Pet policy",
      gap: "\n\n",
      body: "Text",
    });
    expect(splitDocument("#  Pet policy  \r\n\r\nText", "Pet policy").titleLine).toBe(
      "#  Pet policy  ",
    );
    for (const content of [
      "# Other\n\nText",
      "#Pet policy\nText",
      "\n# Pet policy\nText",
      "﻿# Pet policy",
    ]) {
      expect(splitDocument(content, "Pet policy")).toMatchObject({ titleLine: "", body: content });
    }
    expect(isTitleLine("# # Hash", "# Hash")).toBe(true);
  });

  it("an edited CRLF body gets CRLF back; an edit that is undone gives back the original", () => {
    const content = "# T\r\n\r\nOne\r\nTwo\r\n";
    const parts = splitDocument(content, "T");
    expect(parts.crlf).toBe(true);
    expect(parts.view).toBe("One\nTwo\n");
    const edited = joinDocument(parts, "T", `${parts.view}Three\n`);
    expect(edited).toBe("# T\r\n\r\nOne\r\nTwo\r\nThree\r\n");
    expect(edited.replace(/\r\n/g, "").includes("\n")).toBe(false);
    expect(joinDocument(parts, "T", "One\nTwo\n")).toBe(content);
    // Mixed endings: an edited body keeps the textarea's line feeds; an unedited one is untouched.
    const mixed = splitDocument("# T\n\nOne\r\nTwo\n", "T");
    expect(mixed.crlf).toBe(false);
    expect(joinDocument(mixed, "T", "One\nTwo\nThree")).toBe("# T\n\nOne\nTwo\nThree");
    expect(joinDocument(mixed, "T", mixed.view)).toBe("# T\n\nOne\r\nTwo\n");
  });

  it("a title change rewrites only the title line; without a title line the text is untouched", () => {
    const parts = splitDocument("# Old\r\n\r\nBody", "Old");
    expect(joinDocument(parts, "New", parts.view)).toBe("# New\r\n\r\nBody");
    const plain = splitDocument("Open house checklist\n\nBody", "Open house checklist");
    expect(joinDocument(plain, "Renamed", plain.view)).toBe("Open house checklist\n\nBody");
  });

  it("text added under a lone title line gets a blank line between them", () => {
    expect(joinDocument(splitDocument("# T", "T"), "T", "Hello")).toBe("# T\n\nHello");
    // The title line stays as written (A1), spaces and all.
    expect(joinDocument(splitDocument("# T   ", "T"), "T", "Hi")).toBe("# T   \n\nHi");
    expect(joinDocument(splitDocument("# T\r\n", "T"), "T", "A\nB")).toBe("# T\r\nA\r\nB");
  });

  it("splits every seed document at its title line, and the counter of an unchanged one equals its stored size", () => {
    const s = store();
    const seeds = [...s.documents.values()];
    expect(seeds).toHaveLength(8);
    for (const doc of seeds) {
      const parts = splitDocument(doc.content, doc.title);
      expect(parts.titleLine).toBe(`# ${doc.title}`);
      expect(parts.view.startsWith("\n")).toBe(false);
      const joined = joinDocument(parts, doc.title, parts.view);
      expect(joined).toBe(doc.content);
      expect(utf8ByteLength(joined)).toBe(doc.bytes);
      // The counter counts the title line too: more than the textarea alone.
      expect(utf8ByteLength(joined)).toBeGreaterThan(utf8ByteLength(parts.view));
    }
  });
});

// ── A6: the counter ──────────────────────────────────────────────────────────────────────────

const shownKb = (text: string) => Number(text.replace(/[^\d.]/g, ""));

describe("A6: the counter's KB", () => {
  it("rounds down at or under the limit and up over it", () => {
    const cases: [number, string][] = [
      [0, "0 KB"],
      [1, "0.1 KB"],
      [754, "0.7 KB"],
      [1229, "1.2 KB"],
      [20_479, "19.9 KB"],
      [20_480, "20 KB"],
      [20_481, "20.1 KB"],
      [21_000, "20.6 KB"],
    ];
    for (const [bytes, text] of cases) expect(kilobytes(bytes, "en-US"), String(bytes)).toBe(text);
    expect(counterText(8_397, "en-US")).toBe("8.2 KB of 20 KB");
    expect(counterText(20_481, "en-US")).toBe("20.1 KB of 20 KB · over the limit");
    expect(kilobytes(1229, "de-DE")).toBe("1,2 KB");
  });

  it("counts what Save sends: the title line too, so a title change alone can cross the limit", () => {
    const body = "a".repeat(20_470);
    const parts = splitDocument(`# T\n\n${body}`, "T");
    expect(sentBytes(parts, "T", parts.view)).toBe(20_475);
    expect(sentBytes(parts, "  A longer title  ", parts.view)).toBe(
      20_475 - 1 + "A longer title".length,
    );
    expect(sentBytes(parts, "A longer title", parts.view)).toBeGreaterThan(20_480);
    expect(
      counterText(sentBytes(parts, "A longer title", parts.view), "en-US").endsWith(
        "over the limit",
      ),
    ).toBe(true);
    // Without a title line the title isn't in the text, so it doesn't count.
    const plain = splitDocument(body, "T");
    expect(sentBytes(plain, "A much longer title than before", plain.view)).toBe(20_470);
  });

  it("never reads 20 KB or less for text over the limit, nor more than it holds under it", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 60_000 }), (bytes) => {
        const kb = shownKb(kilobytes(bytes, "en-US"));
        if (bytes > 20_480) expect(kb).toBeGreaterThan(20);
        else {
          expect(kb).toBeLessThanOrEqual(20);
          expect(kb === 0.1 || kb * 1024 <= bytes).toBe(true);
        }
      }),
      { numRuns: 3000 },
    );
  });
});

// ── A5: titles from uploads ─────────────────────────────────────────────────────────────────

describe("A5: titles from uploads", () => {
  it("takes a valid first `# ` line, trimmed", () => {
    expect(titleFromText("# Pet policy\n\nText")).toBe("Pet policy");
    expect(titleFromText("#   Pet policy  \r\nText")).toBe("Pet policy");
    for (const text of [
      "#Pet policy",
      "\n# Pet policy",
      "## Pet policy",
      "# ",
      `# ${"a".repeat(121)}`,
      "# A\tB",
      "# A‮B",
    ]) {
      expect(titleFromText(text), JSON.stringify(text)).toBeUndefined();
    }
    expect(titleFromText(`# ${"😀".repeat(120)}`)).toBe("😀".repeat(120));
  });

  it("otherwise uses the file name: extension dropped, separators to spaces, first letter upper-cased", () => {
    expect(titleFromFileName("pet-policy.MD", "en-US")).toBe("Pet policy");
    expect(titleFromFileName("Open house checklist.txt", "en-US")).toBe("Open house checklist");
    expect(titleFromFileName("my_notes--v2.md", "en-US")).toBe("My notes v2");
    expect(titleFromFileName("fees - 2026.md", "en-US")).toBe("Fees - 2026");
    expect(titleFromFileName("x‮y.md", "en-US")).toBe("Xy");
    for (const name of [".md", "---.md", "\u0007.txt"])
      expect(titleFromFileName(name, "en-US")).toBe(UNTITLED);
    const long = titleFromFileName(`${"word ".repeat(40)}.md`, "en-US");
    expect(Array.from(long).length).toBeLessThanOrEqual(120);
    expect(long.endsWith(" ")).toBe(false);
    expect(textIssue(long, 120)).toBeUndefined();
  });
});

// ── A3: the checks agree with the contracts, both ways ───────────────────────────────────

const BIDI = ["‪", "‫", "‬", "‭", "‮", "⁦", "⁧", "⁨", "⁩"];
const smallHostile = fc.oneof(
  fc.string({ maxLength: 14 }),
  fc.string({ unit: "grapheme", maxLength: 14 }),
  fc.string({ unit: "binary", maxLength: 14 }),
  fc.constantFrom(
    "",
    " ",
    "\t",
    "\n",
    "\r",
    "\f",
    "\u000b",
    "\u0085",
    "﻿",
    " ",
    " ",
    "a\nb",
    "a\rb",
    "a\tb",
    "\u0000",
    "\u007f",
    "😀😀",
    "é",
    "\ud800",
    ...BIDI.map((b) => `x${b}y`),
  ),
  fc
    .tuple(
      fc.string({ maxLength: 6 }),
      fc.constantFrom(...BIDI, "\u0007", "\n", "\t", "\u000c"),
      fc.string({ maxLength: 6 }),
    )
    .map((p) => p.join("")),
);
const bigContent = fc.constantFrom(
  "a".repeat(20_480),
  "a".repeat(20_481),
  "é".repeat(10_240),
  `${"é".repeat(10_240)}a`,
  "😀".repeat(5_120),
  `${"😀".repeat(5_120)}a`,
  `${"a\n".repeat(10_240)}`,
  `${"a".repeat(20_000)}\u0007`,
  `${" ".repeat(20_480)}`,
);
const bigTitle = fc.constantFrom(
  "t".repeat(120),
  "t".repeat(121),
  "😀".repeat(120),
  "😀".repeat(121),
  ` ${"t".repeat(119)}`,
);
const titleArb = fc.oneof(smallHostile, bigTitle);
const contentArb = fc.oneof(
  { weight: 4, arbitrary: smallHostile },
  { weight: 1, arbitrary: bigContent },
);

describe("A3: the checks vs `DocumentCreateRequest` / `DocumentPatchRequest`", () => {
  it("agree on every create, including control and bidi characters and the byte limit", () => {
    fc.assert(
      fc.property(titleArb, contentArb, (title, content) => {
        const ours = checkCreate({ title, content }).length === 0;
        expect(ours, JSON.stringify([title, content.slice(0, 40)])).toBe(
          DocumentCreateRequest.safeParse({ title, content }).success,
        );
      }),
      { numRuns: 1500 },
    );
  });

  it("agree on every patch (any subset, at least one field)", () => {
    fc.assert(
      fc.property(
        fc.record({ title: titleArb, content: contentArb }, { requiredKeys: [] }),
        (patch) => {
          const ours = checkPatch(patch);
          expect(ours !== "empty" && ours.length === 0, JSON.stringify(Object.keys(patch))).toBe(
            DocumentPatchRequest.safeParse(patch).success,
          );
        },
      ),
      { numRuns: 1500 },
    );
  });

  it("speak GOV.UK, not Zod, and count hidden characters with the line of the first", () => {
    expect(titleIssue("")?.message).toBe("Enter a title");
    expect(titleIssue(" ")?.message).toBe("Enter a title");
    expect(titleIssue("t".repeat(121))?.message).toBe("The title must be 120 characters or less");
    expect(titleIssue("a\u0007b")).toEqual({
      field: "title",
      message: "The title contains 1 hidden character",
      hidden: { count: 1 },
    });
    expect(contentIssue(" \n")?.message).toBe("Enter the document's text");
    expect(contentIssue("a".repeat(20_481))?.message).toBe("The document must be 20 KB or less");
    expect(contentIssue("ok\n\nthe\u000c line‮")).toEqual({
      field: "content",
      message: "The document contains 2 hidden characters (the first is on line 3)",
      hidden: { count: 2 },
    });
    // Counted in the whole text; the line is the textarea's (none when it isn't shown there).
    expect(contentIssue("# T\f\n\nBody", "Body")?.message).toBe(
      "The document contains 1 hidden character",
    );
    expect(checkPatch({})).toBe("empty");
  });

  it("removing hidden characters leaves exactly the text the rules allow", () => {
    fc.assert(
      fc.property(smallHostile, (value) => {
        const many = withoutHiddenCharacters(value, { multiline: true });
        const one = withoutHiddenCharacters(value);
        expect(hiddenCharacters(many, { multiline: true }).count).toBe(0);
        expect(hiddenCharacters(one).count).toBe(0);
        expect(Array.from(value).length - Array.from(many).length).toBe(
          hiddenCharacters(value, { multiline: true }).count,
        );
        if (textIssue(many, 100, { multiline: true }) === "control")
          throw new Error(JSON.stringify(value));
        // "Hidden" is exactly what the contract's rules ban (`textIssue` has its own patterns):
        // anything they let through stays, anything they refuse as control or bidi counts.
        const issue = textIssue(value, 100, { multiline: true });
        if (issue !== "blank" && issue !== "long") {
          expect(
            hiddenCharacters(value, { multiline: true }).count > 0,
            JSON.stringify(value),
          ).toBe(issue === "control" || issue === "bidi");
        }
        const single = textIssue(value, 100);
        if (single !== "blank" && single !== "long") {
          expect(hiddenCharacters(value).count > 0, JSON.stringify(value)).toBe(
            single === "control" || single === "bidi",
          );
        }
      }),
      { numRuns: 1000 },
    );
    // Tab, line feed and carriage return are text in a document, not hidden characters.
    expect(withoutHiddenCharacters("a\tb\nc\rd e", { multiline: true })).toBe("a\tb\nc\rd e");
    expect(withoutHiddenCharacters("a\tb")).toBe("ab");
  });
});

// ── D12, A2, A4, A7: reading uploads ──────────────────────────────────────────────────────

const enc = new TextEncoder();
const file = (body: string | Uint8Array<ArrayBuffer>, name: string, type = "") =>
  new File([typeof body === "string" ? enc.encode(body) : body], name, { type });
const BOM = new Uint8Array([0xef, 0xbb, 0xbf]);
const withBom = (text: string) => new Uint8Array([...BOM, ...enc.encode(text)]);

describe("reading an upload", () => {
  it("allows one .md or .txt file (any case), whatever its MIME type", async () => {
    expect(await readUpload([file("# A\n\nB", "a.md"), file("C", "c.txt")], "en-US")).toEqual({
      ok: false,
      problem: { kind: "several" },
    });
    for (const name of ["report.pdf", "notes", "notes.md.pdf", "README"]) {
      expect((await readUpload([file("x", name)], "en-US")).ok, name).toBe(false);
    }
    for (const [name, type] of [
      ["NOTES.MD", ""],
      ["notes.Txt", "text/plain"],
      ["a.md", "application/octet-stream"],
      ["b.md", "text/x-markdown"],
    ]) {
      expect((await readUpload([file("Some text", name as string, type)], "en-US")).ok, name).toBe(
        true,
      );
    }
  });

  it("refuses empty files (also only spaces or a byte-order mark) and files over 20 KB", async () => {
    for (const body of ["", " \n\t ", BOM]) {
      expect(await readUpload([file(body, "a.md")], "en-US")).toMatchObject({
        problem: { kind: "empty" },
      });
    }
    expect((await readUpload([file("a".repeat(20_480), "a.md")], "en-US")).ok).toBe(true);
    expect(await readUpload([file("a".repeat(20_481), "a.md")], "en-US")).toMatchObject({
      problem: { kind: "size" },
    });
    expect(await readUpload([file("a".repeat(90_000), "a.md")], "en-US")).toMatchObject({
      problem: { kind: "size" },
    });
    // The byte-order mark isn't text: a 20,480-byte text with one fits.
    const bom = await readUpload([file(withBom("a".repeat(20_480)), "a.md")], "en-US");
    expect(bom.ok && bom.content.length).toBe(20_480);
  });

  it("decodes strict UTF-8, skips a byte-order mark, and refuses anything else", async () => {
    expect(await readUpload([file(new Uint8Array([0x41, 0xc3]), "a.md")], "en-US")).toMatchObject({
      problem: { kind: "encoding" },
    });
    expect(
      await readUpload([file(new Uint8Array([0xff, 0xfe, 0x41, 0x00]), "a.md")], "en-US"),
    ).toMatchObject({
      problem: { kind: "encoding" },
    });
    const read = await readUpload([file(withBom("# Pet policy\r\n\r\nText"), "x.md")], "en-US");
    expect(read).toEqual({
      ok: true,
      title: "Pet policy",
      content: "# Pet policy\r\n\r\nText",
      fileName: "x.md",
    });
  });

  it("titles from the first heading, else from the file name, and never changes the text", async () => {
    expect(
      await readUpload(
        [file("Open house checklist\n\nConfirm the time.", "open-house_checklist.txt")],
        "en-US",
      ),
    ).toEqual({
      ok: true,
      title: "Open house checklist",
      content: "Open house checklist\n\nConfirm the time.",
      fileName: "open-house_checklist.txt",
    });
    const long = await readUpload([file(`# ${"a".repeat(130)}\n\nText`, "fees.md")], "en-US");
    expect(long).toMatchObject({ ok: true, title: "Fees" });
  });

  it("finds hidden characters, and Remove them and add the file carries on without them", async () => {
    const read = await readUpload([file("# T\n\nA\u0007B‮", "t.md")], "en-US");
    expect(read).toMatchObject({ ok: false, problem: { kind: "hidden", count: 2 } });
    if (read.ok || read.problem.kind !== "hidden") throw new Error("expected hidden");
    expect(uploadMessage(read.problem)).toBe("The selected file contains 2 hidden characters");
    expect(withoutHidden(read.problem, "en-US")).toEqual({
      ok: true,
      title: "T",
      content: "# T\n\nAB",
      fileName: "t.md",
    });
    // Removing them can leave nothing: the usual empty error.
    expect(prepareUpload("\u0007‮", "x.md", "en-US")).toMatchObject({
      ok: false,
      problem: { kind: "hidden" },
    });
  });

  it("reports a file that can't be read (a folder, or gone since it was chosen)", async () => {
    const gone = Object.assign(file("x", "dir.md"), {
      arrayBuffer: () => Promise.reject(new Error("NotReadable")),
    });
    expect(await readUpload([gone], "en-US")).toMatchObject({ problem: { kind: "unreadable" } });
  });

  it("speaks GOV.UK's patterns", () => {
    expect(uploadMessage({ kind: "several" })).toBe("You can only select 1 file at a time");
    expect(uploadMessage({ kind: "type" })).toBe(
      "The selected file must be a Markdown or text file",
    );
    expect(uploadMessage({ kind: "empty" })).toBe("The selected file is empty");
    expect(uploadMessage({ kind: "size" })).toBe("The selected file must be 20 KB or less");
    expect(uploadMessage({ kind: "encoding" })).toBe("The selected file must be UTF-8 text");
    expect(uploadMessage({ kind: "unreadable" })).toBe(
      "The selected file could not be uploaded – try again",
    );
    expect(LIMIT_SENTENCE).toBe(
      "You've added 3 documents, the most for this demo. Delete one of yours to add another.",
    );
  });
});

// ── D10, A11: labels ─────────────────────────────────────────────────────────────────────────

describe("labels", () => {
  it("names each source from the contract's fields (and the vertical's term)", () => {
    expect(sourceLabel(brand, { sourceType: "seed", origin: "inherited" })).toBe("Demo document");
    expect(sourceLabel(brand, { sourceType: "seed", origin: "own" })).toBe("Edited demo document");
    expect(sourceLabel(brand, { sourceType: "upload", origin: "own" })).toBe("Your document");
    expect(sourceLabel(brand, { sourceType: "catalog", origin: "inherited" })).toBe(
      "Property details",
    );
  });
});

// ── A9 (Q2): a create while a delete is pending ──────────────────────────────────────────────

function fakeToasts() {
  const open = new Map<
    string,
    { title: string; onRemove?: () => void; action?: { children: string; onClick: () => void } }
  >();
  let n = 0;
  const toasts: DeleteToasts = {
    add: (o) => {
      const id = `t${++n}`;
      open.set(id, { title: o.title, onRemove: o.onRemove, action: o.actionProps });
      return id;
    },
    close: (id) => {
      const t = id ? open.get(id) : undefined;
      if (!id || !t) return;
      open.delete(id);
      t.onRemove?.();
    },
  };
  return { toasts, open };
}

async function route(
  s: MockStore,
  id: EndpointId,
  context: { params?: Record<string, string>; body?: unknown },
) {
  const handler = MOCK_ROUTES[id] as (c: RouteContext<EndpointId>) => Response | Promise<Response>;
  return handler({
    store: s,
    request: new Request(`http://test.invalid${ENDPOINTS[id].path}`),
    params: context.params ?? {},
    query: {},
    body: context.body,
    spec: ENDPOINTS[id],
    delayMs: 0,
  } as unknown as RouteContext<EndpointId>);
}

/** A sandbox with `n` uploads, a log of what reached the server, and controllable deletes. */
async function sandbox(n: number) {
  const s = store();
  for (let i = 0; i < n; i++) {
    await route(s, "documents.create", { body: { title: `Doc ${i}`, content: `Text ${i}.` } });
  }
  const log: string[] = [];
  const gates = new Map<string, { release: () => void; fail: () => void }>();
  const remove =
    (id: string, { hold = false, fail = false } = {}) =>
    async () => {
      log.push(`delete ${id}`);
      if (hold)
        await new Promise<void>((resolve, reject) =>
          gates.set(id, { release: resolve, fail: () => reject(new Error("nope")) }),
        );
      if (fail) throw Object.assign(new Error("nope"), { code: "INTERNAL" });
      const res = await route(s, "documents.delete", { params: { id } });
      log.push(`deleted ${id} ${res.status}`);
    };
  const rows = (): DocumentSummary[] =>
    [...s.documents.values()].map(({ content: _c, chunks: _k, ...row }) => row);
  const create = async () => {
    log.push("create");
    const res = await route(s, "documents.create", {
      body: { title: "New", content: "New text." },
    });
    log.push(`created ${res.status}`);
    return res.status;
  };
  return { s, log, gates, remove, rows, create, uploads: () => uploadsOf(rows()) };
}

const tick = () => new Promise((r) => setTimeout(r, 0));

describe("A9 (Q2): a create that needs the slot settles pending upload deletes first", () => {
  it("at 3 with one waiting delete: sends it first (closing its toast), then the create succeeds", async () => {
    const box = await sandbox(3);
    const deletes = new DelayedDeletes();
    const { toasts, open } = fakeToasts();
    const [first] = box.uploads();
    if (!first) throw new Error("no upload");
    deletes.start(
      {
        id: first.id,
        deleted: "Deleted",
        failed: "Couldn't delete",
        send: box.remove(first.id),
        settle: async () => undefined,
      },
      toasts,
    );
    const held = box.uploads();
    expect(held).toHaveLength(3);
    expect(await settleForCreate(held, deletes)).toBe("go");
    expect(open.size).toBe(0);
    expect(await box.create()).toBe(201);
    expect(box.log).toEqual([
      `delete ${first.id}`,
      `deleted ${first.id} 204`,
      "create",
      "created 201",
    ]);
  });

  it("waits for every upload delete in flight, not only one", async () => {
    const box = await sandbox(3);
    const deletes = new DelayedDeletes();
    const { toasts } = fakeToasts();
    const [a, b] = box.uploads();
    if (!a || !b) throw new Error("no uploads");
    deletes.start(
      {
        id: a.id,
        deleted: "Deleted a",
        failed: "x",
        send: box.remove(a.id, { hold: true }),
        settle: async () => undefined,
      },
      toasts,
    );
    // Starting a second delete sends the first at once: two can be running.
    deletes.start(
      {
        id: b.id,
        deleted: "Deleted b",
        failed: "x",
        send: box.remove(b.id, { hold: true }),
        settle: async () => undefined,
      },
      toasts,
    );
    const held = box.uploads();
    const settled = settleForCreate(held, deletes);
    await tick();
    expect(box.log).toEqual([`delete ${a.id}`, `delete ${b.id}`]);
    box.gates.get(b.id)?.release();
    await tick();
    let done = false;
    void settled.then(() => {
      done = true;
    });
    await tick();
    expect(done).toBe(false);
    box.gates.get(a.id)?.release();
    expect(await settled).toBe("go");
    expect(await box.create()).toBe(201);
    expect(box.log.indexOf("create")).toBeGreaterThan(box.log.indexOf(`deleted ${a.id} 204`));
    expect(box.log.indexOf("create")).toBeGreaterThan(box.log.indexOf(`deleted ${b.id} 204`));
  });

  it("a failed delete (not NOT_FOUND) means no create: the failure toast with Retry, and the limit", async () => {
    const box = await sandbox(3);
    const deletes = new DelayedDeletes();
    const { toasts, open } = fakeToasts();
    const [first] = box.uploads();
    if (!first) throw new Error("no upload");
    deletes.start(
      {
        id: first.id,
        deleted: "Deleted",
        failed: "Couldn't delete it",
        send: box.remove(first.id, { fail: true }),
        settle: async () => undefined,
      },
      toasts,
    );
    expect(await settleForCreate(box.uploads(), deletes)).toBe("at-limit");
    expect(deletes.isHidden(first.id)).toBe(false);
    expect([...open.values()].map((t) => [t.title, t.action?.children])).toEqual([
      ["Couldn't delete it", "Retry"],
    ]);
    expect(box.log).toEqual([`delete ${first.id}`]);
  });

  it("a create that doesn't need the slot leaves a pending delete and its Undo alone", async () => {
    const box = await sandbox(2);
    const deletes = new DelayedDeletes();
    const { toasts, open } = fakeToasts();
    const [first] = box.uploads();
    if (!first) throw new Error("no upload");
    deletes.start(
      {
        id: first.id,
        deleted: "Deleted",
        failed: "x",
        send: box.remove(first.id),
        settle: async () => undefined,
      },
      toasts,
    );
    expect(await settleForCreate(box.uploads(), deletes)).toBe("go");
    expect(open.size).toBe(1);
    expect(deletes.isHidden(first.id)).toBe(true);
    expect(box.log).toEqual([]);
  });

  it("a pending delete of a demo document frees no slot: at 3 the create isn't sent and its Undo stays", async () => {
    const box = await sandbox(3);
    const deletes = new DelayedDeletes();
    const { toasts, open } = fakeToasts();
    const demo = box.rows().find((row) => row.sourceType === "seed");
    if (!demo) throw new Error("no demo document");
    deletes.start(
      {
        id: demo.id,
        deleted: "Deleted",
        failed: "x",
        send: box.remove(demo.id),
        settle: async () => undefined,
      },
      toasts,
    );
    expect(await settleForCreate(box.uploads(), deletes)).toBe("at-limit");
    expect(open.size).toBe(1);
    expect(box.log).toEqual([]);
  });

  it("with two in flight, one failing, the other's freed slot still lets the create through", async () => {
    const box = await sandbox(3);
    const deletes = new DelayedDeletes();
    const { toasts } = fakeToasts();
    const [a, b] = box.uploads();
    if (!a || !b) throw new Error("no uploads");
    deletes.start(
      {
        id: a.id,
        deleted: "a",
        failed: "a failed",
        send: box.remove(a.id, { fail: true }),
        settle: async () => undefined,
      },
      toasts,
    );
    deletes.start(
      {
        id: b.id,
        deleted: "b",
        failed: "b failed",
        send: box.remove(b.id),
        settle: async () => undefined,
      },
      toasts,
    );
    expect(await settleForCreate(box.uploads(), deletes)).toBe("go");
    expect(await box.create()).toBe(201);
  });

  it("counts NOT_FOUND as done", async () => {
    const box = await sandbox(3);
    const deletes = new DelayedDeletes();
    const { toasts } = fakeToasts();
    const [first] = box.uploads();
    if (!first) throw new Error("no upload");
    box.s.documents.delete(first.id);
    const send = async () => {
      const res = await route(box.s, "documents.delete", { params: { id: first.id } });
      if (res.status === 404) throw Object.assign(new Error("gone"), { code: "NOT_FOUND" });
    };
    deletes.start(
      { id: first.id, deleted: "x", failed: "y", send, settle: async () => undefined },
      toasts,
    );
    expect(await settleForCreate([...box.uploads(), first], deletes)).toBe("go");
  });
});

// ── The mock: documents (U4, A12) and the state registry ─────────────────────────────────────

describe("documents in the mock", () => {
  it("returns what the contract says after a create and an update, incl. a title-only change", async () => {
    const s = store();
    const res = await route(s, "documents.create", {
      body: { title: "Pet policy", content: "Pets are welcome." },
    });
    const created = (await res.json()) as DocumentDetail;
    expect(created.status).toBe("ready");
    const renamed = (await (
      await route(s, "documents.update", { params: { id: created.id }, body: { title: "Pets" } })
    ).json()) as DocumentDetail;
    expect(renamed.content).toBe("Pets are welcome.");
    expect(renamed.chunks[0]?.headingPath).toEqual(["Pets"]);
  });
});

describe("A12: changed since you opened it", () => {
  it("is the title or the text moving, never a status flip or an updatedAt moving alone", () => {
    const opened = {
      title: "Pets",
      content: "# Pets\n\nWelcome.",
      updatedAt: "2026-12-10T15:00:00.000Z",
    };
    expect(changedSince(opened, { ...opened })).toBe(false);
    // Indexing finished (3.2's server may move updated_at when the status flips).
    expect(changedSince(opened, { ...opened, updatedAt: "2026-12-10T15:00:20.000Z" })).toBe(false);
    // Someone else's change, however soon after this tab's own save.
    const newer = { ...opened, updatedAt: "2026-12-10T15:00:00.001Z" };
    expect(changedSince(opened, { ...newer, content: `${opened.content} More.` })).toBe(true);
    expect(changedSince(opened, { ...newer, title: "Pet policy" })).toBe(true);
  });

  it("is never the version before a save, which the database's read cache can bring back", () => {
    const saved = { title: "Pets", content: "New.", updatedAt: "2026-12-10T15:00:20.000Z" };
    const before = { title: "Pet policy", content: "Old.", updatedAt: "2026-12-10T15:00:19.999Z" };
    expect(changedSince(saved, before)).toBe(false);
    expect(changedSince({ ...saved, updatedAt: null }, before)).toBe(false);
  });
});

describe("?docs=indexing (A12; mocks only)", () => {
  it("answers pending without chunks, then ready with chunks after 3 s, keeping updatedAt", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    try {
      const s = store();
      s.docs = "indexing";
      const events: string[] = [];
      s.subscribe((event) => events.push(`${event.type} ${event.id}`));
      const res = await route(s, "documents.create", {
        body: { title: "Pets", content: "# Pets\n\nWelcome." },
      });
      const created = (await res.json()) as DocumentDetail;
      expect(created).toMatchObject({ status: "pending", chunks: [], chunkCount: 0 });
      expect(DocumentDetail.safeParse(created).success).toBe(true);
      vi.advanceTimersByTime(2_999);
      expect(s.documents.get(created.id)?.status).toBe("pending");
      vi.advanceTimersByTime(1);
      const flipped = s.documents.get(created.id);
      expect(flipped).toMatchObject({
        status: "ready",
        chunkCount: 1,
        updatedAt: created.updatedAt,
      });
      expect(flipped?.chunks[0]?.headingPath).toEqual(["Pets"]);
      expect(events).toEqual([`document.changed ${created.id}`, `document.changed ${created.id}`]);
      // A save while indexing: pending again, and only the newest text becomes ready.
      await route(s, "documents.update", {
        params: { id: created.id },
        body: { content: "# Pets\n\nWelcome.\n\n## Fees\n\nNone." },
      });
      expect(s.documents.get(created.id)?.status).toBe("pending");
      vi.advanceTimersByTime(3_000);
      expect(s.documents.get(created.id)?.chunkCount).toBe(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("?docs=elsewhere: another tab saves the first opened document a few seconds later, once", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    try {
      const s = store();
      s.docs = "elsewhere";
      const events: string[] = [];
      s.subscribe((event) => events.push(event.type));
      const seed = [...s.documents.values()][0];
      if (!seed) throw new Error("no seed");
      await route(s, "documents.get", { params: { id: seed.id } });
      await route(s, "documents.get", { params: { id: seed.id } });
      vi.advanceTimersByTime(3_999);
      expect(s.documents.get(seed.id)?.content).toBe(seed.content);
      vi.advanceTimersByTime(1);
      const changed = s.documents.get(seed.id);
      expect(changed?.content.endsWith("Updated in another tab.\n")).toBe(true);
      expect(changed?.title).toBe(seed.title);
      expect(DocumentDetail.safeParse(changed).success).toBe(true);
      expect(events).toEqual(["document.changed"]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("without the scenario answers ready at once (no simulated processing)", async () => {
    const s = store();
    const created = (await (
      await route(s, "documents.create", { body: { title: "T", content: "Text." } })
    ).json()) as DocumentDetail;
    expect(created.status).toBe("ready");
    expect(created.chunkCount).toBe(1);
  });
});

describe("the knowledge state registry", () => {
  it("has 43 unique states, each with a title, a description and a build", () => {
    const ids = KNOWLEDGE_STATES.map((state) => state.id);
    expect(ids).toHaveLength(43);
    expect(new Set(ids).size).toBe(ids.length);
    for (const state of KNOWLEDGE_STATES) {
      expect(state.title.length).toBeGreaterThan(0);
      expect(state.description.length).toBeGreaterThan(0);
      expect(/^[a-z-]+$/.test(state.id)).toBe(true);
      expect(() => state.build()).not.toThrow();
    }
  });
});
