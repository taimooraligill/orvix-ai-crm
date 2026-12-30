# ADR-0024: Pictures are compared with the approved version, built again, and never stored

- **Status:** Accepted (owner, 2026-12-30, decision 54: the plan with changes; 2026-12-31, decision 56: the first approved commit, an install for each version). To be verified at the gates of 1.14b and 1.14c.
- **Date:** 2026-12-30
- **Plan step:** 1.14a, 1.14b, 1.14c. Later: 1.16 (the design gate), 2.12, and every step that changes the interface

## Context
- **PLAN wanted committed baselines** at two sizes in the light theme. A full set is 75 to 170 MB, against 26 MB of history, in a public repo, and every retake adds to it. The owner's rule says previews are never uploaded.
- **The gates grew:** 1.13's last round took two hours, 65 minutes of it scripts that only look at pages.
- **A new visitor sees the dark theme** (`APPEARANCE_DEFAULTS`), and PLAN's main set was light.
- **Pictures from two machines don't match.** Fonts and their widths differ between this laptop and GitHub, so a picture made here can't be the measure there.
- **Movement checks depend on time,** and failed on busy machines at three gates.
- **Every automated check so far ran in Chromium.** iPhones use WebKit.

## Decision

### Pictures (1.14b)
1. **Both versions are built and drawn on the same machine,** in the same run, and compared there. Nothing is stored in git or on GitHub. CI prints names and pixel counts only.
   - **Each version has its own install, from its own lockfile** (owner, 2026-12-31). With one shared `node_modules`, an update of a package would change both versions and stay hidden.
   - **The laptop keeps the approved set** and draws it again when the approved commit, the browser or the drawing script changes.
2. **`e2e/approved.json` is the only thing in git:** the approved commit, and the approved changes with a reason each. CI fails when an unlisted picture changes, when a listed one doesn't, and when a state disappears without being listed. A new state has no "before"; it's listed as new.
3. **The approved commit can't move by mistake.** After the first one it may only be a commit on `main` whose own picture job was green. GitHub has to be asked for that: without a network the answer is "not checked", never "passed".
   - **The first one is 1.14b's first commit, not 1.14a's `bcc5d6e`** (owner, 2026-12-31). The ready mark that says when to take a picture is built into each version, and `bcc5d6e` has the old one, which comes too early on eight error pages. The first commit changes only what is built into the review build. **The proof that it's the look the owner approved:** its production build has the same files as `bcc5d6e`'s, byte for byte.
   - **From then on, a change to the ready mark or to a state page** is a change like any other: listed, with its reason.
4. **A later edit can't hide behind an approved change.** Before each commit, the final code's pictures are compared with the ones the owner approved: no difference.
5. **Dark first:** every state in dark at 390×844 and 1440×900. Every state in light too, as long as the measured times stay under 25 minutes for a gate run and 12 for the CI job (owner, 2026-12-30, decision 55). One pass at 768×1024 over the main pages.
6. **Two rules together,** both with Playwright's own comparison:

   | Rule | Catches | Most noise (78 pairs) | Smallest planted change it must catch |
   |---|---|---|---|
   | Tolerance 0.1, no pixel may differ | words, icons, 1 px, fonts | 0 px | 16 px |
   | Tolerance 0.01, at most 40 pixels | colour steps | 16 px | 116 px |

7. **A difference must come back.** A picture that differs is drawn again in both versions, and counts only if it differs again. Every redraw is printed, so noise stays visible.
8. **The job only reports at first.** 78 pairs without a false alarm only show a rate below about 4% per picture, and a push compares more than 560. It may fail a push once the full set, compared with itself on GitHub, has passed five times in a row.
9. **Real letter widths everywhere** (`--font-render-hinting=none`): Chrome on Linux rounds each letter to whole pixels, and that hid faults in the calendar and on Insights.
10. **Photos:** plain stand-ins in CI, in every browser; a job that asks for a real photo fails (owner, decision 55). The contact sheet on the laptop uses the local cache, so the owner reviews real photos. No photo is stored in git or CI: Unsplash asks for its own addresses.
11. **A Playwright update** gets one full comparison on the laptop, old browser against new. This method draws both versions with the same browser, so it can't see one.

### Movement and other browsers (1.14c)
12. **A movement check may fail CI only after 300 clean runs:** 20 machines with 15 repeats each. That shows a rate under 1%; five machines with five repeats would only show under 11%. All of them only report until 1.16, because one day doesn't cover changes in GitHub's machines.
13. **WebKit on macOS and Firefox on Linux run on every push,** over the main pages and the booking flow. They look for errors, sideways scrolling and missing parts, not for equal pictures, and only report until 1.16. Playwright recommends WebKit on a Mac as closest to Safari.

## Alternatives considered
| Option | Why not |
|---|---|
| All pictures in git or LFS | +103 MB for each full set; LFS's free 10 GiB a month covers about 100 CI downloads |
| About 20 pictures in git | The other states aren't checked in CI, and the pictures must be made on GitHub |
| A picture service | A new outside service that gets every preview; the owner's rule forbids it |
| Tolerance 0.2 (Playwright's default) | Missed all 29 planted colour changes that the two rules catch |
| Five runs of a movement check | Ten checks that each fail 2% of the time would turn 18% of pushes red |
| Pictures attached to a failed CI run | The repo is public, so others could download them |

## Consequences
- **Positive:** the repo doesn't grow; the measure is always made by the machine that uses it; the owner approves changes by name.
- **Negative:**
  - CI draws everything twice.
  - A failed push shows only names. The pictures are made again on the laptop.
  - 11 of 72 planted changes weren't caught. They changed almost nothing in view; one was a tiny chip.
- **Open:** the noise sits in rounded corners and came only in some rounds. Its cause isn't known.

## One exception to our upload rule
To learn how GitHub's machines behave, one throwaway branch (`probe/1-14-pictures`) is pushed once, with pictures of sample data and stand-in photos. It breaks two rules in `CLAUDE.md`, "no throwaway branches" and "no uploaded previews", which both stay. The results are downloaded, then the stored pictures and the branch are deleted at once (owner, 2026-12-30, decision 54).

## Sources (checked 2026-12-30)
- [Playwright, `toHaveScreenshot`](https://playwright.dev/docs/api/class-pageassertions) and [browsers](https://playwright.dev/docs/browsers).
- [GitHub Actions, limits](https://docs.github.com/en/actions/reference/limits), [billing](https://docs.github.com/en/billing/concepts/product-billing/github-actions) and [runners](https://docs.github.com/en/actions/reference/runners/github-hosted-runners) (see the ledger).
- [Unsplash, hotlinking](https://help.unsplash.com/en/articles/2511271-guideline-hotlinking-images).

## Verification
- **Plan round (2026-12-30), outside the repo** (`~/orvix-archive/gates/step-1-14/plan/`, each probe with its output): 20 pictures, 78 pairs of noise, 72 planted changes, 61 caught. With and without real letter widths all 20 pictures differ. Stand-ins answered all 78 photo requests. 17 pages at two sizes in Firefox without page errors.
- **The probe on GitHub (2026-12-30; two runs on `62fb096`, `~/orvix-archive/gates/step-1-14/probe/`):**
  - **Noise:** two pictures of the same page differ by at most 16 px at tolerance 0.01 and by none at 0.1, so both rules stay.
  - **Time:** 20 pictures take 8 to 12 s. For the full set in both themes that points to under 12 minutes on four machines, and about 19 on the laptop. An estimate, so 1.14b measures it.
  - **What went wrong:** one picture hung for 30 s and stopped its job after 109 pictures. 5 of 48 WebKit pages on macOS stayed blank, most likely because the review build waits for its mock server. In the first run some WebKit and Firefox pictures showed real photos, because those browsers load them through the mock's service worker, which Playwright's `route` doesn't see. They were on GitHub for about two minutes; the owner accepted it as a mistake.
  - **WebKit:** no plain fault. Glass isn't blurred there; the owner leaves it (1.14c looks for a check).
  - The branch, the stored files and the pictures on GitHub were deleted the same day.
- **1.14a's gate (2026-12-30), the method by hand:** the 563 pictures of `62fb096` against the new build. 359 the same, 72 with at most 40 faint pixels, 15 that didn't come back, 117 with a known reason, 0 unexplained.
  - **Two rules weren't enough on their own:** a page that says it's ready too early gives the same wrong picture each time, so drawing it again can't catch it (the error pages, 1.14b).
- **1.14b's first commit (2026-12-31):**
  - **Builds repeat:** the same commit built in two folders gives the same 105 production files, except `worker/wrangler.json`, which holds the folder's own path. The first commit against `bcc5d6e`: the same, with that one exception.
  - **The mark, on every page and both sizes (569 page loads of `bcc5d6e`, each watched for 2.5 s after its mark):** eight error pages, not five, came while a failed request waited for its second try. It now waits for that, for code that loads late, for a state's own sheet, and for what screen readers hear a second later; and it ignores what a closed `<details>` never draws, which kept it away in Firefox. The same watch on the new build: nothing that a picture shows changes after the mark, also with every script 500 ms late and in Firefox.
- **To do:** the gates of 1.14b and 1.14c.
