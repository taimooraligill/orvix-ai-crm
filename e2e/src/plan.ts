import { readFileSync } from "node:fs";
import type { Picture } from "./pictures";

/** What `run.ts` hands to Playwright's workers, as a file: they are processes of their own. */
export interface RunPlan {
  /** Where this run keeps its pictures, results and logs. */
  readonly folder: string;
  /** The new version's address, and the approved one's. */
  readonly now: string;
  readonly before: string | null;
  readonly standIns: boolean;
  /** Where the approved pictures are kept on the laptop; `null` in CI, which draws them each time. */
  readonly kept: string | null;
  readonly pictures: readonly Picture[];
  /** IDs the approved version has too. */
  readonly inBoth: readonly string[];
  /** axe and the tap areas, on the page of each picture. */
  readonly checks: boolean;
}

let plan: RunPlan | undefined;
export function readPlan(): RunPlan {
  const file = process.env.ORVIX_RUN;
  if (!file) throw new Error("Start the pictures with `pnpm e2e:visual`, not with Playwright.");
  plan ??= JSON.parse(readFileSync(file, "utf8")) as RunPlan;
  return plan;
}
