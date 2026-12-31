/**
 * What the pictures mean (ADR-0024): every difference must be listed in `approved.json`, and
 * everything listed there must be different. No browser, no files and no network here.
 */

/** Pixels that differ under the two rules; `size` when the pictures aren't equally large. */
export interface Difference {
  /** At tolerance 0.1: none may differ. Words, icons, 1 px. */
  readonly strong: number;
  /** At tolerance 0.01: 40 may differ, and that counts as 0 here. Colour steps. */
  readonly faint: number;
  readonly size?: string;
}

export interface Result {
  readonly id: string;
  /** `new`: the approved version doesn't have it. `failed`: it couldn't be drawn. */
  readonly status: "same" | "changed" | "new" | "failed";
  readonly difference: Difference | null;
  /** The first difference of a picture that was drawn again. */
  readonly redrawn: Difference | null;
  /** Tries that got stuck, each with its reason. */
  readonly stuck: readonly string[];
  /** What else was wrong on the page: a real photo asked for, a script error, axe, a small tap area. */
  readonly problems: readonly string[];
  readonly ms: number;
}

/** One approved line: a picture's ID, or several with `*` (`catalog/error@*`). */
export interface Listed {
  readonly pictures: string;
  readonly reason: string;
}

export interface Approved {
  /** The version the new one is compared with. */
  readonly commit: string;
  readonly changed: readonly Listed[];
  readonly new: readonly Listed[];
  readonly gone: readonly Listed[];
}

const COMMIT = /^[0-9a-f]{40}$/;

export function parseApproved(json: unknown): Approved {
  const fail = (what: string): never => {
    throw new Error(`e2e/approved.json: ${what}`);
  };
  if (typeof json !== "object" || json === null) return fail("isn't an object.");
  const { commit, ...lists } = json as Record<string, unknown>;
  if (typeof commit !== "string" || !COMMIT.test(commit)) {
    return fail("`commit` must be a full commit ID.");
  }
  const listed = (name: string): Listed[] => {
    const list = lists[name];
    if (!Array.isArray(list)) return fail(`\`${name}\` must be a list.`);
    return list.map((item: Partial<Listed>) => {
      if (typeof item?.pictures !== "string" || item.pictures === "") {
        return fail(`every line of \`${name}\` names its \`pictures\`.`);
      }
      if (typeof item.reason !== "string" || item.reason.trim().length < 5) {
        return fail(`${item.pictures} needs a reason.`);
      }
      return { pictures: item.pictures, reason: item.reason };
    });
  };
  for (const name of Object.keys(lists)) {
    if (!["changed", "new", "gone"].includes(name)) fail(`has no list called \`${name}\`.`);
  }
  return { commit, changed: listed("changed"), new: listed("new"), gone: listed("gone") };
}

/** `*` stands for anything; the rest is taken as it is. */
export function matches(pictures: string, id: string): boolean {
  const pattern = pictures
    .split("*")
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
    .join(".*");
  return new RegExp(`^${pattern}$`).test(id);
}

export interface Verdict {
  /** One line each; none of them means that everything is as approved. */
  readonly problems: readonly string[];
  /** Worth knowing, but no reason to fail: redraws, stuck tries. */
  readonly notes: readonly string[];
  readonly counts: Readonly<Record<Result["status"], number>>;
}

/** `verdict.json`: what `run.ts` writes and the sheet reads. */
export interface Report extends Verdict {
  /** Found before, and waiting for the owner. */
  readonly waiting: readonly string[];
  /** How long each part took, in ms. */
  readonly times: Readonly<Record<string, number>>;
  /** How many pages the parts without pictures looked at; missing when they didn't run. */
  readonly looked: Readonly<Partial<Record<"checks" | "showings" | "text", number>>>;
  readonly results: readonly Result[];
}

export const inWords = ({ strong, faint, size }: Difference): string =>
  size ?? `${strong} px at 0.1, ${faint === 0 ? "at most 40" : faint} px at 0.01`;

/**
 * `ids` are the pictures each version has; `results` can be a part of the new one's (one machine's
 * share), so a listed line is judged only by the pictures that were drawn.
 */
export function judge(
  results: readonly Result[],
  approved: Approved,
  ids: { readonly before: readonly string[]; readonly after: readonly string[] },
): Verdict {
  const problems: string[] = [];
  const notes: string[] = [];
  const counts = { same: 0, changed: 0, new: 0, failed: 0 };
  const listed = (list: readonly Listed[], id: string) =>
    list.some((line) => matches(line.pictures, id));

  for (const result of results) {
    counts[result.status]++;
    const { id, difference, redrawn } = result;
    for (const problem of result.problems) problems.push(`${id}: ${problem}`);
    for (const reason of result.stuck)
      notes.push(`${id}: got stuck and was tried again (${reason})`);
    if (redrawn) {
      const came = difference ? `it came back: ${inWords(difference)}` : "it didn't come back";
      notes.push(`${id}: drawn again (${inWords(redrawn)}); ${came}`);
    }
    if (result.status === "changed" && !listed(approved.changed, id)) {
      problems.push(`${id}: changed, not listed (${difference ? inWords(difference) : "?"})`);
    }
    if (result.status === "same" && listed(approved.changed, id)) {
      problems.push(`${id}: listed as changed, but it's the same`);
    }
    if (result.status === "new" && !listed(approved.new, id)) {
      problems.push(`${id}: new, not listed`);
    }
    if (result.status === "failed") problems.push(`${id}: couldn't be drawn`);
  }

  const [before, after] = [new Set(ids.before), new Set(ids.after)];
  for (const id of ids.before) {
    if (!after.has(id) && !listed(approved.gone, id)) problems.push(`${id}: gone, not listed`);
  }
  const all = { changed: ids.after, new: ids.after, gone: ids.before };
  for (const name of ["changed", "new", "gone"] as const) {
    for (const line of approved[name]) {
      const found = all[name].filter((id) => matches(line.pictures, id));
      if (found.length === 0) problems.push(`${line.pictures}: listed as ${name}, but no picture`);
      for (const id of found) {
        if (name === "new" && before.has(id)) problems.push(`${id}: listed as new, but it isn't`);
        if (name === "gone" && after.has(id))
          problems.push(`${id}: listed as gone, but it's there`);
      }
    }
  }
  return { problems, notes, counts };
}

/** Drawing one picture twice moved the size of its file by up to 1,096 bytes (1.14b). */
const NEAR = 2_000;

/**
 * Pairs of states whose pictures may be the same at every size and in every theme they have, by the
 * size of their files. `alike.spec.ts` compares those: one of the two may not show what it says, as
 * `pipeline/drawer-source`, which was the plain drawer (1.14b).
 */
export function maybeAlike(sizes: ReadonlyMap<string, number>): [string, string, string[]][] {
  const states = new Map<string, Map<string, number>>();
  for (const [id, size] of sizes) {
    const [name = "", look = ""] = id.split("@");
    states.set(name, (states.get(name) ?? new Map<string, number>()).set(look, size));
  }
  const near = (a: ReadonlyMap<string, number>, b: ReadonlyMap<string, number>) =>
    a.size === b.size &&
    [...a].every(([look, size]) => Math.abs(size - (b.get(look) ?? Infinity)) <= NEAR);
  const all = [...states];
  return all.flatMap(([name, looks], i) =>
    all
      .slice(i + 1)
      .filter(([, others]) => near(looks, others))
      .map(([other]): [string, string, string[]] => [name, other, [...looks.keys()]]),
  );
}
