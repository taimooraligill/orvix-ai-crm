import "../styles/fonts.css";
import type { CSSProperties, ReactNode } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { cleanup, html, installThemes, nextFrame, render, resetPage, style } from "../test/harness";

/**
 * A showing's lines in the week view (1.11c, ADR-0021 C1 to C6): what a lane can't hold is left out
 * whole, never cut. The markup is the week view's (`calendar/week-view.tsx`); the rules are
 * `.cal-line` and its parts in `components.css`. Every width from the narrowest lane's (36 px of
 * room) up, one px at a time: each part is all there or not there at all, in one order.
 *
 * Measured in the app's own font. A system font has other widths on every machine: with DejaVu Sans,
 * which GitHub's image falls back to, "10:30" is 38 px wide and can't fit the narrowest lane.
 */

const ROOMS = Array.from({ length: 135 }, (_, i) => 36 + i);
const TWO = { height: 36 };
const ONE = { height: 24 };

/**
 * A block in a lane with this much room for text: the lane less its gap, borders and padding. While a
 * side panel moves, the block is `wider` than the settled width its text is laid out at.
 */
function Block({ room, lanes = 1, wider = 0, height, children }: BlockProps) {
  return (
    <div style={{ "--cal-w": `${(room + 12) * lanes}px` } as CSSProperties}>
      <div
        className="cal-block"
        data-room={room}
        style={
          {
            "--cal-lanes": lanes,
            boxSizing: "border-box",
            width: room + 8 + wider,
            height,
            padding: "0 3px",
            border: "1px solid",
            overflow: "hidden",
            display: "flex",
            flexDirection: "column",
            alignItems: "flex-start",
            justifyContent: "center",
            fontSize: 12,
            lineHeight: 1.35,
          } as CSSProperties
        }
      >
        {children}
      </div>
    </div>
  );
}
interface BlockProps {
  room: number;
  lanes?: number;
  wider?: number;
  height: number;
  children: ReactNode;
}

function Time({ clock, period, before }: { clock: string; period?: string; before?: boolean }) {
  const other = period === "AM" ? "PM" : period === "PM" ? "AM" : period;
  const half = (
    <span className="cal-period" data-other={other}>
      <span data-part="period">{period}</span>
    </span>
  );
  return (
    <span
      className="cal-time font-[600] tabular-nums"
      data-short={/^\d\D/.test(clock) ? "" : undefined}
      data-period-first={before ? "" : undefined}
    >
      <bdi>
        {period && before ? <>{half} </> : null}
        <span className="whitespace-nowrap" data-part="time">
          {clock}
        </span>
        {period && !before ? <> {half}</> : null}
      </bdi>
    </span>
  );
}
const Client = ({ name = "Nadia Brooks" }: { name?: string }) => (
  <span data-part="client" className="cal-name truncate">
    {name}
  </span>
);
const square = (size: number) => ({ display: "block", width: size, height: size });
const Initials = () => <span data-part="initials" className="cal-tail" style={square(16)} />;
const Icon = () => (
  <span data-part="icon" className="cal-tail" style={{ ...square(12), alignSelf: "center" }} />
);

/** Two lines: the time and the initials, then the client and the video icon. */
const Two = ({ clock = "10:30", period = "AM", before = false, agent = true }) => (
  <>
    <span className="cal-line">
      <Time clock={clock} period={period} before={before} />
      {agent ? <Initials /> : null}
    </span>
    <span className="cal-line">
      <Client />
      <Icon />
    </span>
  </>
);
/** One line, for a showing with no room to grow. */
const One = ({ clock = "10:30", agent = true }) => (
  <span className="cal-line cal-line-only">
    <Time clock={clock} period="AM" />
    <span className="cal-who">
      <Client />
      {agent ? <Initials /> : null}
    </span>
  </span>
);
/** "3 showings", or "3" and its chevron. */
const Count = ({ word = "3 showings" }) => (
  <span className="cal-line cal-count font-[600]">
    <span className="cal-count-full">
      <bdi data-part="word">{word}</bdi>
      <span className="cal-count-short" data-part="number">
        3<span style={square(12)} />
      </span>
    </span>
  </span>
);

/**
 * What's left of a part after everything around it that clips: `[shown, of]` in px, each way. A
 * picture counts by its box. Text counts by its letters, 10 px of a 12 px font: its box depends on
 * the font, and where the app's font has no letters ("오전") a system font's can be taller than the line.
 */
function left(part: HTMLElement) {
  const range = document.createRange();
  range.selectNodeContents(part);
  const text = Boolean(part.textContent);
  const own = text ? range.getBoundingClientRect() : part.getBoundingClientRect();
  const half = text ? 5 : own.height / 2;
  const middle = own.top + own.height / 2;
  let [x0, x1, y0, y1] = [own.left, own.right, middle - half, middle + half];
  for (let up = part as HTMLElement | null; up && !up.hasAttribute("data-testroot"); ) {
    if (getComputedStyle(up).overflowY !== "visible") {
      const b = up.getBoundingClientRect();
      [x0, x1] = [Math.max(x0, b.left), Math.min(x1, b.right)];
      [y0, y1] = [Math.max(y0, b.top), Math.min(y1, b.bottom)];
    }
    up = up.parentElement;
  }
  return { w: [Math.max(0, x1 - x0), own.width], h: [Math.max(0, y1 - y0), 2 * half] } as const;
}

/** The parts a block shows, in reading order; one that's only partly there throws. */
function shows(block: Element): string {
  const seen: string[] = [];
  for (const part of block.querySelectorAll<HTMLElement>("[data-part]")) {
    const name = part.dataset.part as string;
    const { w, h } = left(part);
    if (w[0] < 0.6 || h[0] < 0.6) continue;
    const cut = Math.max(h[1] - h[0], name === "client" ? 0 : w[1] - w[0]);
    if (cut > 1) {
      const room = block.getAttribute("data-room");
      throw new Error(`${name} is cut by ${cut.toFixed(1)} px in ${room} px of room`);
    }
    seen.push(name);
  }
  return seen.join(" ");
}

/** What each width shows, from the narrowest. */
async function sweep(content: ReactNode, height: number, lanes = 1): Promise<string[]> {
  return [...(await blocks(content, height, { lanes }))].map(shows);
}
async function blocks(
  content: ReactNode,
  height: number,
  o: { lanes?: number; wider?: number },
  rooms: readonly number[] = ROOMS,
) {
  const root = await render(
    rooms.map((room) => (
      <Block key={room} room={room} height={height} {...o}>
        {content}
      </Block>
    )),
  );
  await document.fonts.ready;
  await nextFrame();
  return root.querySelectorAll("[data-room]");
}
/** The answers in turn, each once: a part that came, left and came again would show twice. */
const steps = (all: string[]) => all.filter((s, i) => s !== all[i - 1]);

/** The app's own font: fails if the page doesn't ask for it first, or its file won't load. */
beforeAll(async () => {
  const font = '"Inter Variable"';
  expect(style(document.body).fontFamily.split(",")[0]).toBe(font);
  const faces = await document.fonts.load(`12px ${font}`);
  expect(faces.map((face) => face.status)).toEqual(["loaded"]);
});
beforeEach(() => {
  installThemes();
  resetPage();
});
afterEach(() => {
  html.style.removeProperty("text-rendering");
  html.style.removeProperty("font-size");
  return cleanup();
});

// Hundreds of blocks a test: on a busy machine the slowest took 9 of the usual 15 s.
describe("a showing's lines (1.11c, ADR-0021)", { timeout: 30_000 }, () => {
  it("two lines: AM/PM gives way first, then the icon, then the initials; time and client stay", async () => {
    const all = await sweep(<Two />, TWO.height);
    expect(steps(all)).toEqual([
      "time client",
      "time initials client",
      "time initials client icon",
      "time period initials client icon",
    ]);
    // One agent chosen: no initials, so AM/PM has their room.
    const alone = steps(await sweep(<Two agent={false} />, TWO.height));
    expect(alone).toEqual(["time client", "time period client", "time period client icon"]);
  });

  it("answers the same for every time of day, in lanes and mirrored", async () => {
    const all = await sweep(<Two />, TWO.height);
    // A one-digit hour is narrower and "PM" is narrower than "AM": neither may keep more.
    for (const [clock, period] of [
      ["1:00", "PM"],
      ["9:05", "AM"],
      ["12:45", "PM"],
    ] as const) {
      expect(await sweep(<Two clock={clock} period={period} />, TWO.height)).toEqual(all);
    }
    expect(await sweep(<Two />, TWO.height, 3)).toEqual(all);
    html.dir = "rtl";
    expect(await sweep(<Two />, TWO.height)).toEqual(all);
  });

  it("answers the same for a one-digit hour at true letter widths, 0.1 px at a time", async () => {
    // Browsers that don't round letters to whole pixels (macOS, phones, high-density screens) differ
    // by 0.14 px between the font's plain zero and the even-width digits (1.14a).
    html.style.setProperty("text-rendering", "geometricPrecision");
    const at = async (content: ReactNode, height: number, rooms: readonly number[]) =>
      [...(await blocks(content, height, {}, rooms))].map(shows);
    /** Every 0.1 px around the widths where a two-digit hour's answer changes: found 5 px, then 1 px at a time. */
    const changes = async (content: ReactNode, height: number) => {
      let rooms: number[] = [];
      let found = [ROOMS.filter((_, i) => i % 5 === 0 || i === ROOMS.length - 1)];
      for (const step of [1, 0.1]) {
        // Two changes side by side share a width.
        rooms = [...new Set(found.flat())];
        const all = await at(content, height, rooms);
        found = rooms.flatMap((room, i) => {
          const from = rooms[i - 1];
          if (from === undefined || all[i] === all[i - 1]) return [];
          const [start, end] = step === 1 ? [from, room] : [room - 1.2, room + 0.2];
          return [
            Array.from(
              { length: Math.round((end - start) / step) + 1 },
              (_, n) => start + n * step,
            ),
          ];
        });
      }
      return found;
    };
    for (const [content, height, shorts] of [
      [
        <Two key="2" agent={false} />,
        TWO.height,
        [<Two key="1" agent={false} clock="1:00" />, <Two key="9" agent={false} clock="9:05" />],
      ],
      [
        <Two key="2" agent={false} period="오전" before />,
        TWO.height,
        [<Two key="1" agent={false} clock="1:00" period="오전" before />],
      ],
      [<One key="2" />, ONE.height, [<One key="1" clock="1:00" />]],
    ] as const) {
      const rooms = await changes(content, height);
      expect(rooms.map((around) => around.length)).toEqual([15, 15]);
      const all = await at(content, height, rooms.flat());
      for (const short of shorts) expect(await at(short, height, rooms.flat())).toEqual(all);
    }
  });

  it("the lines grow with larger text and never shrink below today's (1.14a)", async () => {
    for (const [root, line, second] of [
      ["15px", 16, 15],
      ["16px", 16, 15],
      ["17px", 17, 15.9375],
      ["20px", 20, 18.75],
    ] as const) {
      html.style.fontSize = root;
      const [block] = await blocks(<Two />, 60, {}, [150]);
      const lines = [...(block as Element).querySelectorAll(".cal-line")];
      expect(lines.map((el) => el.getBoundingClientRect().height)).toEqual([line, second]);
      expect((block as Element).querySelector(".cal-time")?.getBoundingClientRect().height).toBe(
        line,
      );
    }
  });

  it("keeps the clock where AM/PM comes first", async () => {
    const all = steps(await sweep(<Two period="오전" before />, TWO.height));
    expect(all[0]).toBe("time client");
    expect(all.at(-1)).toBe("period time initials client icon");
    // The clock and the client are there at every width.
    for (const s of all) expect(s).toMatch(/time.*client/);
  });

  it("one line: the time gives way first, then the initials; the client stays", async () => {
    const all = await sweep(<One />, ONE.height);
    expect(steps(all)).toEqual(["client", "client initials", "time client initials"]);
    expect(await sweep(<One clock="1:00" />, ONE.height)).toEqual(all);
    expect(steps(await sweep(<One agent={false} />, ONE.height))).toEqual([
      "client",
      "time client",
    ]);
  });

  it("while a side panel moves, a block shows what its settled width shows, each name as wide", async () => {
    const some = ROOMS.filter((room) => room % 5 === 1);
    const names = (all: NodeListOf<Element>) =>
      [...all].map((b) => {
        const name = b.querySelector('[data-part="client"]');
        return name ? Math.round(name.getBoundingClientRect().width * 2) / 2 : null;
      });
    for (const [content, height] of [
      [<Two key="two" />, TWO.height],
      [<Two key="alone" agent={false} />, TWO.height],
      [<One key="one" />, ONE.height],
      [<One key="one-alone" agent={false} />, ONE.height],
      [<Count key="count" />, TWO.height],
    ] as const) {
      const settled = await blocks(content, height, {}, some);
      const [shown, wide] = [[...settled].map(shows), names(settled)];
      for (const wider of [12, 60]) {
        const moving = await blocks(content, height, { wider }, some);
        expect([...moving].map(shows)).toEqual(shown);
        expect(names(moving)).toEqual(wide);
      }
    }
  });

  it("the button for several: the word, or the number and its chevron, never both or neither", async () => {
    expect(steps(await sweep(<Count />, TWO.height))).toEqual(["number", "word"]);
    expect(steps(await sweep(<Count />, ONE.height))).toEqual(["number", "word"]);
    // A long word (another vertical's or language's) is left out too.
    expect(steps(await sweep(<Count word="3 Besichtigungstermine" />, TWO.height))[0]).toBe(
      "number",
    );
    html.dir = "rtl";
    expect(steps(await sweep(<Count />, TWO.height))).toEqual(["number", "word"]);
  });
});
