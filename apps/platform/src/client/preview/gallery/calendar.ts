import { DESKTOP, type GalleryState, type IdOf } from "./types";

/** Every state of the Calendar page and its sheets (ADR-0021). */
export const CALENDAR = [
  // ── The week view ──
  {
    id: "week",
    title: "Week",
    description:
      "This week under All agents: the current-time line on Thursday, three showings, closed hours shaded where no agent is open.",
  },
  {
    id: "week-next",
    title: "Next week",
    description:
      "Four showings; Priya Raman's time off under Tuesday's heading, as a button with their monogram.",
  },
  {
    id: "week-agent",
    title: "One agent: extra hours",
    description:
      "Maya Chen chosen: the hours shaded, the Sunday open house drawn as a dashed extra-hours band, Christmas closed, and the hours summary with From demo.",
  },
  {
    id: "week-agent-split",
    title: "One agent: lunch break and time off",
    description:
      "Priya Raman chosen: closed Sunday and Monday, a lunch break each weekday, and the closing appointment as hatched time off.",
  },
  {
    id: "week-holiday",
    title: "Holiday week",
    description:
      "Christmas Day closed for everyone; Maya Chen's Sunday extra hours as a button under that day's heading.",
  },
  {
    id: "week-dst-spring",
    title: "Clocks go forward",
    description:
      "The week of Sun 14 Mar 2027 (a 23-hour Sunday): Maya Chen's weekend time off runs across the switch, cut per day; showings sit at their wall-clock times. Sunday's header holds the clock note and the time-off button.",
  },
  {
    id: "week-dst-fall",
    title: "Clocks go back",
    description: "The week of Sun 7 Nov 2027 (a 25-hour Sunday) under All agents.",
  },
  {
    id: "week-overlap",
    title: "Three showings at once",
    description:
      "Three agents' showings at the same time on Friday share lanes. In narrower columns the ones that don't fit become “+2”, and where only one lane fits, one button names all three. Each showing leaves out what its lane can't hold.",
  },
  {
    id: "week-overlap-two",
    title: "Two showings at once",
    description: "Two agents' showings at the same time on Friday, side by side from 96 px a day.",
  },
  {
    id: "week-overlap-list",
    title: "Showings at once: the list open",
    description:
      "A narrow calendar, as beside the assistant: one button for the three showings, with its list open. Where the columns are too narrow for “3 showings”, it shows the number and a chevron.",
    sizes: [DESKTOP],
  },
  {
    id: "week-overlap-short",
    title: "Short showings at once",
    description:
      "20-minute showings at the same time on Friday: at 1:00 PM they grow into the free time after them, buttons included. At 3:00 PM the next three start as they end, so the first row has one line.",
  },
  {
    id: "week-back-to-back",
    title: "Back to back, no room to grow",
    description:
      "Three 20-minute showings one right after another on Friday. The first two have one line: the client and the agent's initials, and the time only where all three fit.",
  },
  {
    id: "week-past",
    title: "A past week",
    description: "Omar Haddad's showing two weeks ago; no current-time line.",
  },
  {
    id: "week-empty",
    title: "A week with no showings",
    description: "Past the booking horizon: the hours, nothing booked.",
  },
  {
    id: "week-loading",
    title: "Loading",
    description: "Until the week arrives, a skeleton with the grid's own height (no shift).",
  },
  {
    id: "week-error",
    title: "Couldn't load",
    description: "The week didn't load: the reason and Try again.",
  },
  {
    id: "week-arrival",
    title: "Booked elsewhere",
    description:
      "A showing booked elsewhere, tinted (frozen at the start of its 1.6 s fade); the toast follows on the live page.",
  },
  {
    id: "week-moved-elsewhere",
    title: "Moved elsewhere",
    description: "Nadia Brooks's showing moved elsewhere to 1:00 PM, tinted at its new place.",
  },
  {
    id: "week-other-zone",
    title: "Viewed from another zone",
    description:
      "The same week for a viewer in Pakistan: every time stays in office time (Eastern), as the zone line says.",
  },
  // ── The agenda ──
  {
    id: "agenda",
    title: "Agenda",
    description:
      "This week as a list: each day, “Today”, closed days in one line, showings as 44 px rows.",
  },
  {
    id: "agenda-agent",
    title: "Agenda: one agent",
    description: "Priya Raman's week: the hours each day, the time off, the showings.",
  },
  {
    id: "agenda-holiday",
    title: "Agenda: holiday week",
    description: "Christmas Day closed; Maya Chen's Sunday extra hours as a line.",
  },
  {
    id: "agenda-empty",
    title: "Agenda: no showings",
    description: "Every open day says “No showings”; closed days stay one line.",
  },
  {
    id: "agenda-loading",
    title: "Agenda: loading",
    description: "Until the week arrives, a skeleton.",
  },
  {
    id: "agenda-error",
    title: "Agenda: couldn't load",
    description: "The week didn't load: the reason and Try again.",
  },
  {
    id: "agenda-arrival",
    title: "Agenda: booked elsewhere",
    description: "A showing booked elsewhere, tinted in its row.",
  },
  // ── The booking sheet ──
  {
    id: "booking",
    title: "Booking sheet",
    description:
      "Nadia Brooks's showing: when (office time), agent, client and property links, how it was booked, Change time and Cancel showing.",
  },
  {
    id: "booking-no-property",
    title: "Booking sheet: no property",
    description: "Marcus Hill's buyer consultation: no property section.",
  },
  {
    id: "booking-past",
    title: "Booking sheet: passed",
    description: "Omar Haddad's showing two weeks ago: read only, no actions.",
  },
  {
    id: "booking-cancelled",
    title: "Booking sheet: cancelled",
    description:
      "Grace Holloway's cancelled showing, opened by its link (it isn't drawn in the grid): read only.",
  },
  {
    id: "booking-loading",
    title: "Booking sheet: loading",
    description: "A showing from another week, still loading: the title's place kept.",
  },
  {
    id: "booking-not-found",
    title: "Booking sheet: not found",
    description: "A link to a showing that doesn't exist.",
  },
  {
    id: "booking-your-time",
    title: "Booking sheet: your own time",
    description:
      "For a viewer in Pakistan, a second line with their own time under the office time (D8).",
  },
  {
    id: "booking-cancel-confirm",
    title: "Cancel: confirm in place",
    description:
      "A press on Cancel showing swaps it for “Cancel the showing for Nadia Brooks?” with Keep showing and Cancel showing.",
  },
  {
    id: "booking-cancel-undo",
    title: "Cancelled, with Undo",
    description:
      "The sheet closed, the showing left the grid, and the toast offers Undo for 10 s (the request goes once it has gone).",
  },
  {
    id: "booking-cancel-failed",
    title: "Cancel failed",
    description: "The cancel didn't go through: the showing is back, with Retry.",
  },
  {
    id: "booking-cancel-stale",
    title: "Cancel: changed meanwhile",
    description:
      "The showing changed before the cancel went: it's back, with “Open showing” instead of Retry.",
  },
  {
    id: "booking-reschedule-days",
    title: "Change time: days",
    description:
      "The 7-day strip: days too soon, past the horizon or closed say why and can't be picked.",
  },
  {
    id: "booking-reschedule-times",
    title: "Change time: times",
    description: "Monday's free times for Maya Chen, as the chat's slot chips.",
  },
  {
    id: "booking-reschedule-confirm",
    title: "Change time: confirm",
    description: "“Move to <the server's label>?” with Back and Move showing (the action last).",
  },
  {
    id: "booking-reschedule-taken",
    title: "Change time: taken",
    description: "That time was just taken: the nearest free times instead.",
  },
  {
    id: "booking-reschedule-taken-none",
    title: "Change time: taken, none near",
    description:
      "That time was just taken and no alternatives came back: “Pick another time” over the day's other times.",
  },
  {
    id: "booking-reschedule-stale",
    title: "Change time: changed meanwhile",
    description:
      "The showing changed since the sheet opened: the notice with Reload takes the confirm step's place, nothing retried.",
  },
  {
    id: "booking-reschedule-failed",
    title: "Change time: couldn't move",
    description:
      "Any other failure keeps the confirm step, with the notice under its buttons; Move showing is the retry.",
  },
  {
    id: "booking-reschedule-expired",
    title: "Change time: times out of date",
    description:
      "The offer had expired (inside the lead time, or left open too long): the day's times reloaded, with a sentence.",
  },
  {
    id: "booking-rescheduled",
    title: "Moved",
    description:
      "After Move showing: the toast with the new time; the sheet shows it, focus on the title.",
  },
  // ── Time off and extra hours on the page ──
  {
    id: "week-changes",
    title: "One button per day",
    description:
      "All agents: Tuesday has Priya Raman's time off (one button with their monogram), Wednesday two agents' changes (one button for both).",
  },
  {
    id: "week-changes-list",
    title: "A day's changes",
    description: "“2 changes” opens the list: whose, when and the note; each opens its sheet.",
  },
  {
    id: "week-agent-changes",
    title: "One agent: the day's button",
    description:
      "Priya Raman chosen: the header's button says what it is, and the hatched band in the grid shows when.",
  },
  {
    id: "week-holiday-extra",
    title: "Extra hours on a holiday",
    description:
      "Christmas Day is closed for everyone, and Maya Chen opens 12:00 – 3:00 PM (D3): the note and the button share the header, and only that time is open.",
  },
  {
    id: "week-headers-full",
    title: "The fullest header",
    description:
      "All agents on Christmas Day, with two agents' extra hours: the holiday's note and “2 changes”. Nothing is cut off, and quiet days have the same height.",
  },
  {
    id: "edit-hours-agents",
    title: "Edit hours: whose?",
    description: "Under All agents, Edit hours lists the agents first.",
  },
  {
    id: "agenda-changes",
    title: "Agenda: time off and extra hours",
    description:
      "Each change is a row of its own with its full line and its band's pattern, above the day's showings.",
  },
  {
    id: "agent-line-held",
    title: "Changed elsewhere: the hours line waits",
    description:
      "Someone else just opened Priya Raman's Tuesday at 7:00 AM and gave them Monday mornings. The grid's shading already shows it; their hours line and the grid's first hour wait for your next click, so nothing on the page jumps.",
  },
  // ── The hours editor ──
  {
    id: "hours",
    title: "Hours: from the demo",
    description:
      "Priya Raman's week from Sunday, with the lunch breaks; the notice says saving makes your own copy.",
  },
  {
    id: "hours-closed-day",
    title: "Hours: a day switched off",
    description: "Tuesday switched off: Closed, its times kept for when it's switched back on.",
  },
  {
    id: "hours-four-ranges",
    title: "Hours: four time ranges",
    description: "The most a day can hold: Add a time range says so and does nothing.",
  },
  {
    id: "hours-time",
    title: "Hours: choosing a time",
    description: "Typing “2” leaves 2:00 to 2:45 PM, then AM; the first match is highlighted.",
  },
  {
    id: "hours-off-step",
    title: "Hours: a stored time between the steps",
    description:
      "Saturday was stored as 10:10 AM – 2:05 PM. Both are choices of their own, nothing counts as changed, and a save keeps them.",
  },
  {
    id: "hours-copy",
    title: "Hours: copy to other days",
    description: "Tuesday's times to Wednesday and Thursday, then Copy.",
  },
  {
    id: "hours-invalid",
    title: "Hours: things to fix",
    description:
      "After Save: an error summary that links to each time, and the messages in people's words.",
  },
  {
    id: "hours-unsaved",
    title: "Hours: unsaved changes",
    description: "Every way out asks first; Keep editing has the focus.",
  },
  {
    id: "hours-changed",
    title: "Hours: changed elsewhere",
    description:
      "The hours really are different from the ones this form opened with: the message line says so, with Reload. The form stays as it was.",
  },
  {
    id: "hours-failed",
    title: "Hours: not saved",
    description: "A failed save, in the line kept for messages; nothing else moved.",
  },
  {
    id: "hours-failed-changed",
    title: "Hours: not saved, and changed elsewhere",
    description:
      "The save didn't go through, then someone else's did: one message says both, with Reload, in the line's own room.",
  },
  {
    id: "hours-saved",
    title: "Hours: saved as your copy",
    description:
      "The same sheet after Save as my copy: the notice, the chip and the button changed in place.",
  },
  // ── A new exception ──
  {
    id: "exception-new",
    title: "Add time off",
    description:
      "From Priya Raman's week: the agent is chosen already, and the dates start on the shown week's first day.",
  },
  {
    id: "exception-new-anyone",
    title: "Add time off: whose?",
    description:
      "Under All agents nobody is chosen: a time off on the wrong calendar costs bookings. This week, so the dates start today.",
  },
  {
    id: "exception-all-day",
    title: "Add time off: whole days",
    description: "All day, over three days: no times to choose.",
  },
  {
    id: "exception-extra",
    title: "Add extra hours",
    description: "Extra hours are always timed, and open the agent on a closed day or a holiday.",
  },
  {
    id: "exception-invalid",
    title: "Add time off: things to fix",
    description: "After Save: no agent, a day that has passed, and an end before the start.",
  },
  {
    id: "exception-warning",
    title: "Add time off: showings booked",
    description:
      "Maya Chen has two showings in it: the warning lists them as text at the form's end, and the line beside Save sums it up. Saving isn't blocked.",
  },
  {
    id: "exception-failed",
    title: "Add time off: not saved",
    description: "A failed save, in the line kept for messages.",
  },
  // ── A saved exception ──
  {
    id: "exception",
    title: "Time off",
    description:
      "Read only: whose, when and the note, with Delete. To change it, delete it and add a new one.",
  },
  {
    id: "exception-booked",
    title: "Time off over booked showings",
    description: "Once it's saved, the showings in it are links that open their sheets.",
  },
  {
    id: "exception-ended",
    title: "Time off that has ended",
    description: "It can't be deleted any more.",
  },
  {
    id: "exception-delete",
    title: "Time off: delete?",
    description: "The in-place confirm of hold-to-confirm: Keep has the focus.",
  },
  {
    id: "exception-deleted",
    title: "Time off deleted, with Undo",
    description: "The sheet closed, its button and band left, and Undo waits for 10 seconds.",
  },
  {
    id: "exception-delete-failed",
    title: "Time off: delete failed",
    description: "It's back on the calendar, with Retry in the toast.",
  },
  {
    id: "exception-gone",
    title: "Extra hours deleted elsewhere",
    description: "The open sheet says so in place of its details.",
  },
  {
    id: "exception-not-found",
    title: "Time off not found",
    description: "A link to something deleted, or to another week's.",
  },
] as const satisfies readonly GalleryState[];

export type CalendarId = IdOf<typeof CALENDAR>;
