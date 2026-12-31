import { expect, test } from "@playwright/test";
import { contextFor, openPage, watch } from "../src/browser";
import { heightOf } from "../src/pictures";
import { readPlan } from "../src/plan";
import { textProblems } from "../src/texts";

/**
 * Larger text: nothing cut or overlapping at Text size S, M and L, and at Chrome's own "Large" (the
 * project `text-large`), at three widths. One page of each kind; the pictures show the rest at M.
 */

const state = (path: string) => `/__preview/${path}${path.includes("?") ? "&" : "?"}bar=off`;
const PAGES = [
  "/",
  "/app/pipeline",
  "/app/pipeline?panel=ai",
  state("pipeline/table"),
  state("pipeline/drawer"),
  "/app/catalog",
  state("catalog/table"),
  state("catalog/editor"),
  state("catalog/filters-sheet"),
  "/app/knowledge",
  state("knowledge/doc-chunks"),
  state("knowledge/doc-edit-own"),
  state("calendar/week"),
  state("calendar/week-headers-full"),
  state("calendar/agenda"),
  state("calendar/booking"),
  state("calendar/booking-reschedule-times"),
  state("calendar/hours"),
  state("calendar/exception-warning"),
  "/app/insights",
  state("chat/approval?host=drawer"),
  state("chat/property-cards?host=drawer"),
  state("chat/slot-picker"),
  state("client-site/booking-form"),
  state("errors/no-session"),
];

/**
 * Found, and waiting for the owner: named in every run's report. The rest of the page is still judged,
 * and once it's put right this entry fails, so that it goes.
 */
const KNOWN = [
  {
    project: "text-large",
    test: `${state("catalog/filters-sheet")} at 390 px`,
    why: "the filters' buttons lie over the fields that scroll under them",
    says: [
      "Text size M: overlapping: “16 properties” and “–”",
      "Text size M: overlapping: “16 properties” and “sq ft”",
      "Text size M: overlapping: “Clear filters” and “sq ft”",
    ],
  },
];
const plan = readPlan();

for (const width of [390, 768, 1440]) {
  for (const address of PAGES) {
    // The filters open as a sheet on phones only.
    if (address.includes("filters-sheet") && width !== 390) continue;
    test(`${address} at ${width} px`, async ({ browser }, { project, title, annotations }) => {
      const look = { width, height: heightOf(width), theme: "dark" } as const;
      const context = await contextFor(browser, look, { standIns: plan.standIns });
      const page = await context.newPage();
      const problems = watch(page);
      await openPage(page, plan.now + address, null);
      for (const text of project.name === "text-large" ? ["m"] : ["m", "s", "l"]) {
        await page.evaluate((size) => {
          document.documentElement.dataset.text = size;
          dispatchEvent(new Event("resize"));
        }, text);
        await page.waitForTimeout(350);
        const found = await textProblems(page);
        problems.push(...found.map((problem) => `Text size ${text.toUpperCase()}: ${problem}`));
      }
      await context.close();
      const known = KNOWN.find((one) => one.project === project.name && one.test === title);
      if (known) annotations.push({ type: "known", description: known.why });
      expect(problems).toEqual(known?.says ?? []);
    });
  }
}
