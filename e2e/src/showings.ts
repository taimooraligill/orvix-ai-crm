import type { BrowserContext, Page } from "@playwright/test";

/**
 * What a person can read of every showing in the week view, judged by what's left after everything
 * that clips it (1.11c, ADR-0021 C1–C6): a line cut by more than 1 px, a letter or a picture sliced, a
 * time or a client that isn't there, a bare number, or two showings over each other.
 */

// ── Showings planted into the calendar's own answer: cases the demo's rules can't book ──

interface Planted {
  readonly agent: 0 | 1 | 2;
  readonly date: string;
  readonly time: string;
  readonly minutes: number;
  readonly name: string;
}
const at = (date: string, time: string, minutes: number, names: readonly string[]): Planted[] =>
  names.map((name, agent) => ({ agent: agent as 0 | 1 | 2, date, time, minutes, name }));
const [MONDAY, THURSDAY, SATURDAY] = ["2026-12-14", "2026-12-17", "2026-12-19"] as const;
/** The Sunday of the week they're planted in. */
export const WEEK = "2026-12-13";
const LAST: Planted = { agent: 2, date: MONDAY, time: "10:45", minutes: 20, name: "Ben Okonkwo" };
export const PLANTED: readonly Planted[] = [
  ...at(MONDAY, "09:00", 30, ["Nadia Brooks", "Ruth Calloway"]),
  ...at(MONDAY, "10:30", 30, ["Nadia Brooks", "Ruth Calloway"]),
  LAST,
  ...at(MONDAY, "12:00", 20, ["Nadia Brooks", "Ruth Calloway", "Ben Okonkwo"]),
  ...at(MONDAY, "14:00", 20, ["Nadia Brooks", "Ruth Calloway"]),
  // Back to back, and three at once twice: no free time to grow into.
  ...["09:00", "09:20", "09:40"].map((time, i) => ({
    ...LAST,
    date: THURSDAY,
    time,
    name: ["Nadia Brooks", "James Whitfield", "Ruth Calloway"][i] as string,
  })),
  ...at(SATURDAY, "10:00", 20, ["Nadia Brooks", "Ruth Calloway", "Ben Okonkwo"]),
  ...at(SATURDAY, "10:20", 20, ["Tom Whitfield", "Ada Park", "Lee Moss"]),
];

/** Adds them to every calendar answer of the pages in this context. */
export async function plant(context: BrowserContext): Promise<void> {
  await context.addInitScript((planted) => {
    interface Booking {
      id: string;
      status: string;
      start: string;
      end: string;
      service: { key: string };
      resource: { id: string };
      lead: { name: string };
    }
    interface Calendar {
      bookings: Booking[];
      resources: { id: string; key: string; name: string }[];
    }
    const send = window.fetch;
    const inOffice = (date: string, time: string) => {
      const guess = Date.parse(`${date}T${time}:00Z`);
      const shown = new Date(guess).toLocaleString("sv-SE", { timeZone: "America/New_York" });
      return guess + (guess - Date.parse(`${shown.replace(" ", "T")}Z`));
    };
    window.fetch = async (input, init) => {
      const response = await send(input, init);
      const url = new URL(input instanceof Request ? input.url : String(input), location.href);
      if (url.pathname !== "/api/calendar" || !response.ok) return response;
      const data = (await response.clone().json()) as Calendar;
      const model = data.bookings.find((one) => one.status === "confirmed");
      if (!model) return response;
      const [from, to] = [url.searchParams.get("from"), url.searchParams.get("to")];
      for (const [i, one] of planted.entries()) {
        if ((from && one.date < from) || (to && one.date > to)) continue;
        const agent = data.resources[one.agent];
        if (!agent) continue;
        const start = inOffice(one.date, one.time);
        const virtual = one.minutes === 20;
        const twin = data.bookings.find((b) => b.service.key.includes("virtual") === virtual);
        data.bookings.push({
          ...structuredClone(model),
          id: `00000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`,
          start: new Date(start).toISOString(),
          end: new Date(start + one.minutes * 60_000).toISOString(),
          service: (twin ?? model).service,
          resource: {
            ...model.resource,
            id: agent.id,
            key: agent.key,
            name: agent.name,
          } as Booking["resource"],
          lead: { ...model.lead, name: one.name },
        });
      }
      return Response.json(data, { status: response.status });
    };
  }, PLANTED);
}

// ── What's seen ──

interface Words {
  /** Everything it says, and what can be read of it. */
  readonly all: string;
  readonly seen: string;
  readonly dots: boolean;
  /** The widest slice cut off a letter, in px. */
  readonly sliced: number;
  readonly lines: readonly { text: string; shown: number; full: number }[];
}
interface Shape {
  readonly w: number;
  readonly h: number;
  readonly of: number;
}
export interface Seen {
  readonly day: string;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  /** One showing, or the button that stands for several. */
  readonly one: { time: Words; client: Words; property: Words | null; face: Shape | null } | null;
  readonly more: {
    label: Words;
    short: Words | null;
    chevron: Shape | null;
    names: Words | null;
  } | null;
}

export async function showingsSeen(page: Page): Promise<Seen[]> {
  return page.evaluate(() => {
    const round = (n: number) => Math.round(n * 10) / 10;
    /** What's left of an element's surroundings after everything above it that hides its overflow. */
    const clipOf = (el: Element) => {
      const clip = { left: -1e9, right: 1e9, top: -1e9, bottom: 1e9 };
      for (let up: Element | null = el; up && up !== document.body; up = up.parentElement) {
        const style = getComputedStyle(up);
        if (style.overflowX === "visible" && style.overflowY === "visible") continue;
        const box = up.getBoundingClientRect();
        clip.left = Math.max(clip.left, box.left + Number.parseFloat(style.borderLeftWidth));
        clip.right = Math.min(clip.right, box.right - Number.parseFloat(style.borderRightWidth));
        clip.top = Math.max(clip.top, box.top + Number.parseFloat(style.borderTopWidth));
        clip.bottom = Math.min(
          clip.bottom,
          box.bottom - Number.parseFloat(style.borderBottomWidth),
        );
      }
      return clip;
    };
    const canvas = document.createElement("canvas").getContext("2d") as CanvasRenderingContext2D;
    /** The letters that can be read, line by line, and how much of each line shows. */
    const wordsOf = (el: Element, skip = ".sr-only") => {
      const style = getComputedStyle(el);
      const clip = clipOf(el);
      const box = el.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(el);
      const dots =
        style.textOverflow === "ellipsis" && range.getBoundingClientRect().width > box.width + 0.6;
      canvas.font = style.font;
      const mark = dots ? canvas.measureText("…").width : 0;
      const ltr = style.direction === "ltr";
      const right = Math.min(clip.right, dots && ltr ? box.right - mark : 1e9);
      const left = Math.max(clip.left, dots && !ltr ? box.left + mark : -1e9);
      let all = "";
      let sliced = 0;
      const lines = new Map<
        number,
        { text: string; full: number; shown: number; ended: boolean }
      >();
      const nodes = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let node = nodes.nextNode(); node; node = nodes.nextNode()) {
        const hidden = node.parentElement?.closest(skip);
        if (hidden && !hidden.contains(el)) continue;
        const text = node.textContent ?? "";
        for (let i = 0; i < text.length; i++) {
          const letter = text[i] as string;
          all += letter;
          range.setStart(node, i);
          range.setEnd(node, i + 1);
          const r = range.getBoundingClientRect();
          if (r.width === 0) continue;
          const key = Math.round(r.top);
          const line = lines.get(key) ?? { text: "", full: 0, shown: 0, ended: false };
          lines.set(key, line);
          if (!letter.trim()) {
            if (line.text && !line.ended) line.text += letter;
            continue;
          }
          const high = Math.min(r.bottom, clip.bottom) - Math.max(r.top, clip.top);
          const wide = Math.min(r.right, right) - Math.max(r.left, left);
          if (high <= 0) continue;
          if (wide >= r.width - 1) {
            if (!line.ended) line.text += letter;
          } else {
            line.ended = true;
            if (wide > 1 && !dots) sliced = Math.max(sliced, r.width - wide);
            if (wide <= 0) continue;
          }
          line.full = Math.max(line.full, r.height);
          line.shown = Math.max(line.shown, high);
        }
      }
      const shown = [...lines.values()].filter((line) => line.shown > 0.05);
      return {
        all: all.trim(),
        seen: shown
          .map((line) => line.text.trim())
          .join(" ")
          .trim(),
        dots,
        sliced: round(sliced),
        lines: shown.map((line) => ({
          text: line.text.trim(),
          shown: round(line.shown),
          full: round(line.full),
        })),
      };
    };
    const shapeOf = (el: Element | null | undefined) => {
      if (!el?.parentElement) return null;
      const r = el.getBoundingClientRect();
      const clip = clipOf(el.parentElement);
      const side = (from: number, to: number) => round(Math.max(0, to - from));
      return {
        w: side(Math.max(r.left, clip.left), Math.min(r.right, clip.right)),
        h: side(Math.max(r.top, clip.top), Math.min(r.bottom, clip.bottom)),
        of: round(r.width),
      };
    };
    const week = document.querySelector('[data-slot="calendar-week"]');
    const buttons = week?.querySelectorAll<HTMLElement>(
      `li [data-open-booking], li [data-more], li [aria-haspopup='dialog'][aria-label*=' from ']`,
    );
    return [...(buttons ?? [])].map((button) => {
      const r = button.getBoundingClientRect();
      const day = button.closest<HTMLElement>("[data-day]")?.dataset.day ?? "";
      const place = { day, x: round(r.x), y: round(r.y), w: round(r.width), h: round(r.height) };
      if (!button.hasAttribute("data-open-booking")) {
        const names = button.querySelector("[data-clients]");
        const short = button.querySelector(".cal-count-short");
        const more = {
          label: wordsOf(button.querySelector(".cal-count bdi") ?? button),
          short: short ? wordsOf(short, ".none") : null,
          chevron: shapeOf(short?.querySelector("svg")),
          names: names && !names.closest(".sr-only") ? wordsOf(names) : null,
        };
        return { ...place, one: null, more };
      }
      const [time, client] = [
        button.querySelector(".tabular-nums"),
        button.querySelector("[data-client]"),
      ];
      if (!time || !client) throw new Error(`A showing on ${day} has no time or no client.`);
      const property = button.querySelector("[data-property]");
      const one = {
        time: wordsOf(time),
        client: wordsOf(client),
        property: property ? wordsOf(property) : null,
        face: shapeOf(button.querySelector('[data-slot="avatar"]')),
      };
      return { ...place, one, more: null };
    });
  });
}

/** Two lines of text need this much of a block: 16 + 15 px and its borders. */
const TWO_LINES = 34;
const visible = (shape: Shape | null) => shape !== null && shape.w > 1 && shape.h > 1;
const letters = (text: string) => text.replace(/[\s,]/g, "").length;

export function showingProblems(seen: readonly Seen[]): string[] {
  const bad: string[] = [];
  if (seen.length === 0) bad.push("no showing to judge");
  for (const s of seen) {
    const who = s.more ? `“${s.more.label.all}”` : (s.one?.client.all ?? "");
    const where = `${s.day.slice(5)} ${who} (${s.w.toFixed(0)}×${s.h.toFixed(0)})`;
    const two = s.h >= TWO_LINES;
    const read = (what: string, words: Words | null) => {
      if (!words) return;
      for (const line of words.lines) {
        if (line.full - line.shown > 1) {
          bad.push(`${where}: “${line.text}” shows ${line.shown} of its ${line.full} px`);
        }
      }
      if (words.sliced > 1)
        bad.push(`${where}: a letter of the ${what} is cut by ${words.sliced} px`);
      if (words.lines.length > 1)
        bad.push(`${where}: the ${what} is on ${words.lines.length} lines`);
    };
    const whole = (what: string, shape: Shape | null) => {
      if (shape && visible(shape) && (shape.of - shape.w > 1 || shape.of - shape.h > 1)) {
        bad.push(`${where}: the ${what} shows ${shape.w}×${shape.h} of ${shape.of} px`);
      }
    };
    const named = (what: string, words: Words | null) => {
      if (!words || letters(words.seen) < Math.min(3, letters(words.all))) {
        bad.push(`${where}: the ${what} reads “${words?.seen ?? ""}”`);
      }
    };
    if (s.more) {
      const { label, short, chevron, names } = s.more;
      read("count", label);
      read("short count", short);
      read("names", names);
      whole("chevron", chevron);
      const inWords = label.seen === label.all;
      const inShort = short?.seen === label.all.split(" ")[0] && visible(chevron);
      if (inWords === inShort) {
        bad.push(`${where}: its count reads “${label.seen}” and “${short?.seen ?? ""}”`);
      }
      if (two) named("names", names);
      else if (names) bad.push(`${where}: names on a button with one line`);
    } else if (s.one) {
      const { time, client, property, face } = s.one;
      read("time", time);
      read("client", client);
      read("property", property);
      whole("initials", face);
      const allowed = [time.all, time.all.replace(/\s?[AP]M$/, ""), ...(two ? [] : [""])];
      if (!allowed.includes(time.seen)) {
        bad.push(`${where}: the time reads “${time.seen}” of “${time.all}”`);
      }
      named("client", client);
    }
  }
  // One width, one answer: AM/PM and the initials on every showing that wide, or on none.
  const alike = (what: string, answer: (one: NonNullable<Seen["one"]>) => boolean | null) => {
    const byWidth = new Map<number, Set<boolean>>();
    for (const { one, w, h } of seen) {
      const says = one && h >= TWO_LINES ? answer(one) : null;
      if (says === null) continue;
      const width = Math.round(w);
      byWidth.set(width, (byWidth.get(width) ?? new Set()).add(says));
    }
    for (const [width, says] of byWidth) {
      if (says.size > 1) bad.push(`showings ${width} px wide: ${what} on some, not on others`);
    }
  };
  const PERIOD = /[AP]M$/;
  alike("AM/PM", ({ time }) => (PERIOD.test(time.all) ? PERIOD.test(time.seen) : null));
  alike("the initials", ({ face }) => (face ? visible(face) : null));
  for (const [i, a] of seen.entries()) {
    for (const b of seen.slice(i + 1)) {
      const wide = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
      const high = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
      if (a.day === b.day && wide > 0.5 && high > 0.5) {
        bad.push(`${a.day.slice(5)}: two showings lie over each other at ${Math.round(a.y)} px`);
      }
    }
  }
  return bad;
}
