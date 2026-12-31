import { expect, test } from "@playwright/test";
import { contextFor, openPage, watch } from "../src/browser";
import { heightOf } from "../src/pictures";
import { readPlan } from "../src/plan";

/**
 * The notice about personal data (ADR-0023): its words, before the one field it describes, and none on
 * a client's own site, whose booking form is empty. How it looks is in the pictures.
 */

const CHAT = "Demo: please don't enter real personal details.";
const BOOKING =
  "Demo: these are sample details. Change them if you like, but please don't enter your real ones.";
const RECORD = "Demo: please don't enter real people's details or anything private.";
const UPLOAD = "Demo: please don't add files with real people's details or anything private.";
const SAMPLE = ["Demo Visitor", "visitor@example.com", "+1 (404) 555-0199"];
const NAME = 'input[name="name"]';
const FILE = '[data-slot="upload-area"] button';

interface Place {
  readonly name: string;
  readonly address: string;
  /** The first field it's about. */
  readonly field: string;
  /** `null`: no notice at all. */
  readonly words: string | null;
  /** What the booking form holds. */
  readonly form?: readonly string[];
}
const state = (path: string) => `/__preview/${path}${path.includes("?") ? "&" : "?"}bar=off`;
const PLACES: readonly Place[] = [
  { name: "the landing page", address: "/", field: "textarea", words: CHAT },
  { name: "the assistant", address: "/app/pipeline?panel=ai", field: "textarea", words: CHAT },
  ...["", "?host=drawer"].map((host) => ({
    name: `the booking form${host}`,
    address: state(`chat/approval${host}`),
    field: NAME,
    words: BOOKING,
    form: SAMPLE,
  })),
  {
    name: "a new property",
    address: state("catalog/editor-new"),
    field: "#field-title",
    words: RECORD,
  },
  {
    name: "a new document",
    address: state("knowledge/doc-new"),
    field: "#field-title",
    words: RECORD,
  },
  {
    name: "a note on time off",
    address: state("calendar/exception-new"),
    field: "#field-note",
    words: RECORD,
  },
  { name: "uploads", address: "/app/knowledge", field: FILE, words: UPLOAD },
  ...["", "?host=drawer"].flatMap((host) => [
    {
      name: `a client's chat${host}`,
      address: state(`client-site/chat${host}`),
      field: "textarea",
      words: null,
    },
    {
      name: `a client's booking form${host}`,
      address: state(`client-site/booking-form${host}`),
      field: NAME,
      words: null,
      form: ["", "", ""],
    },
  ]),
  {
    name: "a client's uploads",
    address: state("client-site/uploads"),
    field: FILE,
    words: null,
  },
];
const plan = readPlan();

for (const width of [390, 1440]) {
  for (const { name, address, field, words, form } of PLACES) {
    test(`notice: ${name} at ${width} px`, async ({ browser }) => {
      const look = { width, height: heightOf(width), theme: "dark" } as const;
      const context = await contextFor(browser, look, { standIns: plan.standIns });
      const page = await context.newPage();
      const problems = watch(page);
      await openPage(page, plan.now + address, null);

      const first = page.locator(field).filter({ visible: true }).first();
      await expect(first).toBeVisible();
      const notices = page.locator('[data-slot="demo-notice"]').filter({ visible: true });
      if (words === null) {
        await expect(notices).toHaveCount(0);
      } else {
        const notice = notices.filter({ hasText: words });
        await expect(notice).toHaveCount(1);
        await expect(notice).toHaveText(words);
        await expect(notice.locator("a, button")).toHaveCount(0);
        const told = await notice.evaluate((el) => {
          const by = [...document.querySelectorAll("[aria-describedby]")].filter((one) =>
            one.getAttribute("aria-describedby")?.split(" ").includes(el.id),
          );
          const following = Node.DOCUMENT_POSITION_FOLLOWING;
          return {
            describes: by.length,
            before: by.every((one) => (el.compareDocumentPosition(one) & following) !== 0),
          };
        });
        expect(told).toEqual({ describes: 1, before: true });
        const id = await notice.getAttribute("id");
        expect((await first.getAttribute("aria-describedby"))?.split(" ")).toContain(id);
      }
      if (form) {
        const inputs = page.locator('[data-slot="approval-card"] input');
        expect(
          await inputs.evaluateAll((all) => all.map((one) => (one as HTMLInputElement).value)),
        ).toEqual(form);
      }
      await context.close();
      expect(problems).toEqual([]);
    });
  }
}
