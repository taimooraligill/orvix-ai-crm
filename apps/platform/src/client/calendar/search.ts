/**
 * `/app/calendar`'s search params (1.11a; ADR-0021 §22, ADR-0017 "Revision 1.11"), validated by
 * hand (no Zod). The route tree keeps this parser in the first load, so it stays tiny and imports
 * nothing:
 *
 * - `view`: `week` or `agenda` (absent: the week on fine pointers from 768 px, else the agenda);
 * - `week`: a `YYYY-MM-DD` date (the page normalizes it to its week's first day);
 * - `agent`: an agent's key (absent: all agents);
 * - one open sheet: `booking` (a UUID), or from 1.11b `hours` (an agent's key) or `exception` (`new`
 *   or a UUID). A link that names several opens the first.
 */
export interface CalendarSearch {
  view?: "week" | "agenda";
  week?: string;
  agent?: string;
  booking?: string;
  hours?: string;
  exception?: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const KEY = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function realDate(value: string): boolean {
  if (!DATE.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number) as [number, number, number];
  const check = new Date(Date.UTC(y, m - 1, d));
  return check.getUTCFullYear() === y && check.getUTCMonth() === m - 1 && check.getUTCDate() === d;
}

const key = (value: unknown): value is string =>
  typeof value === "string" && value.length <= 64 && KEY.test(value);
const uuid = (value: unknown): value is string => typeof value === "string" && UUID.test(value);

export function parseCalendarSearch(raw: Record<string, unknown>): CalendarSearch {
  const out: CalendarSearch = {};
  if (raw.view === "week" || raw.view === "agenda") out.view = raw.view;
  if (typeof raw.week === "string" && realDate(raw.week)) out.week = raw.week;
  if (key(raw.agent)) out.agent = raw.agent;
  if (uuid(raw.booking)) out.booking = raw.booking.toLowerCase();
  else if (key(raw.hours)) out.hours = raw.hours;
  else if (raw.exception === "new" || uuid(raw.exception)) {
    out.exception = raw.exception.toLowerCase();
  }
  return out;
}
