import { describe, expect, it } from "vitest";
import chatCopy from "../chat/copy.ts?raw";
import type { OrvixBrand } from "./brand-types";
import { bookingContact, demoNotice, type NoticePlace } from "./site";

/** The notice about personal data and the sample details (ADR-0023). */

const sample = { name: "Demo Visitor", email: "visitor@example.com", phone: "+1 (404) 555-0199" };
const brand = (site: unknown, sampleContact: OrvixBrand["sampleContact"] = sample) =>
  ({ site, sampleContact }) as Pick<OrvixBrand, "site" | "sampleContact">;
const PLACES: NoticePlace[] = ["chat", "booking", "record", "upload"];

describe("what follows a vertical's site", () => {
  it("a demo shows the notice everywhere, and its form opens with the sample details", () => {
    for (const place of PLACES) expect(demoNotice(brand("demo"), place)).toMatch(/^Demo: .*please/);
    expect(bookingContact(brand("demo"))).toEqual(sample);
    expect(bookingContact(brand("demo", { ...sample, phone: null }))).toMatchObject({ phone: "" });
  });

  it("a client's site shows no notice, and its form opens empty even with sample details", () => {
    for (const place of PLACES) expect(demoNotice(brand("business"), place)).toBeNull();
    expect(bookingContact(brand("business"))).toEqual({ name: "", email: "", phone: "" });
  });

  it("anything else fails to the safe side: the notice, and no sample details", () => {
    for (const site of [null, undefined, "", "Business", "live"]) {
      for (const place of PLACES) expect(demoNotice(brand(site), place)).not.toBeNull();
      expect(bookingContact(brand(site))).toEqual({ name: "", email: "", phone: "" });
    }
  });
});

/**
 * Every place where someone can type or upload, and its notice; `null` with the reason why not. A new
 * field must be added here, in the order of the file.
 */
const FIELDS: Record<string, readonly (NoticePlace | null)[]> = {
  // Chat text goes to the AI provider.
  "app/chat/workspace-chat.tsx": ["chat"],
  "app/landing/hero-assistant.tsx": ["chat"],
  "ui/chat/panel.tsx": ["chat"],
  "ui/chat/composer.tsx": ["chat"],
  // Name, email and phone are stored with the booking.
  "ui/chat/approval-card.tsx": ["booking", "booking", "booking"],
  // Records are stored, and the assistant reads them.
  "app/catalog/editor.tsx": Array(7).fill("record"),
  "app/knowledge/editor.tsx": ["record", "record"],
  // The note is stored; the other field holds one part of a date.
  "app/calendar/exception-sheet.tsx": ["record", null],
  "app/knowledge/screen.tsx": ["upload"],
  "ui/components/upload-capsule.tsx": ["upload"],
  // Searches and filters are neither stored nor sent to a provider.
  "app/pipeline/filters.tsx": [null],
  "app/catalog/filters.tsx": [null, null],
  "app/shell/workspace.tsx": [null],
  "app/shell/command-menu.tsx": [null],
  "ui/components/command.tsx": [null],
  // A slider over the chart's days.
  "app/insights/chart.tsx": [null],
  // The parts that the fields above are made of; numbers and times only for the last two.
  "ui/components/field.tsx": [null],
  "ui/components/stepper.tsx": [null],
  "ui/components/time-picker.tsx": [null],
};

/** The sources by the names above, except the preview pages and the tests. */
const SOURCES = Object.fromEntries(
  Object.entries({
    ...import.meta.glob<string>("../**/*.tsx", { query: "?raw", import: "default", eager: true }),
    ...import.meta.glob<string>("../../../../../packages/ui/src/**/*.tsx", {
      query: "?raw",
      import: "default",
      eager: true,
    }),
  })
    .map(([file, text]): [string, string] => [
      file
        .replace(/^(?:\.\.\/)+packages\/ui\/src\//, "ui/")
        .replace(/^\.\.\//, "app/")
        .replace(/^\.\//, "app/shell/"),
      text,
    ])
    .filter(([file]) => !/\.test\.|\/(?:preview|browser|test)\//.test(file)),
);
const FIELD =
  /<(?:\w+\.)?(?:Input|Textarea|Composer|ChatPanel|UploadCapsule|CommandMenu|input|textarea)(?=[\s>/])|contentEditable/g;

function textFields(): Record<string, number> {
  const found: Record<string, number> = {};
  for (const [file, text] of Object.entries(SOURCES)) {
    // Without comments: they name the parts too.
    const count = text.replace(/\/\*[\s\S]*?\*\//g, "").match(FIELD)?.length ?? 0;
    if (count > 0) found[file] = count;
  }
  return found;
}

describe("every text field has a decision about the notice", () => {
  it("lists each field of each file", () => {
    const decided = Object.fromEntries(
      Object.entries(FIELDS).map(([file, places]) => [file, places.length]),
    );
    expect(textFields()).toEqual(decided);
  });

  it("the app's files with a notice ask for that place's words", () => {
    for (const [file, places] of Object.entries(FIELDS)) {
      const place = places.find((one) => one !== null);
      if (!place || !file.startsWith("app/")) continue;
      // The chat's words come with its copy (`chat/copy.ts`).
      expect(SOURCES[file], file).toContain(
        place === "chat" ? "composerNotice" : `demoNotice(brand, "${place}")`,
      );
    }
    expect(chatCopy).toContain('demoNotice(brand, "chat")');
    expect(chatCopy).toContain('demoNotice(brand, "booking")');
  });
});
