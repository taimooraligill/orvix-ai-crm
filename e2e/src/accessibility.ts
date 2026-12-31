import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import type { Page } from "@playwright/test";
import type { Theme } from "./pictures";

/** axe on a page: nothing serious or critical (design-system §15). */

const AXE = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");

export async function accessibility(page: Page, theme: Theme): Promise<string[]> {
  await page.evaluate(AXE);
  return page.evaluate(async (dark) => {
    const { axe } = window as unknown as { axe: typeof import("axe-core") };
    const { violations } = await axe.run(document, {
      resultTypes: ["violations"],
      // The page is the same in both themes, apart from its colours.
      ...(dark ? {} : { runOnly: { type: "rule" as const, values: ["color-contrast"] } }),
    });
    return violations
      .filter(({ impact }) => impact === "serious" || impact === "critical")
      .map(({ id, impact, nodes }) => {
        const where = nodes[0]?.target.join(" ") ?? "";
        return `axe: ${id} (${impact}), ${nodes.length}×, first at ${where}`;
      });
  }, theme === "dark");
}
