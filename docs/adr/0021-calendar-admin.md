# ADR-0021: Calendar admin: an office-time week view and agenda, a search-param booking sheet with a delayed cancel and a same-agent reschedule, hours and exception editors, exceptions cloned with bookings, and a split delivery

- **Status:** Accepted (owner, 2026-12-26, decision 43: D1–D10, the gaps (c), (e) and (g)–(k), U1–U5 and U7, and notes 1–6). 1.11a is built first (gate `127.0.0.1:4525`), then 1.11b (`127.0.0.1:4526`). **1.11a implemented and signed off 2026-12-27** after two gate rounds (owner, decision 44; D6 and D9 revised in round 2; see "The 1.11a gate"). **1.11b's additions approved 2026-12-27** before it was built (owner, decision 45: B1–B12, with §15, §18–§20, §24 and §25 updated and the held-layout rule; see "1.11b additions"). **1.11b implemented and signed off 2026-12-28** (owner, decision 46; see "The 1.11b gate"), which added **1.11c** (`127.0.0.1:4527`). **1.11c's additions approved 2026-12-28** with four changes (owner, decision 47: C1–C10; see "1.11c additions"), **and implemented and signed off the same day** (owner, decision 48; see "The 1.11c gate").
- **Date:** 2026-12-26
- **Plan step:** 1.11a, 1.11b, 1.11c (later: 1.13 the gallery index, 1.14 baselines, 2.4 the slot engine, 2.5 slot tokens, 2.6 the booking service, 2.10 sandboxes, 2.11 the routes, 2.13 realtime)

## Context
- **What 1.11 must show** (PLAN 1.11): a week view on desktop and an agenda list on phones, the weekly-hours editor, exceptions and the booking detail; done when every state is in the gallery.
- **The API already exists in the contracts and the mocks** (ADR-0014, ADR-0015), checked on 2026-12-26:
  - `calendar.get` (`from`, `to`, an optional `resourceKey`) returns the zone, every agent with their services and weekly hours, the bookings and the exceptions. `to − from` may be 0–42 days, so a range covers up to 43 days counting both ends.
  - The other endpoints are `resources.setHours`, `exceptions.create` / `.delete`, `bookings.get`, `.reschedule` (a slot token and the version), `.cancel` (the version) and `availability.list`. The last caps its answer at 100 slots, earliest first.
- **Real estate's booking config** is used as written:
  - `America/New_York`, a 15-minute step, a 2-hour lead time and a 21-day horizon.
  - Hours: Mon–Fri 9:00–17:30, Sat 10:00–14:00, Sunday closed. Priya Raman works Tue–Fri 10:00–13:00 and 14:00–18:00, plus Saturday.
  - Holidays: three recurring dates and three dated 2027 ones.
  - The terms are Showing, Agent, Client and Property.
  - The seed has 10 bookings (one of them cancelled) and two exceptions: Priya's 2–6 PM blackout, and Maya Chen's 12–3 PM extra opening on a closed day.
- **Gaps found in the code** (2026-12-26; the owner's answers are in the Decision):
  - (a) `AvailabilityException` has no `origin`, and `tenant_overrides` has no exception entity, yet the seed has exceptions.
  - (b) Holidays live only in config, so `CalendarResponse` can't show a closed holiday.
  - (c) The mock keeps bookings and exceptions by their start only, so one that starts before the range but overlaps it is dropped.
  - (d) No realtime event covers hours or exceptions, and the query client never refetches on focus (`refetchOnWindowFocus: false`).
  - (e) Weekly hours are inheritable, so saving them makes the guest's own copy.
  - (f) The toast area names only the listing and document editors.
  - (g) The mock slot engine:
    - it offers off-grid starts that its own token check rejects;
    - an extra opening that overlaps regular hours gives duplicate slots;
    - create and reschedule never re-check blackouts once a token exists.
  - (h) The mock's reschedule takes the token's agent and service and revives a cancelled booking. C2.2's statement changes neither.
  - (i) A showing's own booking blocks the times next to it when it is rescheduled.
  - (j) PLAN C2.3 left agents out of the inheritable reads that `docs/data-model.md` lists.
  - (k) The mock cancels past showings.
- **Sources** (checked 2026-12-26):
  - [MDN `Intl.Locale.prototype.getWeekInfo()`](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl/Locale/getWeekInfo) (modified 2026-11-18): "Baseline 2026 … Since July 2026, this feature works across the latest devices and browser versions"; en-US gives `{ firstDay: 7, weekend: [6, 7] }`. Node 22.14 has only the older `weekInfo` getter (measured locally: en-US `firstDay 7`, `h12`; en-GB and de-DE `firstDay 1`, `h23`).
  - [MDN Temporal](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Temporal): "Since December 2026, this feature works across the latest devices and browser versions". [caniuse](https://caniuse.com/temporal): Chrome 144, Firefox 139 and Safari 27.3; iOS Safari not yet; 72.91% global usage (November 2026 data).
  - [USWDS time picker](https://designsystem.digital.gov/components/time-picker/): "Use the time picker to schedule a time from common, consistent increments"; `data-step` is "the number of minutes between options", 30 by default; typing filters the options.
  - [GOV.UK date input](https://design-system.service.gov.uk/components/date-input/) and [dates pattern](https://design-system.service.gov.uk/patterns/dates/): three fields with `inputmode="numeric"`, "Never automatically tab users between the fields", error templates such as "[whatever it is] must be today or in the future" and "… must be a real date", and "Never make a calendar control that depends on JavaScript as the only input option".
  - [MOJ date picker](https://design-patterns.service.justice.gov.uk/components/date-picker/) (September 2025): typing a date always stays available.
  - [WCAG 2.2 Understanding 2.5.7](https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements.html) (updated 2026-08-10): "All functionality that uses a dragging movement for operation can be achieved by a single pointer without dragging".
  - [Acuity help, blocked time](https://help.acuityscheduling.com/hc/articles/16676868579853): an existing appointment under a new block stays booked.
  - [Calendly help](https://help.calendly.com/hc/en-us/articles/360055073694): weekly hours and date-specific hours are set separately (our rules and exceptions).

## Decision
1. **D1: delivery in two parts**, each with its own pre-checked gate, commit and push (the owner `/clear`s between them):
   - **1.11a — the calendar** (`127.0.0.1:4525`): the week view, the agenda (U1), the agent Select, week navigation, the booking sheet with cancel (D5) and reschedule (D6, with U3 and the fixes (g) and (h)), live updates (U5, U7), holidays (D3), the toast attributes (U4), the `startMocks` comment carried from 1.10b, and the 22nd `check:bundle` check.
   - **1.11b — hours and exceptions** (`127.0.0.1:4526`): the hours editor, the exception sheet, `availability.changed` (D4), exceptions as buttons (note 1), and the two-way checks.
   - **1.11c — calendar fixes** (`127.0.0.1:4527`; added by the owner at 1.11b's gate, 2026-12-28): showings in narrow columns, right-to-left times in the week view, malformed links on three earlier pages, and the Properties table's glide. The brief is in `PLAN.md` 1.11c.
   - If 1.11a proves too big for one clean gate, pause and pitch a further split.
2. **D2: exceptions are cloned on the sandbox's first write, together with the seed bookings and their linked leads** (an addition to the owner's 2026-12-06 clone list, decision 4). They are dated rows, like bookings: they go stale in the database the same way, and they follow the same rule (before the first write, availability reads the seed tenant's rows; after it, only the sandbox's own).
   - There is no contract change and no "From demo" badge on time off. A delete deletes the guest's row, and "Reset demo" (2.10) restores the seed's.
   - **For 2.10:** a first write that targets a seed row's ID (cancelling a seed booking, deleting a seed exception) resolves to its clone.
   - The mock's `exceptions.delete` calls `touch()`, like every other write (1.11b).
3. **D3: holidays travel in `CalendarResponse`** (ADR-0014 "Revision 1.11"): `holidays: { date, name }[]`, resolved by the server inside the requested range, recurring `MM-DD` entries included. **The rule:** an extra opening on a holiday opens that time (the mock's engine already behaves this way).
4. **D4: `availability.changed`** (1.11b; ADR-0014 and ADR-0011 "Revision 1.11"): `id` is the agent's ID, sent after hours are saved and after an exception is added or deleted. It refreshes `["calendar"]` and `["availability"]`, with no toast. **From 1.11a, booking events also refresh `["calendar"]`.**
5. **D5: cancel is hold-to-confirm, then a delayed send with Undo for 10 s** through `DelayedDeletes` (ADR-0020 D7; one pending destructive write across the workspace).
   - Sending at once would make Undo impossible: a cancelled showing can't be re-created without a new slot token, and within the 2-hour lead time none can be issued.
   - The sheet closes, the showing leaves the grid and the agenda at once, and a toast reads "Cancelled the showing for <client>" with Undo.
   - `NOT_FOUND` counts as done. A failure brings the showing back with "Couldn't cancel the showing for <client>" and Retry.
   - **`STALE_VERSION` brings it back with "This showing changed since you opened it" and "Open showing", not Retry:** a retry with the old version would only fail again.
   - `DelayedDeletes` gains an optional failure hook, so the catalog's and documents' toasts stay as they are.
6. **D6: reschedule (1.11a)** happens inside the sheet.
   - "Change time" opens a 7-day strip (previous and next week). Days before the lead time, past the horizon, or closed for the agent are `aria-disabled` with the reason.
   - Picking a day loads **that day's slots only** (`availability.list` with the booking's own `serviceKey` and `resourceKey`, `from = to =` the day, and `excludeBookingId`, U3), shown with the chat's `SlotPicker`.
   - A confirm step shows the server's label ("Move to Tue, Dec 15 · 2:00 – 2:30 PM EST?") with Back and **Move showing**, in that order, as the cancel's in-place confirm (Keep, then Cancel): the action comes last, so its spinner moves nothing (owner, 1.11a gate round 2). Then `PATCH` with the version, and a toast. **There is no Undo** (moving it again undoes it).
   - Nothing retries on its own, and **an answer takes the confirm step's place**, so nothing in the sheet moves when it lands, however late (owner, 1.11a gate round 2; the step's notices first appeared above it and pushed it down):
     - `SLOT_TAKEN` replaces the step with the 3 alternatives from the problem, or, when none came, "That time was just taken. Pick another time." over the day's other times;
     - `SLOT_TOKEN_EXPIRED` (and `SLOT_TOKEN_INVALID`) replaces it with the day's times, reloaded, under a sentence (1.11b rewords the sentence to fit both of the server's causes: a time inside the lead time, and an offer left open too long);
     - `STALE_VERSION` (and `NOT_FOUND`) replace it with "This showing changed since you opened it." ("This showing no longer exists.") and Reload;
     - focus moves to the notice when the step goes; any other failure keeps the step, with the notice under its buttons, and **Move showing** is the retry.
7. **D7: time off over booked showings warns, with links to them, and never blocks or cancels** (1.11b). The server stays permissive: the slot engine stops offering the time, and existing bookings stay (Acuity's behaviour).
8. **D8: office time everywhere**, labelled from `Intl`: "Times in Eastern Time (ET), the office's time zone." (`longGeneric` / `shortGeneric`).
   - "Today", the current-time line and every position use the office's date and wall clock.
   - When the viewer's zone differs, the booking sheet adds their own time on a second line ("Mon, Dec 28 · 8:00 PM your time (Pakistan Standard Time)").
9. **D9: an agent Select** at the end of the week bar, labelled inline, "All agents" by default, each agent with their monogram, with `?agent=<key>`. (Moved from the page header by the owner at the 1.11a gate, round 2: there its stacked label stretched the title row, so the title sat 22 px under the breadcrumb against 8 px on Properties and Knowledge.) It's a Select, not columns: three columns per day leave about 48 px each at 1440 px, and the contract allows 20 agents.
10. **D10: cancelled showings are hidden from the grid and the agenda.** The client drawer already lists them as "Cancelled". A cancelled showing opened by its URL shows "Cancelled" with no actions.
11. **The week grid:**
    - **Days:** 7 columns from the brand locale's first day of the week (en-US: Sunday), with a time gutter at the inline start. The day header shows the weekday and date, a "Today" capsule, and on a clock-change day "Clocks go forward 1 hour" or "Clocks go back 1 hour".
    - **Hours, cropped (U2):** from the earliest opening among the agents minus one hour to the latest closing plus one hour, in whole hours (real estate: 8 AM–7 PM), widened to include any booking or exception in the week. Before the first answer arrives, the range comes from config (`virtual:orvix-calendar`).
    - **Scale:** 72 px per hour on fine pointers; **132 px per hour on coarse pointers**, so a 20-minute showing is 44 px tall (note 2). A block is never shorter than 24 px (44 px on coarse pointers), and grows to two lines of text where the time below is free (1.11c, C3).
    - **Positions by the office wall clock:** a day runs from `zonedTimeToEpochMs(date, "00:00")` to the next midnight. A 9 AM showing sits at 9 AM before and after a clock change. Items in the repeated hour share a row; their labels carry EDT or EST from the server. Exceptions over several days are cut per day.
    - **One agent chosen:** the agent's closed hours and lunch break are a flat muted fill; time off is diagonal hatching labelled "Time off" with its note; extra hours are a dashed, brand-tinted band labelled "Extra hours". A holiday mutes the whole column and its header reads "<name> · Closed". There are forced-colours fallbacks.
    - **All agents:**
      - Bookings that overlap are packed side by side into lanes at least 48 px wide: a 44 px block with 2 px of gap each side, note 2 (43 px lanes at 768 px on touch were found at the gate; with a mouse they could be 32 px until 1.11c, C2). A cluster needing more lanes than fit shows a "+N" button listing the rest in a popover of buttons.
      - Each block shows the agent's monogram (visible initials, so never colour alone), except in lanes under 67 px (1.11c, C1).
      - Closed shading covers only the times when no agent is open.
      - Exceptions appear as short lines under the day heading. **They are plain text in 1.11a and become buttons once 1.11b's sheet exists (note 1).**
    - **The current-time line:** in today's column only, at the office wall clock, moved by `transform` once a minute, `aria-hidden`. State pages pass in a fixed clock.
    - **While another week loads, the grid keeps the previous week's height and content** (dimmed, `aria-busy`), so a week change doesn't shift the page (note 5).
    - **Keyboard and screen reader, no ARIA grid and no drag:**
      - Each day is a `section` with an `h3` ("Tuesday, December 15", "Today"), a visually hidden summary of the day's availability, then its showings as buttons in time order.
      - Each button's name gives the time, service, client, agent and property.
      - The single-pointer alternative to dragging is "Change time" in the sheet (WCAG 2.5.7).
    - **Week navigation:** Previous week, Today and Next week (icons mirrored in RTL), a range heading ("Dec 20 – 26, 2026") announced politely when it changes, and `?week=`.
12. **U1: an agenda view at every width.**
    - Phones (< 768 px) show only the agenda. From 768 px, a **Week | Agenda** switcher (`Segmented`, `?view=`) appears; without `?view=` the week view opens on fine pointers and the agenda on coarse ones.
    - The agenda lists all 7 days, with "Today" marked. A closed day or holiday is one compact line, and an empty open day says "No showings". Then the day's exception lines, then its showings as 44 px rows (time, client, property, agent, service). The same navigation buttons; no swipe.
13. **The booking sheet** at `?booking=<id>`, with the client drawer's rules: about 480 px from the inline end, a 90 dvh bottom sheet on phones, the title focused when it opens, never beside a panel, and the same URL rules (ADR-0017 "Revision 1.9").
    - **Contents:** the service and status, the reference, the server's label with the office zone (plus the viewer's own time, D8), the agent, how it was booked, and "View client" / "View property" through the workspace's existing `openClient` / `openProperty`.
    - **Actions:** Change time, then a separate "Cancel showing" section at the end with hold-to-confirm. Its in-place confirm reads "Cancel the showing for <client>?" with **Keep showing** and **Cancel showing**.
    - **(k):** past and started showings are read only ("This showing has passed."), as are cancelled ones.
14. **Live (1.9b's rules):**
    - A booking arriving elsewhere rises into place with a tint that fades over 1.6 s, and its packed neighbours glide (FLIP on position; widths snap).
    - A showing moved elsewhere glides to its new place; a cancelled one fades out.
    - Only bookings made elsewhere toast ("Showing booked for …"). **U7:** on the calendar page, its View opens the booking sheet (a booking opener registered like the lead opener); elsewhere it opens the client drawer as before.
    - Under reduced motion only the tint shows, and neighbours jump (by design, as in 1.9b).
    - **U5:** a dev and preview scenario, `?live=calendar`, once per session, counted from the first realtime connection: at 4 s the mock books **the soonest free showing** (a synthetic Jordan Okafor; owner, 1.11a gate round 1: a showing "in the visible week" can't be booked on a Saturday afternoon, when the week has no time left), at 8 s it moves the soonest upcoming showing at least an hour later (same agent and service, within 3 days), and at 12 s it cancels the next upcoming one, each with its event.
15. **U2's range and the locale come from a lazy build-time module, `virtual:orvix-calendar`**, beside `virtual:orvix-catalog` and imported only by the calendar page. Per vertical it holds:
    - the zone, used to work out "this week" before the first answer;
    - the locale's first day of the week and hour cycle, computed in Node at build time (`getWeekInfo()` when present, else `weekInfo`);
    - the slot step, the lead time and the horizon;
    - the configured opening range;
    - from 1.11b, the holidays' names, and whether one can fall on a clock-change day (the day header's reserved height, B3).
16. **U3: `excludeBookingId` on `AvailabilityQuery`** (ADR-0014 "Revision 1.11"), so "Change time" can offer the times next to the showing's own slot. The mock honours it.
17. **U4: toast attributes.** The toast area avoids any open sheet marked `data-toast-avoid`, and lifts above the element marked `data-toast-footer`. These attributes replace its two hard-coded editor lists.
    - The listing and document editors move to the attributes, and their tests pass unchanged.
    - The booking sheet (1.11a), the hours editor and the exception sheet (1.11b) carry them.
    - The observer's `attributeFilter` follows the attributes that change (note 6).
18. **The hours editor (1.11b)** is a sheet at `?hours=<agentKey>`, with the unsaved-changes guard on every exit.
    - Each day has an "Open" switch, up to 4 time ranges (add, remove), and "Copy to other days…" (a popover with a checkbox per day, then Copy; B8). Ranges are sorted before Save.
    - Messages are written for people from `dayHoursProblems`: "End time must be after 9:00 AM"; "Leave a break between 12:00 PM and 1:00 PM, or join them into one".
    - **(e):** an inherited agent's hours show "These hours come from the shared demo. Saving creates your own copy; other visitors keep seeing the original.", and the button reads **Save as my copy**. A dashed "From demo" chip sits beside the agent's hours summary until they're saved.
    - "These hours changed since you opened them." with Reload shows when the agent's hours really differ from the ones the editor opened with, never because an event arrived (B4). The editor's own save compares equal: the page takes the server's answer first.
19. **The exception sheet (1.11b)**: a form at `?exception=new`, and a read-only view with Delete at `?exception=<id>` (B1; reworded 2026-12-27: the contract has no update).
    - The form's fields: kind (Time off / Extra hours), agent, start date and time, end date and time, an "All day" option (multi-day time off), and the note (80 characters with a counter and the shared text rules).
    - **Dates** use GOV.UK's three-field date input, in the locale's field order (month, day, year for en-US), `inputmode="numeric"`, no auto-tab, never `type="number"`, prefilled with the day you started from.
    - **Times** use the USWDS time-picker pattern: a combobox of times every `slotStepMin` minutes (5 to 60 by vertical, 15 for real estate) in the locale's hour cycle; typing filters (B8).
    - Deletes use hold-to-confirm and the delayed delete with Undo.
20. **Checks (note 3).** The hand-written checks mirror `ResourceHoursRequest` and `AvailabilityExceptionCreateRequest` **exactly**, proved by a two-way fast-check test with hostile input (the ADR-0020 U3 approach). Rules stricter than the contract sit outside that test, each with its own test:
    - a start date "today or in the future";
    - times picked on the vertical's step grid (a stored time off the grid stays as it is until it's changed, B8);
    - exceptions that have already ended can't be deleted (every saved exception is read only, B1), and one that would already be over can't be added ("End time must be in the future"): it could never be deleted.
21. **Mock fixes** (ADR-0015 "Revision 1.11"):
    - **1.11a:** (c) bookings and exceptions overlapping the range; D3's holidays; (g) slot starts on the step grid, merged windows, and a blackout check in `isFree`; (h) a token for another agent or service is `SLOT_TOKEN_INVALID`, and a cancelled booking is `STALE_VERSION`; U3; U5.
    - **1.11b:** `availability.changed`; `exceptions.delete` calls `touch()`.
22. **Search params** (ADR-0017 "Revision 1.11"), validated by hand (no Zod in the client):
    - 1.11a: `view` (`week` | `agenda`), `week` (a `YYYY-MM-DD` date, normalized to its week's first day), `agent` (an agent's key) and `booking` (a UUID);
    - 1.11b: `hours` and `exception`.
    - Unknown or malformed values are dropped. `panel` (and in preview `preset` / `dir`) keep working beside them.
23. **Queries:**
    - `["calendar", from, to]`: one per visible week, all agents, with the agent filtered in the client;
    - `["bookings", "detail", id]`, seeded from the week's data;
    - `["availability", …]` for the reschedule day.
24. **States** at `/__preview/calendar/<state>`, rendered from the mock store at fixed instants:
    - the 1.9a instant (Thu 10 Dec 2026 10:00 in Atlanta), whose following weeks hold both seed exceptions and Christmas;
    - Thu 11 Mar 2027 10:00 EST viewing the week of Sun 14 Mar (clocks go forward), with a time-off block across the switch;
    - Thu 4 Nov 2027 10:00 EDT viewing the week of Sun 7 Nov (clocks go back).
    - 1.11a has 42 states (week, agenda, booking sheet). 1.11b adds about 34 (42 → 76): the page 8, the hours editor 11, a new exception 7 and the exception view 8 (decision 45; the estimate was 27).
25. **Bundle checks:** a 22nd `check:bundle` check fails if calendar code reaches the first load or the landing: `calendar/` apart from its search parser, the booking sheet, `virtual:orvix-calendar` and, from 1.11b, the editors. It reports each chunk. The first load and the landing stay within 0.5 KiB of 120.90 KiB and 149.36 KiB (121.40 and 149.86), or the gate explains why not.
    - **1.11b:** the check also covers the hours editor, the exception sheet and `packages/ui`'s time picker with Base UI's combobox, and it fails when the code of a sheet or the picker is in the page's own chunks. It looks at where the code is: an import that isn't lazy still leaves a small file for the editor, so counting files missed it (found by a probe at the gate). The report says what each editor adds, shared chunks included (B11).
26. **No new dependency.**
    - `Intl` plus `core`'s time code (DST-tested since 1.4a) cover the zone, week and DST arithmetic. The new pure helpers (a day's bounds, wall-clock minutes, a clock change on a date, a week's first day) join `core/time.ts` with fast-check tests in 9 zones.
    - Temporal is Baseline only since December 2026, without iOS Safari, so it would need a polyfill.
    - A calendar library wasn't proposed, so none was measured.
27. **U6 doesn't exist:** the plan's draft listed the time and date inputs as U6, then moved them into the answer to the inputs question (§19), so the number was dropped.

### Out of scope
Dragging to reschedule; creating showings from the calendar; recurring exceptions; per-agent holidays; a month view; notifying clients; editing services; an "Open in calendar" link from the client drawer.

### The 1.11a gate, round 1 (2026-12-26)
- **Found and fixed before round 1's final runs:** label-in-name (WCAG 2.5.3) on showing blocks, agenda rows, "+N" and the day strip (names now start from the visible text); the reschedule picker offering the showing's own time (now left out); 43 px lanes at 768 px on touch (now 48 px with the gaps); the live move's layout shift (FLIP now animates the positioned element itself); English client names cut from the start in RTL (`dir="auto"` on data text); the phone week heading on its own line; the sheet's link size; the hours summary wrapping between ranges, and a regression at 390 px from that fix.
- **Additions, approved by the owner:**
  1. `?latency=<ms>` (dev and preview builds; ADR-0015 "Revision 1.11"): Playwright can't delay what MSW's service worker answers. It lives in the mocks, is capped at 2 s, and `check:bundle`'s "mock code in the build: none" keeps it out of production.
  2. `?live=calendar` books the soonest free showing, not one in the current week (U5 above).
  3. Part A reports the CLS of state pages that run a scripted action after load without failing them (the browser doesn't count a script's clicks as input). This holds only because Part B measures the same flows with real clicks (round 2, Fix 2).
  4. Two 1.9b realtime tests updated: each change only adds what D4 and §14 approved (the `["calendar"]` key and the showings marked live).
  5. `DelayedDeletes`' failure hook (D5): the default toast (its text and Retry) is unchanged for the catalog and knowledge.
  6. Showings glide on any move within the same week, agent and view (this tab's move, a cancel that comes back, a live change), not only on live changes; `catalog/flip.ts` turns the glide off under reduced motion.
  7. The agenda reuses `catalog/flip.ts`, which stays in `catalog/` for now: knowledge has imported it since 1.10b, and the catalog's first-load check guards it there (probe 13 showed this). 1.14a moved it to `shell/` with its own first-load guard.
- **The owner's findings** (each checked against the code and the logs, all confirmed):
  - The evidence's "last code edit 15:24:15" was probe p07's restore of `screen.tsx`, read from the file's mtime; the last edit was at 15:19:53.
  - Part B had measured CLS only for the week change and the live arrival, not the sheet's flows.
  - The audit's "failed cancel return, agenda 390: 0.0000" never checked that the showing came back. A replay on the round-1 build: it does come back, at CLS 0.0306 with motion and 0.0388 reduced.
  - The span property test's slow run (8,567 ms) logged only "×", so a slow test couldn't be told from a counterexample.
- **Fix round asked for:** (1) the header's spacing, with a state-against-live check of the header's vertical distances and a negative probe; (2) layout shifts in the sheet's flows measured with real clicks at 390 and 1440 px, with 400 and 900 ms of added latency: CLS 0 with motion, the reduced-motion numbers reported, and no notice or list inside the sheet shifting in either mode; (3) the span property test checking every minute with plain comparisons and one assertion per run, at least 200 runs, the 30 s timeout kept.

### The 1.11a gate, round 2 (owner, 2026-12-26 to 27; decision 44; signed off)
- **The new checks ran on the round-1 build first:**
  - The header: 0 px under it on the live page (16 on the state page, 20 on Properties and Knowledge), and the title 22 px under the breadcrumb (8 on the other pages).
  - Notices landing above the confirm step pushed it 52–78 px down: CLS 0.0201–0.0231 at 390 and 0.0023–0.0034 at 1440, at 900 ms.
  - A moved block's name slid 8 px inside it, and a failed cancel's return at 390 moved the following day cards (CLS 0.0282).
  - Back moved when Move showing's spinner appeared on a late failure (0.0003).
- **Fix 1:** the screen owns its 20 px gap (a grid wrapper, as on Properties and Knowledge). The agent Select moved to the end of the week bar (D9; the owner's choice), so the header's actions hold only the view switch.
  - On the review build the state page and the live page measure alike at 390, 1440 and 1920 px in both views: 8 px from the breadcrumb to the title, 8 from the title to the description, 20 to the week bar.
  - There are 20 px under the header on the calendar, Properties and Knowledge.
  - The week bar keeps its height from the longest week label to the shortest: 130/130 px at 390 touch, 96/96 at 640 touch, 44/44 at 768 touch, 40/40 at 1024 and 1440.
- **Fix 2:**
  - An answer replaces the confirm step (D6; the owner's choice), and focus moves to the notice that replaces it. The notice holds focus for a second against Base UI's fallback to the bare sheet (the 1.9b rule): the new focus check found that fallback before the guard.
  - Back comes before Move showing (the owner's choice).
  - A block's and an agenda row's content is keyed by its times, so a new time is new text instead of sliding.
  - The agenda's day cards glide too, and `catalog/flip.ts` subtracts what a keyed ancestor's glide already carries (the catalog's and knowledge's lists are flat, so they're unchanged).
  - State pages apply their answer before the first paint, so Part A holds the reschedule answer states to CLS 0.
  - Part B's `cls-sheet-flows` ran 60 times (72 measured steps): taps at 390 and clicks at 1440, with 400 and 900 ms of latency, plus the reschedule flows at 390 under reduced motion. The flows were picking another day while its times load, and Move showing answered with success, a real conflict (with alternatives), `SLOT_TAKEN` without alternatives, `STALE_VERSION`, `NOT_FOUND`, `SLOT_TOKEN_EXPIRED` and `INTERNAL`. They also covered the stale and failed cancels until the showing is back, also in the agenda at 1440. Every step measured CLS 0.0000.
- **Fix 3:** the span property test checks every minute (0–1439) with plain comparisons and asserts once per run: 300 runs, the 30 s timeout. It took 892 ms in the final-tree verify (71 ms alone), against 2,562 ms in round 1's final run and 8,567 ms in the slow run.
- **Also adopted:**
  - The agents' monograms in the Select's list (design-system §11; typeahead reads the name only, and the avatar is `aria-hidden`).
  - Two new states, `booking-reschedule-taken-none` and `booking-reschedule-failed` (42 in all).
  - An on-screen position check for FLIP flows (`agenda-return-steady`), because Chromium doesn't count a jump made by a transform: probe 32's rows jumped 84 px at CLS 0.
  - Taps at 390: a mouse resting on a toast pauses it, and the delayed cancel waits for it.
  - The RTL note (carried below).
- **Accepted as measured:**
  - The bundle (`PROGRESS.md` decision 44).
  - Under reduced motion, a failed cancel's return in the agenda at 390 jumps (CLS 0.0375; by design, as at 1.10a).
  - Part A reports CLS on the four scripted states (`booking-cancel-undo`, `booking-cancel-failed`, `booking-cancel-stale`, `booking-rescheduled`) without failing them. In the final run only the failed and stale cancels reported a value (0.0002–0.0027), all from inside the toast, whose entrance the script cuts short.
  - Part B measures the same flows with real input at CLS 0. Its cancel flows run from the confirm click until the showing is back, so they include "Cancelled, with Undo"; "Moved" is its "Move showing → success" step.
- **Carried:**
  - **To 1.11b:**
    - The expired sentence, "That time is too soon to book now. These are the times still free.", fits the mock, which answers `SLOT_TOKEN_EXPIRED` for a time inside the lead time. But the contract's message is "The time slot offer has expired", and the slot tokens expire (ADR-0003), so the server will send the same code for an offer left open too long, days away. Reword it to fit both causes, as the chat does ("That time is no longer available."). The places to change: the sheet and its two comments, design-system §11, and the state page's title "Change time: too soon now" and its description. `SLOT_TOKEN_INVALID` shows the same notice.
    - Estimate each page the way `check:bundle` reports "the page adds", shared chunks included.
  - **To 2.9**, beside the delete case: a move answered `FORBIDDEN` shows "Couldn't move the showing. Try again in a moment.", with Move showing as a retry that can't succeed.
  - **To 1.14:**
    - `catalog/flip.ts` moves to `shell/`, with a committed test for the nested case (p32) and its own first-load guard. **Done in 1.14a:** `glideStarts` in `shell/flip.ts` is the arithmetic without the page, so the nested case and a property test run without a browser.
    - The on-screen position check for every FLIP flow, the `?latency=` method and the 60 sheet-flow runs join the committed visual matrix.
    - The hold-to-confirm browser test that failed once under load: wait for a state, not a duration.
    - The RTL preview's English times and sentences out of order: try `dir="auto"` or `<bdi>` on times in the shared slot chips.

### 1.11b additions (owner, 2026-12-27; decision 45)
Settled before building, from the owner's gap check and two rounds on the day header.

- **B1: a saved exception is read only.** `?exception=<id>` shows the kind, the agent, the time in office time and the note, with **Delete** (hold-to-confirm, then the delayed delete with Undo). The contract has no update, and delete-then-create is two writes that can half-fail.
  - "To change it, delete it and add a new one." An exception that has ended can't be deleted; one in progress can.
  - There's no endpoint for one exception, so the sheet finds it in the shown week's `calendar.get`. Opening one writes that week into `?week=`, so a copied link resolves later.
- **B2: where the editors open from.** Three quiet buttons at the end of the zone line, in both views and at every width, with no glow: **Edit hours**, **Add time off** and **Add extra hours**. The header's actions stay the view switch alone.
  - With one agent chosen, Edit hours opens that agent's hours. Under "All agents" (the default) it lists the agents first.
  - `?exception=new` starts with the kind of the button, the chosen agent (none under "All agents": GOV.UK advises against preselecting) and the later of today and the shown week's first day. The times start empty.
- **B3: one exception button per day in the week view**, out of the `aria-hidden` notes, in both agent modes.
  - **Labels:** the agent's monogram with "Time off" or "Extra hours" under "All agents", the kind alone with one agent, "2 changes" for several. One exception opens its sheet; several open a popover of 44 px buttons. The accessible name starts with the visible words, then the agent, the time and the note. The agenda keeps the full line, as a 44 px row button. Several on one day are listed earliest first, whoever they belong to, in the popover and in the agenda.
  - **Holiday and clock-change notes stay visible**, and hidden from screen readers only (the day's summary has them).
  - **The header's height is reserved for the worst case**: the heading with Today, the taller of the longest holiday line and the clock-change notes (their sum only when one of the vertical's holidays can fall on a clock-change day), and the button. It follows the measured day column, the pointer and the vertical, never a viewport breakpoint and never the week's content. An invisible worst-case header in the same grid row sizes it in CSS, so the skeleton holds the same height and the first answer moves nothing.
  - **Long words:** a note gives up its side padding first (8 px down to half a pixel), then breaks at a soft hyphen placed by a small rule. Nothing is clipped or overlaps. No browser dictionary is involved: `hyphens: auto` did nothing in Chromium's headless shell on Linux.
  - The hour gutter narrows from 56 to 42 px ("10 AM" and no more) as the grid goes from 700 to 600 px. That lets "Independence" stay whole at 768 px.
  - **Measured on the live page** (the build at the gate, 2026-12-27; the prototype these rules were approved on read up to 5 px less):

    | Case | Day column | Header, fine / touch | Hyphenated |
    |---|---|---|---|
    | 768, default rail | 84 px | 145 / 151 | none |
    | 1024, default rail | 117 px | 115 / 135 | none |
    | 1280, default rail | 125 px | 115 / 135 | none |
    | 1440, default rail | 148 px | 100 / 120 | none |
    | 1920, default rail | 217 px | 84 / 104 | none |
    | 1440, assistant open | 92 px | 145 / 151 | none |
    | 1024, rail expanded | 89 px | 145 / 151 | none |
    | 1680, both panels | 77 px | 161 / 167 | Indepen-dence, Thanks-giving |
    | 1280, assistant open | 71 px | 178 / 184 | Indepen-dence, Thanks-giving |
    | 768, rail expanded | 57 px | 195 / 195 | those two and Christ-mas |

  - 1.11a's 76 px header cut words off on the live page ("Thanksgivir", "Independ", "Clocks go forward 1…"); its gate never checked for clipping.
  - **When a side panel or the rail opens or closes**, its width runs on a 465 ms spring. The header is laid out at the column's *settled* width: the grid reads where the running width transitions will end, before anything paints. Narrowing uses that width from the first frame; widening uses it once the column reaches it. So the header changes once. The width is measured on the first day shown, for as long as that day is in the page: another week brings new days, and a removed one measures 0 px. A showing glides only when its own day, time or lane changed, never because the page around it moved.
- **B4: "These hours changed since you opened them."** compares the agent's weekly hours and origin with what the editor opened with, after any refetch. An exception added elsewhere compares equal. A clean form never updates by itself (its rows would move without input): Reload does it.
  - An open exception sheet whose exception is deleted elsewhere says "This time off no longer exists." or "These extra hours no longer exist." in place of its body.
- **B5: D7's warning** counts the agent's confirmed showings that overlap the time off, haven't started and aren't waiting to be cancelled.
  - Only the stretch from now to the horizon can hold any, so it asks `calendar.get` for that part of the range, in pieces of 43 days or less (config allows a horizon of 60 days).
  - It appears 300 ms after the range is valid, at the end of the form, politely, and never blocks Save. Beside Save, the footer's message line sums it up ("2 showings are booked in this time."), so it's in view at 390 px too.
  - Before Save the showings are text (leaving the unsaved form would only raise the guard). Save follows the new ID, and the saved view links to them.
- **B6: `?live=availability`** (ADR-0015 "Revision 1.11") changes hours and exceptions as someone else would.
- **B7: the expired sentence** is "The times shown were out of date. These are the times free now." It fits both of the server's causes (§6). The day strip's "Too soon" stays.
- **B8: new controls.**
  - **`TimePicker`** in `packages/ui`, on Base UI's `Combobox` (no new dependency; about 15 KiB, only when an editor opens). Its step is the vertical's `slotStepMin`. The contract and config allow any `HH:MM`, so a stored time off the grid is its own selected option: opening and closing an agent's hours sends nothing, and a save keeps that time unless it was changed. Times keep their order in RTL (`<bdi>`, `dir="auto"`).
  - **"Copy to other days…"** is a popover with a `fieldset` of checkboxes, **Copy** and **Cancel**. A menu of checkbox items would close on Enter before Apply.
- **B9: the held layout.** Two things around the calendar's content decide where everything below them sits: the grid's hour range and the agent's hours line. They change only at these moments:
  1. the first answer for the shown week, after a load or a week change, so a week that needs a wider range never stays clipped;
  2. a change of view or agent;
  3. a calendar sheet closing by the person's action (its buttons, Esc, the backdrop, Back, a cancel or a delete);
  4. Undo or Retry in a calendar toast, and Reload;
  5. at once, when a confirmed showing would fall outside the range: the range widens (never narrows) and the shift is reported. **A showing is never hidden or misplaced.**

  Anything else that arrives on its own (a save's late answer, a change made elsewhere) redraws inside the held layout.
  - **When a failed delete or cancel comes back by itself:** a showing outside the range widens it at once; an exception waits for the next of these moments, its band cut at the grid's edge. Its button and its agenda row are back at once.
  - The hours editor stays open after Save, so its own change to the layout lands when it closes.
  - The tradeoff: after a change made elsewhere, the agent's hours line can lag the grid's shading. A state page shows it.
- **B10: messages inside the editors move nothing.** Each footer reserves a message line as tall as its longest message (a failed save, B4's notice, B5's summary). **1.14a (owner, decision 55):** a failed save no longer hides B4's notice; one line says both, "Not saved, and these hours changed since you opened them.", with Reload. The listing editor's longer sentence would make the reserved line 12 px taller on desktop, in every state. The inherited notice swaps its text inside a box sized for the longer one. The agenda's exception rows join its glide keys.
- **B11: bundle estimates** ("the page adds", shared chunks included): the first load and the landing +0.05 to 0.10 KiB (the search parser), the calendar page 39–40 KiB, the hours editor 24–28 KiB, the exception sheet 27–31 KiB.
- **B12: extra gate checks.** Clipping in every day header on the live page and the state pages (768, 1024, 1280, 1440 and 1920, fine and touch, and the squeezed cases above); both worst-case headers at the live column widths; header heights compared at equal column widths; CLS and on-screen movement when the assistant or the rail opens and closes; D7's warning at 390 px.
- **Carried:** to 1.14, the 1.10 editors' own notices (a save failure on a new footer line, "changed since you opened it" at the top of the body), never measured with latency; to 3.6, the chat's "That time is no longer available. Choose another time above.", which has B7's flaw.
- **Sources (2026-12-27, search results rather than full pages):** [MDN `menuitemcheckbox`](https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Roles/menuitemcheckbox_role) (Enter toggles the item and closes the menu); [USWDS time picker](https://designsystem.digital.gov/components/time-picker) (typing filters over the whole option text); [GOV.UK radios](https://design-system.service.gov.uk/components/radios/) (don't preselect). Base UI's `Combobox` was measured with esbuild 0.28.2: +14.8 KiB gzip over the calendar page's own parts, 13.1 of them shared with the command menu's `Autocomplete`.

### The 1.11b gate (owner, 2026-12-27 to 28; decision 46; signed off)
- **Found and fixed before the final runs:**
  - **The day headers collapsed after any week change.** Their height went from 100 to 421 px, because the width was measured on the first day ever shown, which another week replaces. 1.11a's `cls-week-change`, run again on this build, caught it (CLS 0.1155); the new header checks hadn't changed the week. They do now (`moving-around`), with a probe.
  - **Lists jumped when a second change landed while the first one's glide was running** (38 px in one frame in the agenda). The cause was in `catalog/flip.ts`, the glide the catalog, knowledge and the agenda share: it kept an element's place while it was moving. It now keeps places without their glides and starts a new glide from where the element is on screen, as the week view already did. Checked on all three lists.
  - `check:bundle` counted the editors' files, so an import that isn't lazy passed (§25). Two property tests rarely generated a valid case; their generators now have minimum counts.
  - A URL naming two sheets opened both; it opens the first. The router hands a page its parent's raw params too, so 1.11a's page went blank on a malformed `week`; the page now parses them again.
  - In the agenda, a day's changes were listed agent by agent, and a wrapped row could start with a dot.
  - The hour labels sat 1 px from the card's edge at 768 px.
  - Copying a day left a failed save's message in the footer.
- **Changed in code approved earlier:** `catalog/flip.ts` (above); the agenda's rows; the booking sheet's sentence (B7); how the calendar's route reads its search params; pronouns in 1.11a's state texts; the toasts' place on the state pages, now the workspace's own.
- **Owner decisions (2026-12-28):**
  1. **"End time must be in the future" (§20) stays.** Otherwise a mistyped past entry could never be deleted.
  2. **While a time list is open, the rest of the page is hidden from screen readers: accepted.** Base UI 1.9.0 always does this for a field outside its popup, and has no setting for it (`combobox/popup/ComboboxPopup.js`: `focusManagerModal = !inputInsidePopup || modal`). The axe exception stays limited to an open time list. Recorded beside ADR-0016's item 7; check it again when Base UI is updated.
  3. **The hour gutter** narrowing between 700 and 600 px (B3): fine as built.
  4. **A day's changes earliest first** (B3): yes.
  5. **Showings in narrow columns, malformed links and the Properties table** go to 1.11c, not into this commit.
- **The owner's extra checks at the sign-off.** Properties and Knowledge were signed off before `catalog/flip.ts` changed, so both were checked again at 1440 px with real clicks:
  - a delete with Undo and a failed delete coming back on both pages, and filter changes on Properties, one of them while the cards still glided (answers after 10 and 400 ms);
  - in every frame, no card or row moved without a glide, each glide started 0.0 px from where the thing was drawn, and after an Undo, a failed delete or a cleared filter everything was back in its place. CLS 0.0000, but for 0.000005 when "24 properties" becomes "8 properties": the line is right-aligned and loses a digit, and no word moves;
  - three planted faults were caught: nothing gliding, one glide missing, and glides starting 40 px off.
- **Measured and left alone (for 1.11c):**
  - **The client's name is missing from showings in narrow day columns,** as it was in 1.11a, though design-system §11 asks for the start time and the client. The owner found it at 768 px; counted on this build, it goes further. "All agents" shows 6 showings in the week, one agent 2:

    | Layout | Inside a day column | All agents | One agent |
    |---|---|---|---|
    | 768, rail open | 55.6 px | all missing | all missing |
    | 1280, assistant open | 69.8 px | all missing | all missing |
    | 1680, both panels | 76.1 px | all missing | all missing |
    | 768 | 82.8 px | all missing | all missing |
    | 1024, rail open | 88.2 px | all missing | all missing |
    | 1440, assistant open | 90.7 px | all missing | all missing |
    | 1024 | 115.8 px | 5 missing, 1 cut | 2 cut |
    | 1280 | 124.4 px | 2 missing, 4 cut | 2 cut |
    | 1440 | 147.3 px | 6 cut ("Nadia…", "Ja…") | 2 cut |
    | 1920 | 215.8 px | all whole | all whole |

    The block's accessible name always has the time, the client, the service and the agent.
  - A showing's time is cut in narrow day columns ("10:00 A"), by 2 to 34 px, as it was in 1.11a's build. It happens at 768 px, at 1024 with the rail open, at 1280 with the assistant open and at 1680 with both panels.
  - **In right-to-left the week view draws its times backwards** ("AM 10:00", "AM 9"): all 10 hour labels and every showing. The agenda, the sheets, the time fields and the time list read correctly.
  - The catalog's table (1.10a) never glides: its rows have no `data-flip-key`, so they jump 54 px when a listing is deleted elsewhere (CLS 0.0141).
  - Malformed links on three earlier pages, with the same cause as the calendar's `week`: `?doc=` on Knowledge, `?item=` on Properties and `?lead=` on the pipeline open a sheet that says it couldn't load, and a malformed pipeline `view`, `urgency` or `stage` fails the whole board ("We couldn't load your clients"). The fix is the calendar's: one line per route, parsing the params again.
- **What Chrome counts though nothing jumps:**
  - Its CLS takes the whole layout move of anything already animating: about 0.03 in the agenda when someone else's second change lands during a glide, and up to 0.2030 in the catalog's grid (0.1952 and 0.2030 in the two final runs).
  - **`assistant-steady` recorded CLS 0.0565 at 1280 and 0.0101 at 1440 in the full run, and passed,** because its rule judged the headers and the showings but not CLS. Alone on the machine it was 0.0000. Chrome lets shifts through for 500 ms after a click; with four pages running, part of the panel's own slide was drawn after that (at 1280, all shifts together, the click's included, came to 0.236, against 0.229 alone). The check now judges CLS in a run alone, which `run-gate.sh` includes: 0.0000 in all 12 rows, and it fails when a late shift is planted.

### 1.11c additions (owner, 2026-12-28; decision 47)
The plan came with a measured trial build; the owner approved it with four changes (marked **owner's change**).
"Room" is what a showing's text gets: the settled day column divided by its lanes, less 12 px (2 px of gap, 1 px of border and 3 px of padding a side). The widths below have a visible scrollbar (15 px, as Chrome shows on Windows and Linux).

- **C1: the time, then the client, a line each; the property third where there's height for it.** What doesn't fit is left out whole, never cut, in this order:
  1. AM/PM (it needs 78 px of room with the initials, 58 without);
  2. the video icon (64 px);
  3. **the initials (55 px), so they go in lanes under 67 px, and at 768 px with the rail open.** This is an exception to PLAN's "Keep the agent's initials under "All agents"" (owner). They sit at the end of the time's line.

  The time and the start of the client's name stay in every layout. The name ends in "…" where it's longer than its line. The accessible name starts with the visible text and always has the times with AM/PM, the client, the service, the agent and the property.

  | Layout (mouse, "All agents") | Room | One showing | Two at once | Three at once | One line (no room to grow, C4) |
  |---|---|---|---|---|---|
  | 768, rail open | 41 px | "10:00", "Nadi…" | "2 ⌄", "Nadi…" | "3 ⌄", "Nadi…" | "Nadi…" |
  | 1280, assistant open | 56 px | + initials | "2 ⌄", "Nadia,…" | "3 ⌄", "Nadia,…" | "Nadi…", initials |
  | 1680, both panels | 62 px | + initials | "2 ⌄", "Nadia, R…" | "3 ⌄", "Nadia, R…" | "Nadia…", initials |
  | 768 | 69 px | + initials and icon | "2 showings", "Nadia, Ruth" | "3 showings", "Nadia, Rut…" | "Nadia…", initials |
  | 1024, rail open | 74 px | + initials and icon | "2 showings", "Nadia, Ruth" | "3 showings", "Nadia, Ruth…" | "Nadia B…", initials |
  | 1440, assistant open | 77 px | + initials and icon | "2 showings", "Nadia, Ruth" | "3 showings", "Nadia, Ruth…" | "Nadia B…", initials |
  | 1024 | 102 px | + AM/PM | both, "10:00", "Nadia…", no initials | one, and "+2", "Ruth,…" | "9:00 Nadia…", initials |
  | 1280 | 110 px | + AM/PM | both, "10:00", "Nadia…", no initials | one, and "+2", "Ruth, B…" | "9:00 Nadia…", initials |
  | 1440 | 133 px | + AM/PM, in full | both, with initials | three, "10:00", "Nadi…", no initials | "9:00 Nadia Broo…", initials |
  | 1920 | 202 px | + AM/PM, in full | both, in full | three, with initials | "9:00 Nadia Brooks", initials |

  - **Corrected while building (2026-12-28):** seven cells of the plan's version of this table were copied wrongly from its own log. At 768 px with the rail open, the names under "2" and "3" start "Nadi…", not "Nadia,…". The other five show a little more than the plan said: two and three at once at 1680 with both panels, and three at once at 1024 with the rail open, at 1440 with the assistant open and at 1280. In these cells the trial build and the final build measure the same.

- **C2: a lane is at least 48 px wide with a mouse too** (it was 32): that leaves 36 px for the text, a whole time and three or four letters. Narrower than that, showings at the same time become one button: "3 showings", or "+2" beside the ones that fit, with the clients' first names under it.
  - **Where "3 showings" doesn't fit, the button says "3" with a small chevron** (tried while building, as the owner asked). A number alone doesn't say what it counts; the chevron says that it opens a list, and fits in every layout. "11:00 +1" over "Ruth, Ben" was the other idea: it reads as a third client, repeats a time that the place on the grid already shows, needs 54 px, so it's cut at 768 px with the rail open, and its "+1" isn't in the button's name.
- **C3: a block shorter than two lines grows to them (36 px with a mouse) where the time below is free.** It never covers another showing, another group of showings or the grid's end. A 20-minute showing is 24 px tall at 72 px an hour, one line. **Why it's honest here:** the agent has a 10-minute buffer after a 20-minute showing, so nobody can book them then anyway.
  - It isn't Google Calendar's default: since July 2020 short events there keep their real length, and "Display shorter events the same size as 30 minute events" is a setting (on by default only for accounts in Arabic, Chinese, Japanese and Korean, so that the text stays legible).
  - **Owner's change:** the "3 showings" and "+2" buttons grow the same way. In the trial build only single showings did, so 20-minute showings at the same time squeezed the button's two lines.
- **C4 (owner's change): a block with no room to grow has one line.** In the demo it never happens, but with back-to-back 20-minute appointments about half can't grow. When the time and the client don't both fit on that line, **the client stays**: the block's place on the grid already shows the time.
  - **What gives way on one line, in order (measured while building):** the time (it needs 94 px of room under "All agents", 74 with one agent), then the initials (55 px, as with two lines); the client stays at every width. The line never has AM/PM or the video icon; the accessible name has both. The last column of the table above shows it under "All agents"; with one agent the time stays from 1024 px with the rail open, because there are no initials beside it.
  - **"3 showings" with no room to grow** is one line too: the word, or the number and its chevron, without the names.
- **C5: new times, lanes or a new settled width make new text**, drawn at its place instead of sliding there. Nothing moves inside a block when a second or third showing arrives, or when a panel opens or closes (CLS 0 in the trial build).
  - **While a panel moves, everything in a block is laid out at the settled width:** what a line shows, on one line and in the buttons too, and the width of each name and of the property. The gate's rehearsal found names and the property's "…" following the block's moving edge, letter by letter: 18 widths on the way at 1280, now only the old one and the new one.
  - **The settled width counts a panel's margin too** (`calendar/settled.ts`, from 1.11b). A side panel moves 12 px of margin along with its width, so the settled width started up to 1.7 px too wide and followed the panel for a quarter of a second. The day headers use the same width.
- **C6: right-to-left.** The hour labels, a showing's time, the "+N" button and its list keep their times in order (`<bdi>`).
- **C7: malformed links.** Properties, Knowledge and Pipeline read their search params through their own parser again, as the calendar does since 1.11b: the router hands a page its parent's raw ones too. Properties does it once per change, because its request is built from them.
- **C8: the Properties table glides only for a delete, its Undo and a failed delete coming back.** Each row draws its own line, because a collapsed border belongs to the table and stays behind; the table's card never shows a vertical scrollbar while rows glide. The grid's cards are unchanged.
  - Sorting never glides: the rows are see-through, and they'd cross each other.
  - **Owner's change:** a filter or a search shows its results at once. In the trial build four of five results started out of sight, and the last was in after 0.48 s.
  - **The rule as built** (`catalog/flip.ts`, `nextList`): rows glide when the list still answers the same question (filters, search and sort), every row in it has been on screen for that question, and the rows that stay keep their order. So the answer to a new question is there at once, and so is a new property, a row that moves because its price changed, or the next page. The question changes when its answer arrives, not when it's asked: until then the old rows are still on screen.
  - **Results that land late (measured; not changed in this step):** Chrome doesn't count a jump within 0.5 s of a key or a click. The search box waits 0.3 s before it asks, so up to about 0.2 s of server time costs nothing. Later than that, "condo" (24 rows → 4) counts as 0.15 with a visible scrollbar and 0.12 without, the same as on 1.11b's build. The grid and Pipeline's table stay at 0. The owner left it for 2.11, when the real API's delays are known ("The 1.11c gate").
- **C9: the state pages share one prepared seed per instant, frozen all the way down.** Preparing it was 97% of the 76-state test (2.9 of 3.0 s: 72 stores, 70 of them at one instant). A route that changed a stored row in place would throw. Only the chat's routes do that, and a chat always starts its own conversation (checked by the owner).
- **C10 (owner's change): the page check fails any line cut by more than 1 px**, and also runs at widths from 768 to 1920 in small steps, with and without the assistant: lanes and AM/PM switch between the ten layouts above. Each layout is also compared with the tables, because a fault can look tidy (a lane that doesn't know it's a lane passed at 1920).
  - **The small steps found one fault that the ten layouts don't show:** at 1664 px, morning showings had lost "AM" while afternoon ones kept "PM", because "AM" is a little wider. AM/PM now keeps the wider one's room, and a one-digit hour a second digit's, so a part stays or goes for the whole week.
  - **With one exception, found at the sign-off:** where letters keep their real widths, as on a Mac, a one-digit hour asks for 0.14 px more room than a two-digit one, because `1ch` is the font's ordinary zero and not the fixed-width one the times use. So at about one window width in each layout AM/PM shows on some showings and not on others (1 of 49 widths, at 1292 px with the assistant open and one agent). The gate's Chrome rounds each letter to whole pixels and couldn't see it. Nothing is cut. **Decided for 1.14 (owner, 2026-12-28; decision 49):** a one-digit hour gets the room of a real second digit instead of `1ch`. Its check uses real letter widths and steps under 0.14 px, and fails on today's rule. **Done in 1.14a:** the room is an unseen real "0" beside AM/PM.
- **Tried, as the owner asked:**
  - **A bare "3":** the chevron, built in (C2).
  - **Chrome's "Large" font size (20 px), measured and not changed in this step:** the text is sized in rem, its lines in px, so letters lose their bottoms. Under "All agents" and with one agent, the page check finds 83 problems at 1440 and 75 at 768, 749 in the ten layouts: the time shows 16 of its 19 px, the client and the names 15 or 16 of 19, and the initials lose 4 of 20 px. **This step introduced that cut:** 1.11b's lines grew with the text (19 of 19 px at "Large"), and the new ones have a fixed height. 1.11b lost the client instead, in 7 of the 8 showings checked at 768 and 1440. The way out, planned for 1.14: line heights in rem, and the grid's own sizes multiplied by the page's font size ÷ 16. In a trial build that leaves 19 problems, all at 768 with the rail open, and changes nothing at the normal size.
- **Known limits, accepted:** "10 h 30" (fr-CA) is cut at 768 px with the rail open; with the text spacing of WCAG 1.4.12, three showings at once at 1440 lose the time's last digit.
- **The app's own Text size (Appearance: S 15 px, M 16, L 17), checked at the sign-off** in the ten layouts, mouse and touch, all agents and one, with letters as three screens draw them (Linux, a Mac, a dense Linux screen):
  - **S and M:** nothing is cut.
  - **L:** nothing is cut by more than 1 px in the ten layouts. The initials lose 1 of their 17 px at the bottom. On a dense screen a name's line loses 0.5 of 15.5 px, and a time in a third of a 146 px column 0.8 of 37.5.
  - **L between the ten layouts:** in lanes barely over 48 px (36 px of room), a dense screen draws "10:00" 37.5 px wide, and its last digit loses up to 1.4 px. That's at 6 of the 146 widths checked with a mouse (every 16 px from 768 to 1920, with and without the assistant), and at 6 on touch.
  - At L, three showings at once at 1440 become one and "+2": the wider rail leaves a column 143.95 px wide, and three lanes need 144.
- **Size limits (stop and ask above them):** the calendar page 43.7 KiB, the Properties page 41.9, CSS 22.1, first-load JS 121.5, the landing's JS 150.1.
- **How it's left out whole:** each line wraps, and what doesn't fit lands on a second line that isn't shown. There are no width thresholds in JS, so any language or font decides for itself. There's no container query either: in Chromium, pressing a button inside a size container scrolls its scroller (found at 1.8a, ADR-0018).
- **Sources (2026-12-28; the first four read as full pages, the rest as search results):**
  - Short events: Google, July 7, 2020: https://workspaceupdates.googleblog.com/2020/07/better-visualize-shorter-meetings-in-calendar.html
  - FullCalendar 7.2: `eventMinHeight` (default 15 px) https://fullcalendar.io/docs/eventMinHeight , `eventShortHeight` (below 30 px an event is one line) https://fullcalendar.io/docs/eventShortHeight and `eventMaxStack` (the rest go behind a link) https://fullcalendar.io/docs/eventMaxStack
  - Cal.com 4.0.0 puts the title first and the time after it on one line, up to 30 minutes: https://raw.githubusercontent.com/calcom/cal.com/v4.0.0/packages/features/calendars/weeklyview/components/event/Event.tsx
  - react-big-calendar gives the time and the title a block each: https://github.com/jquense/react-big-calendar/blob/master/src/TimeGridEvent.js
  - Collapsed borders belong to the table and stay behind when a row or cell moves: https://bugzilla.mozilla.org/show_bug.cgi?id=1450584 , https://bugzilla.mozilla.org/show_bug.cgi?id=688556 , https://developer.chrome.com/blog/tablesng
  - The space before AM/PM: ICU 72 writes a narrow no-break one (U+202F), and browsers put a normal space back: https://bugzilla.mozilla.org/show_bug.cgi?id=1806042 , https://bugs.webkit.org/show_bug.cgi?id=252147

### The 1.11c gate (owner, 2026-12-28; decision 48; signed off)
- **The owner's first change, confirmed:** on the trial build, three 20-minute showings at once made a button 24 px tall, with 9.3 and 8.7 px left of its two 15 px lines. Groups now grow as single showings do, and have one line where they can't.
- **Decided while building, inside what was approved:**
  1. A showing on one line gives up its time first, then its initials (C4).
  2. The bare "3" got a chevron (C2).
  3. AM and PM keep the wider one's room, and a one-digit hour a second digit's (C10).
  4. The table's rule compares questions, not lists (C8).
  5. While a panel moves, all of a block's text is held at the settled width, which now counts the panel's margin (C5).
  6. The state pages are 80, was 76: two showings at once, the list open, 20-minute ones at once, and back-to-back ones. A state page can now have a width of its own, so that the list's page has narrow columns on any screen.
- **`packages/ui`'s `Table` never scrolls up and down inside its card.** Pipeline's table uses it too. A table taller than its card doesn't exist there: the card grows with it.
- **The owner also approved** the chevron, the same room for AM and PM, the panel's margin in the settled width, the corrected table and the 80 state pages.
- **Three choices, measured in trial builds; none built in this step (the owner's answers):**
  1. **Results that land late on the Properties table (C8): not now.** New rows change Chrome's number, not what people see: the rows swap at the same moment either way, and each row's photo would become a new lazy image that can flash. Measured again in 2.11, with the real API's delays. The trial (`scripts/variants/rekey.py` in the evidence folder): make new rows for each new question, so that Chrome has nothing that jumped. 0.15 becomes 0.003 with a visible scrollbar, and 0.12 becomes 0.0012 without: what's left is the header cells following the new column widths, and the scrollbar going. With fixed column widths it's 0.0000 without a scrollbar, but those need a design for narrow screens.
  2. **Larger text: yes, for every page, in 1.14.** The calendar part starts from the trial `scripts/variants/large.py` (lines and hours that grow with the text, above). 1.14 decides what gives way at 768 px with the rail open.
  3. **A new property on the table: left as it is.** Only a delete, its Undo and a failed delete glide. Its neighbours jump 54 px behind the open sheet, as they always did. When the save takes longer than about half a second, Chrome counts it: 0.02 at 0.7 s. Gliding them, as the cards do, would make it 0.
- **Found on the way, not new and not changed** (1.11b's signed-off build does the same):
  - **A toast takes its new middle at once when a sheet closes:** 8 or 112 px sideways. On a slow machine Chrome counts it, up to 0.005. **Fixed in 1.14a:** a toast someone can already see keeps its place unless it would cover something (`mayStay` in `shell/toast-area.ts`), and `live-calendar`'s exception is gone.
  - **The page's scrollbar comes with the data:** what sits at the end of a line moves 15 px. That's 0.0005 at most on Properties, Pipeline and the agenda at 1440, and 0.01 to 0.02 in right-to-left. It's 0 without a scrollbar. Also 1.14.
  - **The Properties table is wider than its card up to about 1500 px:** 1,132 px in 1,081 at 1440, so "From demo" is cut off at the card's edge until the table is scrolled sideways. Also 1.14.

## Alternatives considered
| Option | Why not |
|---|---|
| (a) Inherit exceptions with a hide override | Needs `origin` on the contract, an `availability_exception` entity in `tenant_overrides` and "From demo" badges on time off, while exceptions are dated rows with the bookings' staleness |
| (a) Don't inherit exceptions | The demo loses its open house and closing appointment |
| (b) Holidays in the brand registry or a build-time module | Duplicates the server's resolution of recurring dates; the response is the grid's one source |
| (d) Refetch the calendar on focus or poll | Another tab still wouldn't see a change while it's in front; an event is the 1.9b pattern |
| Cancel sent at once, Undo by re-booking | Needs a new slot token, which the lead time can refuse; Undo would sometimes fail |
| Agent columns in the week view | About 48 px per agent at 1440 px, and the contract allows 20 agents |
| A 24-hour grid in its own scroller, opened at the opening hour (the brief's wording) | A nested scroller beside the shell's whole-page scroll, a jump on load, unstable screenshots (U2 crops instead) |
| An ARIA grid with arrow keys | Poor screen-reader support for calendars; sections with headings and buttons in time order work everywhere |
| Drag to reschedule | WCAG 2.5.7 needs a single-pointer path anyway; "Change time" is that path |
| `<input type="time">` / `type="date"` | Browser-dependent display and 12/24-hour format (not the brand locale's); GOV.UK's three fields and the USWDS combobox are tested patterns |
| Temporal or a date library | Temporal isn't on iOS Safari yet (December 2026); `core`'s time code already handles DST |
| Editing an exception (1.11b): `exceptions.update`, or delete then create | A 32nd endpoint and a contract change for a dated row; or two writes that can half-fail, with a new ID mid-sheet |
| A header height by viewport breakpoint (1.11b) | The rail, two side panels and the text size change a day column's width at the same viewport |
| Days with a minimum width, the week scrolling sideways below it (1.11b; Claude's pitch, not taken) | A nested scroller for a few words a year; giving up padding first and hyphenating keeps every word readable |
| The browser's own hyphenation (1.11b) | Depends on dictionaries that some browsers download later or don't have |
| A menu of checkbox items for "Copy to other days…" (1.11b) | Enter toggles an item and closes the menu, so the choices are lost before Apply |
| `getWeekInfo()` at runtime | Baseline only since July 2026, and missing from Node 22; the build-time value is the same in every browser |

## Consequences
- **Positive:**
  - The calendar reads in the office's time everywhere, correct across clock changes.
  - Every view has an accessible list alternative.
  - Cancel always has a working Undo.
  - The mocks match C2.2's rules before 2.4–2.6 exist.
- **Negative:**
  - Two more contract members (`holidays`, `excludeBookingId`) and one event type.
  - Taller hours on touch make the week view long. Touch tablets therefore open on the agenda.
  - Other tabs see a cancelled showing for up to 10 s.
  - The cropped range can grow in a week with an unusual booking.
- **For later steps:**
  - **2.4:** starts on the step grid; extra openings merged with regular hours; holidays closing regular hours but not extra openings; blackouts checked again at booking.
  - **2.6:**
    - reschedule's `UPDATE` adds `AND status = 'confirmed'`, and a cancelled row answers `STALE_VERSION`;
    - `excludeBookingId` must name a booking of the session's tenant;
    - a token for an overlapping time, used for a create, still fails at insert with `SLOT_TAKEN`;
    - past showings can't be cancelled or moved.
  - **2.10:** exceptions are cloned and re-anchored with the bookings; a first write aimed at a seed row's ID resolves to its clone.

## Verification
- **1.11a (2026-12-27; PASS).** Every final run started after the last code edit, at 23:21:39 on 2026-12-26 (`calendar/booking-sheet.tsx`, the notice's focus guard):
  - **Negative probes:** 40. The full run (23:29:49–23:44:06) caught 39. Probe 32 (a nested FLIP without the ancestor's share) slipped past the CLS check; it was caught alone at 23:46:13 by the on-screen check, which was added to the evidence scripts, not the repo. That check's clean-tree control watched 13 cards and rows. Every planted file was restored byte for byte.
  - **Verification runs:** `pnpm verify --force` 21/21 with 0 cached (23:46:52–23:48:45); `check:bundle` 22/22 (23:49:01–23:49:23); both `white-label:validate` runs, `fixtures:validate` and the route tree (by 23:49:40).
  - **Checker:** part A, 208 loads across the 42 states, 0 problems (23:50:18–00:03:37); part B, 24/24 (00:04:18–00:26:11); the self-audit, 121 screenshots, 0 problems (00:26:30–00:36:02).
  - **Final run on the production build** (2026-12-27, after the review server was stopped):
    - `pnpm verify --force` 21/21 with 0 cached (09:59:02–10:00:32): platform 528, ui 329, contracts 761, config 276, core 56, real estate 20, agency 3, and ai, db and evals 1 each.
    - `check:bundle` 22/22 (10:00:42–10:00:53): the calendar off the first load in 17 lazy files, with the sizes in `PROGRESS.md` decision 44.
    - Both validators and `fixtures:validate` valid, and the route tree unchanged (by 10:01:07).
  - Details: `PROGRESS.md` (the 1.11a row, decision 44); the evidence is in `~/orvix-archive/gates/step-1-11/1.11a/`.
- **1.11b (2026-12-28; PASS).** Every final run started after the last code edit, at 22:58:03 on 2026-12-27 (`calendar/hours-editor.tsx` and `calendar/exception-sheet.tsx`: a copied day clears a failed save's message; the agents' noun in the sheet's description):
  - **Negative probes:** 56, all caught (unit 19, time picker 3, live 31, bundle 3); every planted file restored byte for byte (23:02–23:27).
  - **Verification runs:** `pnpm verify --force` 21/21 with 0 cached (23:27:06–23:28:51): platform 562 (was 528), ui 348 (was 329; 280 in Chromium, was 268), contracts 762 (was 761), core 59 (was 56), config 276, real estate 20, agency 3, and ai, db and evals 1 each. `check:bundle` 22/22 (23:28:59–23:29:17). Both validators and `fixtures:validate` valid, and the route tree unchanged (by 23:29:32).
  - **Bundle** (1.11a's in brackets): first load 121.28 KiB (121.20), landing 149.84 (149.72), CSS 21.39 (20.79), the calendar page 42.45 (36.93; B11 estimated 39–40), the booking sheet 8.01 (8.00), the hours editor 24.98 and the exception sheet 30.51, shared chunks included. The Worker is unchanged at 23.18 / 9.01 KiB.
    - **Three earlier parts grew though they load the same modules** (both commits built with source maps; `studies/chunk-diff.py`). The listing editor went from 12.83 to 14.31 KiB, in 7 files instead of 4: its checkbox, radio and switch are now files of their own, because this step's editors use them too, and small files compress less well. As one file it would have grown by 0.22 KiB.
    - The catalog page went from 41.01 to 41.33 KiB and the knowledge page from 12.19 to 12.44: `flip.ts` is 156 bytes larger, and the plus icon became a file of its own, because the hours editor uses it too.
  - **Checker:** Part A, 394 views of the 76 states, 0 problems; Part B, the day headers and panels 11/11, the editors, live changes and glides 21/21, and 1.11a's checks on this build 29/29 with its 72 sheet-flow rows at CLS 0.0000; the self-audit, 258 screenshots, 0 problems.
  - **What the checks got wrong, fixed in the checks:** two editor checks waited a fixed time instead of a state, and failed once with eight pages running. Chrome's full-page capture shrinks the window to 1 px for a moment, so a picture of the held layout showed it let go; pictures are now taken in a window as tall as the page. The panel check printed a CLS that it didn't judge (above).
  - **Final run on the production build** (2026-12-28, after the review server was stopped):
    - `pnpm verify --force` 21/21 with 0 cached (01:02:01–01:04:13), with the same counts as above.
    - `check:bundle` 22/22 (01:04:13–01:04:28), with the same sizes; the calendar is off the first load in 30 lazy files.
    - Both validators and `fixtures:validate` valid, and the route tree unchanged (by 01:04:35).
  - Details: `PROGRESS.md` (the 1.11b row, decision 46); the evidence is in `~/orvix-archive/gates/step-1-11/1.11b/`.
- **1.11c (2026-12-28; PASS).** Every final run started after the last code edit (`calendar/settled.ts`, the panel's margin), on one and the same code (its hash was checked before and after the probes):
  - **Verification runs:** `pnpm verify --force` 21/21 with 0 cached (15:34:13–15:37:02): platform 576 (was 562), ui 354 (was 348; the 6 new ones run in Chromium), contracts 762, core 59, config 276, real estate 20, agency 3, and ai, db and evals 1 each. `check:bundle` 22/22, both validators, `fixtures:validate`, and the route tree unchanged (by 15:37:33).
    - A first try at 15:31 failed: a property test in `packages/contracts`, which this step doesn't touch, took 5.2 s against its limit of 5, while another project's jobs filled the processor.
  - **Negative probes:** 48, all caught (unit 17, Chromium 10, live 21), every planted file restored byte for byte (15:37–15:51).
  - **Bundle** (1.11b's in brackets): first load 121.33 KiB (121.28), landing 150.03 (149.84), CSS 21.96 (21.39), the calendar page 43.39 (42.45), Properties 41.60 (41.33). The Worker is unchanged at 9.01 KiB.
  - **Checker:** the page check, 484 showings in the ten layouts and 15,744 in the small steps, 0 problems; the table 6/6; inside the blocks, right-to-left and 16 malformed links, 0 problems; this step's self-audit, 129 screenshots, 0 problems. All of 1.11b's gate: Part A, 422 views of the 80 states, 0 problems; headers and panels 11/11, alone on the machine 2/2; the editors 24/24; 1.11a's checks 31/31; the self-audit, 258 screenshots, 0 problems.
  - **Not all of it passed the first time.** Five parts of the first run had 6 failed checks or pictures, and the second try of those parts had 5. One was a check's own fault and one the toast above; both checks were edited (next point). The rest came from the busy machine: frames drawn more than half a second late, a page that took over 25 s to load. With the two checks edited and two pages at a time, every part is clean.
  - **Two checks were edited after they had failed:**
    - `listing-editor-toast` looked once, 1.3 s after the click, and caught the toast on its way up over Save. It now waits until the toast stops.
    - **`live-calendar` now leaves out the toast's own movement.** It had failed because the toast takes its new middle when the sheet closes (up to 0.005, the same on 1.11b's build in 7 of 15 runs). It still prints that shift, and judges everything else. The exception went with 1.14a's fix.
  - **What the checks got wrong, fixed in the checks:** 1.11b's live-availability check looks for a time off on a fixed date, while the demo's data moves with today, so on December 28 it failed on 1.11b's signed-off build too. Each group of checks now runs on its own day. Some checks waited a fixed time instead of a state or a number of frames. The panel's glide is now also taken from start to end in 40 steps, so the machine's load doesn't matter.
  - **What this gate couldn't see:** its Chrome rounds each letter's width to whole pixels (Linux, normal density), so "10:00" is 35 px at both M and L. With real widths it's 34.3 and 36.4. The page check ran again with them at the sign-off (`GATE_LETTERS`): at the normal size nothing is cut, and it found the AM/PM exception (C10).
  - **What the new Chromium test couldn't see, found before the push:** `calendar-lines.browser.test.tsx` didn't load the app's font, so it measured in a system font.
    - On this machine that's Noto Sans, and it passed. With only GitHub's fonts (Liberation and DejaVu, set through fontconfig here) Chromium drew with DejaVu Sans: a bold "10:30" was 38.20 px wide in 36 px of room, and 4 of the 6 tests failed. The likely reason is that the app's font list has `system-ui` before `sans-serif`; that wasn't tested.
    - The test now loads Inter from the app's own file and fails if the page doesn't ask for it first or the file doesn't load. "10:30" is 35.00 px with every set of fonts, and all 6 pass with this machine's fonts, GitHub's, and DejaVu alone.
    - It still catches the 10 Chromium probes, and all 354 `ui` tests pass with GitHub's fonts. Only the test changed, so the page didn't. `pnpm verify` ran again after it: 21/21 (17 cached), the same counts.
    - It can't see C10's 0.14 px: it goes 1 px at a time, and passes with real letter widths too.
  - **Final run on the production build** (2026-12-28, after the review server was stopped; no code changed since the gate):
    - `pnpm verify --force` 21/21 with 0 cached (21:10:54–21:13:18), with the same counts as above.
    - `check:bundle` 22/22 (by 21:13:40), with the same sizes; the calendar is off the first load in 31 lazy files.
    - Both validators and `fixtures:validate` valid, and the route tree unchanged (by 21:13:48).
  - Details: `PROGRESS.md` (the 1.11c row, decision 48); the evidence is in `~/orvix-archive/gates/step-1-11/1.11c/`.
