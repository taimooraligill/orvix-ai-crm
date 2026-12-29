# ADR-0023: One list for every preview page, and a notice about personal data that follows one field

- **Status:** Accepted (owner, 2026-12-29, decision 52: the plan with changes). Pending verification at 1.13's gate (`127.0.0.1:4529`).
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
5. **A ready mark, in preview builds only:** `data-preview-ready="<page>/<state>"` on `<html>`, set when requests, fonts, visible images, finite animations and the state's own clicks are done and Send works. The ID comes from the state that was drawn, not from the address. `check:bundle` fails if the mark reaches production.
6. **Same picture tomorrow:** state pages run at a fixed time; live pages get Playwright's fixed clock. Preview builds show a fixed year in the footer; production shows the real one.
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

## Alternatives considered
| Option | Why not |
|---|---|
| Give Playwright's runner a Vite plugin for the `virtual:` modules | A second build set-up to keep in step, only to read titles and addresses |
| One file with every state's data in it | Mixes lists a test must read with app code it can't load |
| Draw the real side bar around each state | One change to the side bar would change every picture |
| `site` optional, the notice by default | The sample details depend on it too; a forgotten field would put "Demo Visitor" into a client's bookings |
| An environment variable for "demo" | The landing page is prerendered; config is checked on every push, a variable isn't |
| The notice in a dialog, or one that can be closed | Read once and gone; the email address may be typed much later |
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
- **At the gate:** to be recorded.
