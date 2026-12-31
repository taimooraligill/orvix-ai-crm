import { expect, test } from "@playwright/test";
import { contextFor, openPage, still, watch } from "../src/browser";
import { readPlan } from "../src/plan";
import { plant, showingProblems, showingsSeen, WEEK } from "../src/showings";

/**
 * The showings at every eighth width from 768 to 1920 px: `pnpm e2e:visual --sweep`, when a step
 * touches the calendar, the side bar or the assistant's panel (PLAN 1.14).
 */

/** Costs most of a frame when software draws it, and moves nothing. */
const PLAIN =
  "*, *::before, *::after { backdrop-filter: none !important; filter: none !important; box-shadow: none !important; background-image: none !important }";
const plan = readPlan();

for (const panel of ["", "&panel=ai"]) {
  for (const agent of ["", "&agent=priya-raman"]) {
    // A quarter of the widths each, so that no page is resized for a minute.
    for (const from of [768, 1056, 1344, 1632]) {
      const name = `${panel ? "assistant open" : "no panel"}, ${agent ? "one agent" : "all agents"}`;
      test(`sweep: ${name}, from ${from} px`, async ({ browser }) => {
        const look = { width: from, height: 360, theme: "light", touch: false } as const;
        const context = await contextFor(browser, look, { standIns: plan.standIns });
        await plant(context);
        const page = await context.newPage();
        const found = watch(page);
        await openPage(
          page,
          `${plan.now}/app/calendar?week=${WEEK}&view=week${panel}${agent}`,
          null,
        );
        await page.addStyleTag({ content: PLAIN });
        const last = from === 1632 ? 1920 : from + 280;
        for (let width = from; width <= last; width += 8) {
          await page.setViewportSize({ width, height: 360 });
          await still(page);
          const problems = showingProblems(await showingsSeen(page));
          found.push(...problems.map((problem) => `${width} px: ${problem}`));
        }
        await context.close();
        expect(found).toEqual([]);
      });
    }
  }
}
