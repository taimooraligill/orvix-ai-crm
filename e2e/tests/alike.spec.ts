import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { fileOf } from "../src/pictures";
import { readPlan } from "../src/plan";
import { maybeAlike } from "../src/verdict";

/**
 * States that can't be told apart at any size: a hint for whoever reads the run, never a failure.
 * Same bytes won't do, because a picture drawn twice may differ in the edge of an icon.
 */

const plan = readPlan();
const pathOf = (id: string) => join(plan.folder, "after", fileOf(id));

/** The two rules of `pictures.spec.ts`; `run.ts` has the file of that name looked up in `after`. */
function same(a: string, b: string): boolean {
  try {
    const png = readFileSync(pathOf(a));
    expect(png).toMatchSnapshot([fileOf(b)], { threshold: 0.01, maxDiffPixels: 40 });
    expect(png).toMatchSnapshot([fileOf(b)], { threshold: 0.1, maxDiffPixels: 0 });
    return true;
  } catch {
    return false;
  }
}

test("states that look the same", () => {
  const sizes = new Map(
    plan.pictures
      .filter(({ id }) => existsSync(pathOf(id)))
      .map(({ id }) => [id, statSync(pathOf(id)).size]),
  );
  // Without this, pictures it can't find would only look different.
  const [any = ""] = sizes.keys();
  expect(same(any, any), "a picture is the same as itself").toBe(true);
  for (const [a, b, looks] of maybeAlike(sizes)) {
    if (looks.every((look) => same(`${a}@${look}`, `${b}@${look}`))) {
      test.info().annotations.push({ type: "alike", description: `${a}, ${b}` });
    }
  }
});
