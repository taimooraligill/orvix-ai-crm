import { asciiDigits } from "@orvix-ai-crm/core";

/**
 * What the time picker's typing narrows to (1.11b, ADR-0021 B8; the USWDS time-picker pattern:
 * typing filters the options). An hour, then minutes, then AM or PM, however they're written:
 * "2", "2:30", "230p", "2.30 pm", "14", "1430". Pure, so node tests with fast-check cover it.
 */

export interface TimeOption {
  /** `HH:MM`, 24-hour. */
  value: string;
  /** As the locale writes it ("2:30 PM", "14:30"). */
  label: string;
}

/** Lower case, digits as 0–9, ":" between hours and minutes, no spaces, dots or bidi marks. */
function normalize(text: string): string {
  return asciiDigits(text.normalize("NFKC"))
    .toLowerCase()
    .replace(/[\s\u200e\u200f\u061c]+/gu, "")
    .replace(/(\d)[.,:h](?=\d|$)/gu, "$1:")
    .replace(/[.,]/gu, "");
}

/** The letters a label writes for its half of the day ("pm"), or "" on a 24-hour clock. */
const periodOf = (label: string): string => normalize(label).replace(/[\d:]+/gu, "");

interface Reading {
  hour: string;
  minute: string;
}

/** The ways to split typed digits into an hour and minutes, the likeliest first. */
function readings(digits: string): Reading[] {
  const split = (at: number): Reading => ({ hour: digits.slice(0, at), minute: digits.slice(at) });
  switch (digits.length) {
    case 0:
      return [{ hour: "", minute: "" }];
    case 1:
      return [split(1)];
    case 2:
      return [split(2), split(1)];
    case 3:
      return [split(1), split(2)];
    default:
      return [split(2)];
  }
}

function matches(option: TimeOption, { hour, minute }: Reading, letters: string): boolean {
  const period = periodOf(option.label);
  if (!period.startsWith(letters)) return false;
  if (!option.value.slice(3).startsWith(minute)) return false;
  if (hour === "") return true;
  const typed = Number(hour);
  const h24 = Number(option.value.slice(0, 2));
  // On a 12-hour clock "2" is 2 AM or 2 PM; "14", "02" and "00" are 24-hour hours.
  const twelve = period !== "" && typed >= 1 && typed <= 12 && (letters !== "" || hour[0] !== "0");
  return twelve ? (h24 % 12 || 12) === typed : h24 === typed;
}

/**
 * The options a typed query leaves, in their own order. Digits without a colon take the first
 * reading that matches anything ("123" on its way to "1230"); an empty query keeps them all.
 */
export function matchTimes(options: readonly TimeOption[], query: string): TimeOption[] {
  const text = normalize(query);
  if (text === "") return [...options];
  const parts = /^(\d*)(?::(\d*))?(\p{L}*)$/u.exec(text);
  if (parts === null) return [];
  const [, digits = "", minutes, letters = ""] = parts;
  const tries = minutes === undefined ? readings(digits) : [{ hour: digits, minute: minutes }];
  for (const reading of tries) {
    const found = options.filter((option) => matches(option, reading, letters));
    if (found.length > 0) return found;
  }
  return [];
}
