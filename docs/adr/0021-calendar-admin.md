# ADR-0021: Calendar admin: an office-time week view and agenda, a search-param booking sheet with a delayed cancel and a same-agent reschedule, hours and exception editors, exceptions cloned with bookings, and a split delivery

- **Status:** Accepted (owner, 2026-12-26, decision 43: D1–D10, the gaps (c), (e) and (g)–(k), U1–U5 and U7, and notes 1–6). 1.11a is built first (gate `127.0.0.1:4525`), then 1.11b (`127.0.0.1:4526`).
- **Date:** 2026-12-26
- **Plan step:** 1.11a, 1.11b (later: 1.13 the gallery index, 1.14 baselines, 2.4 the slot engine, 2.5 slot tokens, 2.6 the booking service, 2.10 sandboxes, 2.11 the routes, 2.13 realtime)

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
   - A confirm step shows the server's label ("Move to Tue, Dec 15 · 2:00 – 2:30 PM EST?") with **Move showing** and Back. Then `PATCH` with the version, and a toast. **There is no Undo** (moving it again undoes it).
   - Nothing retries on its own:
     - `SLOT_TAKEN` shows the 3 alternatives from the problem;
     - `SLOT_TOKEN_EXPIRED` reloads the day's times with a sentence;
     - `STALE_VERSION` shows "This showing changed since you opened it" with Reload.
7. **D7: time off over booked showings warns, with links to them, and never blocks or cancels** (1.11b). The server stays permissive: the slot engine stops offering the time, and existing bookings stay (Acuity's behaviour).
8. **D8: office time everywhere**, labelled from `Intl`: "Times in Eastern Time (ET), the office's time zone" (`longGeneric` / `shortGeneric`).
   - "Today", the current-time line and every position use the office's date and wall clock.
   - When the viewer's zone differs, the booking sheet adds their own time on a second line ("8:00 PM your time (Pakistan Standard Time)").
9. **D9: an agent Select** in the page header, "All agents" by default, with `?agent=<key>`. It's a Select, not columns: three columns per day leave about 48 px each at 1440 px, and the contract allows 20 agents.
10. **D10: cancelled showings are hidden from the grid and the agenda.** The client drawer already lists them as "Cancelled". A cancelled showing opened by its URL shows "Cancelled" with no actions.
11. **The week grid:**
    - **Days:** 7 columns from the brand locale's first day of the week (en-US: Sunday), with a time gutter at the inline start. The day header shows the weekday and date, a "Today" capsule, and on a clock-change day "Clocks go forward 1 hour" or "Clocks go back 1 hour".
    - **Hours, cropped (U2):** from the earliest opening among the agents minus one hour to the latest closing plus one hour, in whole hours (real estate: 8 AM–7 PM), widened to include any booking or exception in the week. Before the first answer arrives, the range comes from config (`virtual:orvix-calendar`).
    - **Scale:** 72 px per hour on fine pointers; **132 px per hour on coarse pointers**, so a 20-minute showing is 44 px tall (note 2). A block is never shorter than 24 px (44 px on coarse pointers).
    - **Positions by the office wall clock:** a day runs from `zonedTimeToEpochMs(date, "00:00")` to the next midnight. A 9 AM showing sits at 9 AM before and after a clock change. Items in the repeated hour share a row; their labels carry EDT or EST from the server. Exceptions over several days are cut per day.
    - **One agent chosen:** the agent's closed hours and lunch break are a flat muted fill; time off is diagonal hatching labelled "Time off" with its note; extra hours are a dashed, brand-tinted band labelled "Extra hours". A holiday mutes the whole column and its header reads "<name> · Closed". There are forced-colours fallbacks.
    - **All agents:**
      - Bookings that overlap are packed side by side into lanes (at least 32 px wide on fine pointers, 44 px on coarse). A cluster needing more lanes than fit shows a "+N" button listing the rest in a popover of buttons.
      - Each block shows the agent's monogram (visible initials, so never colour alone).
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
    - **(k):** past and started showings are read only ("This showing has passed"), as are cancelled ones.
14. **Live (1.9b's rules):**
    - A booking arriving elsewhere rises into place with a tint that fades over 1.6 s, and its packed neighbours glide (FLIP on position; widths snap).
    - A showing moved elsewhere glides to its new place; a cancelled one fades out.
    - Only bookings made elsewhere toast ("Showing booked for …"). **U7:** on the calendar page, its View opens the booking sheet (a booking opener registered like the lead opener); elsewhere it opens the client drawer as before.
    - Under reduced motion only the tint shows, and neighbours jump (by design, as in 1.9b).
    - **U5:** a dev and preview scenario, `?live=calendar`: about 4 s after the socket connects, the mock books a showing in the visible week, then moves another and cancels a third, each with its event.
15. **U2's range and the locale come from a lazy build-time module, `virtual:orvix-calendar`**, beside `virtual:orvix-catalog` and imported only by the calendar page. Per vertical it holds:
    - the zone, used to work out "this week" before the first answer;
    - the locale's first day of the week and hour cycle, computed in Node at build time (`getWeekInfo()` when present, else `weekInfo`);
    - the slot step, the lead time and the horizon;
    - the configured opening range.
16. **U3: `excludeBookingId` on `AvailabilityQuery`** (ADR-0014 "Revision 1.11"), so "Change time" can offer the times next to the showing's own slot. The mock honours it.
17. **U4: toast attributes.** The toast area avoids any open sheet marked `data-toast-avoid`, and lifts above the element marked `data-toast-footer`. These attributes replace its two hard-coded editor lists.
    - The listing and document editors move to the attributes, and their tests pass unchanged.
    - The booking sheet (1.11a), the hours editor and the exception sheet (1.11b) carry them.
    - The observer's `attributeFilter` follows the attributes that change (note 6).
18. **The hours editor (1.11b)** is a sheet at `?hours=<agentKey>`, with the unsaved-changes guard on every exit.
    - Each day has an "Open" switch, up to 4 time ranges (add, remove), and "Copy to other days…" (a checkbox menu of days, then Apply). Ranges are sorted before Save.
    - Messages are written for people from `dayHoursProblems`: "End time must be after 9:00 AM"; "Leave a break between 12:00 PM and 1:00 PM, or join them into one".
    - **(e):** an inherited agent's hours show "These hours come from the shared demo. Saving creates your own copy; other visitors keep seeing the original.", and the button reads **Save as my copy**. A dashed "From demo" chip sits beside the agent's hours summary until they're saved.
    - "These hours changed since you opened them" with Reload follows `availability.changed`; the editor's own save is in `LocalWrites`.
19. **The exception sheet (1.11b)** at `?exception=new` or `?exception=<id>`.
    - Fields: kind (Time off / Extra hours), agent, start date and time, end date and time, an "All day" option (multi-day time off), and the note (80 characters with a counter and the shared text rules).
    - **Dates** use GOV.UK's three-field date input, in the locale's field order (month, day, year for en-US), `inputmode="numeric"`, no auto-tab, never `type="number"`, prefilled with the day you started from.
    - **Times** use the USWDS time-picker pattern: a combobox of times every 15 minutes (`slotStepMin`) in the locale's hour cycle; typing filters.
    - Deletes use hold-to-confirm and the delayed delete with Undo.
20. **Checks (note 3).** The hand-written checks mirror `ResourceHoursRequest` and `AvailabilityExceptionCreateRequest` **exactly**, proved by a two-way fast-check test with hostile input (the ADR-0020 U3 approach). Rules stricter than the contract sit outside that test, each with its own test:
    - a start date "today or in the future";
    - times picked on the 15-minute grid;
    - exceptions that have already ended are read only.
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
    - 1.11a has about 39 states (week, agenda, booking sheet); 1.11b about 27.
25. **Bundle checks:** a 22nd `check:bundle` check fails if calendar code reaches the first load or the landing: `calendar/` apart from its search parser, the booking sheet, `virtual:orvix-calendar` and, from 1.11b, the editors. It reports each chunk. The first load and the landing stay within 0.5 KiB of 120.90 KiB and 149.36 KiB, or the gate explains why not.
26. **No new dependency.**
    - `Intl` plus `core`'s time code (DST-tested since 1.4a) cover the zone, week and DST arithmetic. The new pure helpers (a day's bounds, wall-clock minutes, a clock change on a date, a week's first day) join `core/time.ts` with fast-check tests in 9 zones.
    - Temporal is Baseline only since December 2026, without iOS Safari, so it would need a polyfill.
    - A calendar library wasn't proposed, so none was measured.
27. **U6 doesn't exist:** the plan's draft listed the time and date inputs as U6, then moved them into the answer to the inputs question (§19), so the number was dropped.

### Out of scope
Dragging to reschedule; creating showings from the calendar; recurring exceptions; per-agent holidays; a month view; notifying clients; editing services; an "Open in calendar" link from the client drawer.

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
To be recorded at the 1.11a and 1.11b gates.
