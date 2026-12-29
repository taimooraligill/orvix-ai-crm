# ADR-0023: One list for every preview page, and a notice about personal data that follows one field

- **Status:** Accepted (owner, 2026-12-29, decision 52: the plan with changes). Verified at 1.13's gate (`127.0.0.1:4529`); signed off by the owner on 2026-12-30 (decision 53).
- **Date:** 2026-12-29
- **Plan step:** 1.13. Later: 1.14 (pictures), 2.6, 3.1, 3.4, 3.5, 3.10, 3.11, 4.5, 4.6

## Context
- **Six lists, 220 states.** `preview/preview.tsx` had nearly the same block for each. An unknown page quietly opened the index, and an unknown state opened its area's list with one red line, so a test could miss both. The landing page, the workspace's frame and the error pages had no state page.
- **Playwright can't read those lists.** Its runner is plain Node. All six `states.ts` files reach `mocks/store.ts`, which imports `virtual:orvix-seed`, and all six fail there (probe, 2026-12-29). A plain list works in both.
- **State pages weren't laid out like the live ones.** Measured on 2026-12-29 with the header hidden: without the side bar the column is 1217 px wide at 1280 px (live: 936) and 1377 at 1440 (live: 1096); on a phone the top bar's 64 px were missing.
- **The app never asked people not to enter real personal data,** though PLAN C2.5, `docs/security.md` and the ledger promise it. The ledger accepts Gemini's free tier only with that notice: Google may use the text to improve its products, and its reviewers may read it.
- **Nothing said whether a site is a demo.** The "Demo" chips are fixed in the code, and only Insights had `demo` or `business`.

## Decision

### The gallery
1. **One plain list per page** in `apps/platform/src/client/preview/gallery/`, with no app imports: ID, title, description, address, sizes, and whether it gets a picture. The builders are typed by the list, so typecheck fails when one is missing or misspelt.
2. **One lookup from an address to its entry,** used by the app, the tests and Playwright. An unknown page or state is a red error page and a thrown error, never the index, and it's never "ready".
3. **`/__preview` lists everything by page,** with plain titles: the state pages, the live addresses, the scenes behind `?chat=`, `?live=`, `?docs=` and `?insights=` (links to try, without a picture), and `tokens`, `primitives` and `og`. The 220 states keep their addresses.
4. **An address for pictures.** `?bar=off` leaves out the preview header. With or without it, a workspace state keeps the live page's column: the side bar's room, the phone's top bar and the page's edges are there, empty, so a change to the side bar changes no state's picture.
5. **A ready mark, in preview builds only:** `data-preview-ready="<page>/<state>"` on `<html>`, set when requests, fonts, visible images, finite animations and the state's own clicks are done and Send works. A state page's ID comes from what was drawn, not from the address. A live page has only its address, so it's ready only when it shows the heading its entry names. `check:bundle` fails if the mark reaches production.
6. **Same picture tomorrow:** state pages are built at a fixed time (`PREVIEW_TIME`). Live pages, and the states of the landing page, the frame and the error pages (the live app inside a state page), read the browser's clock, so 1.14 fixes it at that time. Preview builds show a fixed year in the footer; production shows the real one.
7. **A test fails** when the count is wrong, a route or a `states.ts` file is missing from the gallery, an address appears twice, or an address leads to another entry. The gate opens every link and compares the page's own ID.

### The notice
8. **`site: "demo" | "business"` is a required field of every vertical** (ADR-0013 "Revision 1.13"). The notice, the sample details and Insights' `scope` follow it. Both rules fail to the safe side: the notice shows unless the value is exactly `business`; sample details exist only when it's exactly `demo`.
9. **Where:** wherever free text is stored or sent to an AI provider: the landing's chat, the workspace's assistant, the booking form, the property editor, the document editor, uploads, and the note on time off. Not at searches, dates, hours, switches or filters. A test fails when a new text field has no decision.
10. **The words:**

    | Place | Notice |
    |---|---|
    | Chat | Demo: please don't enter real personal details. |
    | Booking form | Demo: these are sample details. Change them if you like, but please don't enter your real ones. |
    | Editors, the note | Demo: please don't enter real people's details or anything private. |
    | Uploads | Demo: please don't add files with real people's details or anything private. |

11. **It can't be closed,** and it stands before the field, in the prerendered landing page too. A screen reader hears it once per form: it describes the first text field (in uploads, the button that picks a file).
12. **Toasts clear it** on phones and tablets, as they clear the message box.
13. **On a demo the booking form opens with sample details** (`sampleContact` in the vertical's folder: `example.com`, a 555-01xx number) that can be changed. The browser's autofill hints stay (WCAG 1.3.5). A business site's form opens empty, without the notice.

14. **The notice stands in the normal text colour** (owner, 2026-12-30), not in the grey of the hints around it: it's the one line there that people must read.

## Alternatives considered
| Option | Why not |
|---|---|
| Give Playwright's runner a Vite plugin for the `virtual:` modules | A second build set-up to keep in step, only to read titles and addresses |
| One file with every state's data in it | Mixes lists a test must read with app code it can't load |
| Draw the real side bar around each state | One change to the side bar would change every picture |
| `site` optional, the notice by default | The sample details depend on it too; a forgotten field would put "Demo Visitor" into a client's bookings |
| An environment variable for "demo" | The landing page is prerendered; config is checked on every push, a variable isn't |
| The notice in a dialog, or one that can be closed | Read once and gone; the email address may be typed much later |
| The notice in grey, like the hints around it | Shown at the gate; the owner kept the normal text colour |
| The notice on the group of fields | NVDA skips a fieldset's description, and VoiceOver had a bug with it |
| The notice on every field of a form | Read out again at each field |
| Turning autofill off | Breaks WCAG 1.3.5, and browsers ignore it for names and addresses |

## Consequences
- **Positive:** a new page or state can't be forgotten; 1.14 gets its list, sizes and a signal to wait for; one field decides what a client's visitors see.
- **Negative:**
  - A state's title and address live in one file and its data in another.
  - The preview pages now stand in the live page's column, so their pictures differ from those of earlier gates.
  - A client's site still shows the "Demo" chips until 4.6.
  - The rule for fictional phone numbers knows only US numbers (4.5).
- **Open, for 3.4 and 3.5:** changing or cancelling a booking needs its email address, typed in the chat. On a demo, the server could take it from the visitor's own booking.

## Sources (checked 2026-12-29)
- [Playwright, clock](https://playwright.dev/docs/clock) and [`toHaveScreenshot`](https://playwright.dev/docs/api/class-pageassertions).
- [WCAG 1.3.5, Identify Input Purpose](https://www.w3.org/WAI/WCAG22/Understanding/identify-input-purpose.html).
- [ICO, ways to give privacy information](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/individual-rights/the-right-to-be-informed/what-methods-can-we-use-to-provide-privacy-information/): "just in time" notices, at the point where people type. [A study of such warnings in chatbots](https://arxiv.org/html/2601.18125v1).
- [WebAIM: NVDA and fieldset descriptions](https://webaim.org/discussion/mail_message?id=47656), [WebKit 185246: VoiceOver](https://bugs.webkit.org/show_bug.cgi?id=185246).
- [Gemini API terms](https://aistudio.google.com/docs/terms) (see the ledger).
- [GitHub, Git LFS billing](https://docs.github.com/en/billing/concepts/product-billing/git-lfs): 10 GiB of storage and bandwidth a month free (for 1.14's plan).

## Verification
- **Plan round (2026-12-29), outside the repo** (`~/orvix-archive/gates/step-1-13/plan/`, each probe with its output): Node and Playwright read a plain list and fail on today's; the notice fits one line by the message box at 390 and 360 px; the landing's height and layout shift (0) stay the same; the frame's and the error pages work as state pages.
- **At the gate (2026-12-29 and 30), on the final code:**
  - `pnpm verify --force` 21/21 (platform 651, ui 357, contracts 774, config 283, core 65), all `ui` tests again with GitHub's fonts, `check:bundle` 23/23, both validators, `fixtures:validate`. No gallery code in production and no new dependency. Landing JS is 150.82 KiB gzip (it was 150.08), initial JS 121.43 (121.40), CSS 22.87 (22.84), Insights 12.97 (12.84).
  - **The gallery:** all 272 entries open their own page and become ready, at 390 and 1440 px, and again with the browser's date five weeks later. Seven state pages stand in the live page's column at six widths from 390 to 1920 px. axe on 138 pages, no finding (property cards' headings, a moderate finding since 1.8a, are left out).
  - **Same picture on another day:** 544 of 561 pairs are identical. Three show the running "thinking" dots at another moment; 14 differ by 1 to 10 faint pixels. 1.14 needs a small tolerance and still animations.
  - **The notice:** 70 checks in each of six runs (Text size S, M and L, dark, right-to-left, real letter widths). The booking flow at 390, 768, 1024 and 1440 px, and at 390 with Text size L, right-to-left and real letter widths. The landing's height is the same and its layout shift is 0.
  - **A limit of these runs:** `open-all.mjs` opens a page once more when it throws, and doesn't say so. The 272 entries may hide such retries (1.14 prints them).
  - **1.12's gate** passes; its panel check now lets the Replay line take a second line, as long as nothing moves. **1.11c's gate** passes except one check: "New document" moves 15 px (see "Known limits").
  - **22 planted faults, all caught on the final code:** 17 in unit tests, typecheck and validation, 4 on the running pages, 1 in production's bundle check.
- **Found by the checks and fixed:**
  - The longer Replay line wrapped at 1280 px when the assistant opened, and both charts moved down 12 px. 1.12's gate caught it; this step's own check compared only the two charts with each other. Both cards now keep room for two lines from 768 px up.
  - State pages with a failed delete looked different from one opening to the next: they went on after a fixed 50 ms. They now wait until the focus has moved.
  - The ready mark came on pages whose state exists only on a desktop, and before pictures were decoded.
  - The state with its own copy lost its session when the live connection asked again.
  - The chat's state pages had their hidden heading outside `main`.
- **Pages that got stuck in the checks** (`~/orvix-archive/gates/step-1-13/logs/stuck-pages.txt`):
  - **2026-12-29, 18:21, all 14 booking flows in seven browsers: the laptop's Wi-Fi.** It had dropped at 18:18:54. The chat reads `navigator.onLine` and doesn't send when it's false, so the Stop button the check waits for never appears. Confirmed at the sign-off: with `navigator.onLine` false, the landing flow at 390 px fails with the same line, and the chat says "You're offline. Your message wasn't sent." The same build passed all seven runs from 19:44.
  - **19:27, one page that was never ready:** the network was back, but 311 MB of memory was free, because one of our scripts had left 250 browser processes. The flow got through the booking once they were stopped.
  - **About 20:15, two page loads in a test of deletes on a phone: unexplained.** The network was steady. It didn't come back in 33 loads and 12 repeats of the same test.
  - **1.11c's gate, 2026-12-28, a 25-second wait for the calendar:** it falls on another drop, at 16:15:39. A page whose data request starts after a drop waits just like that, so this is the likely cause, not a proven one.
- **At the sign-off (2026-12-30):** the code is the gate's own (its fingerprint is `e216f2aed50ffa62`). Production was built from an empty `dist`: `pnpm verify --force` 21/21, `check:bundle` 23/23, both validators, `fixtures:validate` and the route tree.
- **For 1.14, before any picture (owner):** the page jump on a phone when the first message is sent (older than this step), Insights at 320 px, the scrollbar's 15 px, and four improvements to the checks (PLAN 1.14).
- **Known limits:**
  - On a workspace page that loses the connection before its data request starts, the placeholders stay and nothing says why. It fills by itself when the connection returns (2.12).
  - With real scrollbars, a workspace page gets its scrollbar only when its data arrives, and the buttons at the right move 15 px (layout shift 0.0001 to 0.0006). Pipeline has always done this. Since the notice, Knowledge does it too in a window 900 px high (its page grew from 893 to 920 px).
  - Two tests in `packages/ui` depend on the machine's speed (the hold-to-confirm button's early release, the collapsed rail's tooltip). Each failed once beside other heavy work and passed three times out of three alone.
