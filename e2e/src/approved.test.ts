import { describe, expect, it } from "vitest";
import { decide, FIRST_APPROVED, type Job, readApproved } from "./approved";

/** Without the network: what GitHub would answer is made up here. */
const COMMIT = "b".repeat(40);
const job = (name: string, conclusion: string | null = "success"): Job => ({
  name,
  status: conclusion === null ? "in_progress" : "completed",
  conclusion,
});
const FOUR = [1, 2, 3, 4].map((n) => job(`pictures (${n})`));

describe("which commit may be the approved one", () => {
  it("reads the real file", () => {
    expect(readApproved().commit).toMatch(/^[0-9a-f]{40}$/);
  });

  it("takes the first one as the owner approved it", () => {
    expect(decide(FIRST_APPROVED, false, [])).toEqual({ is: "first" });
  });

  it("takes a commit on main whose own picture jobs were green", () => {
    expect(decide(COMMIT, true, [job("verify", "failure"), ...FOUR])).toEqual({ is: "green" });
  });

  it.each([
    ["isn't on main", false, FOUR, "it isn't on main"],
    ["has no picture job", true, [job("verify")], "it has no picture job"],
    [
      "had a red one",
      true,
      [...FOUR.slice(1), job("pictures (1)", "failure")],
      "pictures (1) ended with failure",
    ],
    [
      "had one that was stopped",
      true,
      [...FOUR.slice(1), job("pictures (1)", "cancelled")],
      "pictures (1) ended with cancelled",
    ],
  ])("refuses one that %s", (_, onMain, jobs, why) => {
    expect(decide(COMMIT, onMain, jobs)).toEqual({ is: "refused", why });
  });

  it("never says it passed when nobody could answer", () => {
    expect(decide(COMMIT, true, { failed: "GitHub didn't answer" })).toEqual({
      is: "not checked",
      why: "GitHub didn't answer",
    });
    expect(decide(COMMIT, true, [...FOUR.slice(1), job("pictures (1)", null)])).toEqual({
      is: "not checked",
      why: "pictures (1) is still running",
    });
  });
});
