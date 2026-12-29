/** @orvix-ai-crm/core: Pure domain logic (no IO): slots, date resolver, slot tokens, lead scoring. */
export const PACKAGE_NAME = "@orvix-ai-crm/core";

export * from "./color/index";
export { asciiDigits } from "./digits";
export { percentileDisc } from "./stats";
export {
  addDays,
  dayBoundsMs,
  dayLengthMinutes,
  formatTimeRangeLabel,
  localDateOf,
  localTimeOf,
  minutesBetween,
  minutesOfDay,
  timeOfMinutes,
  type WallTime,
  WEEKDAY_KEYS,
  type WeekdayKey,
  wallMinutesOf,
  wallTimeOf,
  weekdayOf,
  weekStartOf,
  zonedTimeToEpochMs,
  zoneOffsetMs,
} from "./time";
export { sha1, utf8Bytes, uuidV5 } from "./uuid";
