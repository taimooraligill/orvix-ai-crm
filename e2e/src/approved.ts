import { execFile, execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import { type Approved, parseApproved } from "./verdict";
import { REPO } from "./versions";

/**
 * The approved commit can't move by mistake (ADR-0024 §3): after the first one, only to a commit on
 * `main` whose own picture jobs were green. GitHub knows that; without it the answer is "not checked".
 */

/** 1.14b's first commit. The owner approved it by hand: its own run had no picture job yet. */
export const FIRST_APPROVED = "29cba7133cac6797e9fc1ab6b640124a766cde1e";
/** What `ci.yml` calls its picture jobs: `pictures (1)` to `pictures (4)`. */
export const JOB = /^pictures\b/;

export const readApproved = (): Approved =>
  parseApproved(JSON.parse(readFileSync(join(REPO, "e2e/approved.json"), "utf8")));

export interface Job {
  readonly name: string;
  readonly status: string;
  readonly conclusion: string | null;
}

export type Answer =
  | { readonly is: "first" | "green" }
  | { readonly is: "refused"; readonly why: string }
  | { readonly is: "not checked"; readonly why: string };

/** The rule itself. `jobs` is what GitHub answered, or why it didn't. */
export function decide(
  commit: string,
  onMain: boolean,
  jobs: readonly Job[] | { readonly failed: string },
): Answer {
  if (commit === FIRST_APPROVED) return { is: "first" };
  if (!onMain) return { is: "refused", why: "it isn't on main" };
  if ("failed" in jobs) return { is: "not checked", why: jobs.failed };
  const pictures = jobs.filter((job) => JOB.test(job.name));
  if (pictures.length === 0) return { is: "refused", why: "it has no picture job" };
  const open = pictures.find((job) => job.status !== "completed");
  if (open) return { is: "not checked", why: `${open.name} is still running` };
  const bad = pictures.find((job) => job.conclusion !== "success");
  if (bad) return { is: "refused", why: `${bad.name} ended with ${bad.conclusion}` };
  return { is: "green" };
}

function isOnMain(commit: string): boolean {
  try {
    execFileSync("git", ["merge-base", "--is-ancestor", commit, "origin/main"], {
      cwd: REPO,
      stdio: "ignore",
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * Through `gh`, which has a login on the laptop and a token in CI (`GITHUB_TOKEN`): GitHub answers
 * only 60 questions an hour without one, and a used-up hour meant "not checked" (1.14b).
 */
async function jobsOf(commit: string): Promise<readonly Job[] | { failed: string }> {
  const remote = execFileSync("git", ["remote", "get-url", "origin"], {
    cwd: REPO,
    encoding: "utf8",
  });
  const repo = /github\.com[/:]([\w.-]+\/[\w.-]+?)(?:\.git)?\s*$/.exec(remote)?.[1];
  if (!repo) return { failed: "origin isn't on GitHub" };
  try {
    const { stdout } = await promisify(execFile)(
      "gh",
      ["api", `repos/${repo}/commits/${commit}/check-runs?per_page=100`],
      { timeout: 8000, maxBuffer: 16 * 1024 * 1024 },
    );
    return (JSON.parse(stdout) as { check_runs: Job[] }).check_runs;
  } catch (error) {
    const said = String((error as { stderr?: string }).stderr ?? "");
    const status = /HTTP \d+/.exec(said)?.[0];
    if ((error as { code?: unknown }).code === "ENOENT") return { failed: "`gh` isn't installed" };
    return { failed: status ? `GitHub answered ${status}` : "GitHub didn't answer" };
  }
}

export async function checkApproved(commit: string): Promise<Answer> {
  if (commit === FIRST_APPROVED) return decide(commit, true, []);
  const onMain = isOnMain(commit);
  return decide(commit, onMain, onMain ? await jobsOf(commit) : []);
}
