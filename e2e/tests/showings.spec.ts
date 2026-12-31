import { expect, test } from "@playwright/test";
import { contextFor, openPage, still, watch } from "../src/browser";
import { readPlan } from "../src/plan";
import { plant, showingProblems, showingsSeen, WEEK } from "../src/showings";

/**
 * The showings in the week view, in the ten layouts of 1.11c (narrowest day column first), with a
 * mouse and by touch, for all agents and for one.
 */

interface Layout {
  readonly name: string;
  readonly width: number;
  readonly rail?: "expanded";
  readonly panel?: "ai" | "appearance";
  /** The assistant is open as well. */
  readonly both?: true;
}
const LAYOUTS: readonly Layout[] = [
  { name: "768 px, side bar open", width: 768, rail: "expanded" },
  { name: "1280 px, assistant open", width: 1280, panel: "ai" },
  { name: "1680 px, both panels", width: 1680, panel: "appearance", both: true },
  { name: "768 px", width: 768 },
  { name: "1024 px, side bar open", width: 1024, rail: "expanded" },
  { name: "1440 px, assistant open", width: 1440, panel: "ai" },
  { name: "1024 px", width: 1024 },
  { name: "1280 px", width: 1280 },
  { name: "1440 px", width: 1440 },
  { name: "1920 px", width: 1920 },
];
const plan = readPlan();

for (const touch of [false, true]) {
  for (const { name, width, rail, panel, both } of LAYOUTS) {
    test(`showings: ${name}, ${touch ? "touch" : "mouse"}`, async ({ browser }) => {
      const look = {
        width,
        height: 900,
        theme: "light",
        touch,
        ...(rail ? { rail } : {}),
      } as const;
      const context = await contextFor(browser, look, { standIns: plan.standIns });
      await plant(context);
      const found: string[] = [];
      let judged = 0;
      for (const agent of ["", "&agent=priya-raman"]) {
        const page = await context.newPage();
        const problems = watch(page);
        const address = `/app/calendar?week=${WEEK}&view=week${panel ? `&panel=${panel}` : ""}`;
        await openPage(page, plan.now + address + agent, null);
        if (both) {
          await page.keyboard.press("Alt+KeyJ");
          await expect(page.getByRole("textbox", { name: /message|ask/i })).toBeVisible();
        }
        await still(page);
        const seen = await showingsSeen(page);
        judged += seen.length;
        const who = agent ? "one agent" : "all agents";
        found.push(...problems, ...showingProblems(seen).map((problem) => `${who}: ${problem}`));
        await page.close();
      }
      await context.close();
      test.info().annotations.push({ type: "judged", description: String(judged) });
      expect(found).toEqual([]);
    });
  }
}
