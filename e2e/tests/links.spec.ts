import { expect, test } from "@playwright/test";
import { contextFor, openPage, watch } from "../src/browser";
import { readPlan } from "../src/plan";

/**
 * Malformed links (ADR-0021 C7): a switch the page can't read does nothing. No sheet opens, no error
 * shows, and the page has the rows it has without it. Good switches beside it still work. The plain
 * pages come first: they show that the numbers are right.
 */

const LINKS: readonly (readonly [address: string, rows: number, clear?: true])[] = [
  ["/app/catalog", 24],
  ["/app/knowledge", 8],
  ["/app/pipeline", 30],
  ["/app/calendar", 6],
  ["/app/catalog?item=not-an-id", 24],
  ["/app/catalog?sort=bogus", 24],
  // The price is backwards, the kind of price is right: its filter stays.
  ["/app/catalog?price=9..1&interval=one_time", 16, true],
  ["/app/catalog?category=Not%20A%20Slug", 24],
  ["/app/catalog?f.bedrooms=abc", 24],
  ["/app/catalog?q=%20%20", 24],
  ["/app/catalog?view=list", 24],
  ["/app/catalog?view=table&sort=bogus", 24],
  ["/app/knowledge?doc=not-an-id", 8],
  ["/app/pipeline?lead=not-an-id", 30],
  ["/app/pipeline?view=table&sort=bogus", 30],
  ["/app/pipeline?view=bogus", 30],
  ["/app/pipeline?urgency=huge", 30],
  ["/app/pipeline?stage=nope&view=table", 30],
  ["/app/calendar?booking=not-an-id", 6],
  ["/app/calendar?week=2026-99-99", 6],
];
const ROWS = '[data-flip-key], [data-row], [data-slot="board-card"], [data-open-booking]';
const plan = readPlan();

for (const [address, rows, clear = false] of LINKS) {
  test(`link ${address}`, async ({ browser }) => {
    const look = { width: 1440, height: 900, theme: "dark" } as const;
    const context = await contextFor(browser, look, { standIns: plan.standIns });
    const page = await context.newPage();
    const problems = watch(page);
    await openPage(page, plan.now + address, null);
    await expect(page.locator(ROWS)).toHaveCount(rows);
    await expect(page.locator('[role="dialog"][data-open]')).toHaveCount(0);
    await expect(page.locator("main")).not.toContainText(/went wrong|couldn.t load|unavailable/i);
    await expect(page.getByRole("button", { name: /clear filters/i })).toHaveCount(clear ? 1 : 0);
    await context.close();
    expect(problems).toEqual([]);
  });
}
