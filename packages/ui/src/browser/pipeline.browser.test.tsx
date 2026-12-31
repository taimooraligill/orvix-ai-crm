import type { Citation } from "@orvix-ai-crm/contracts";
import { contrastRatio } from "@orvix-ai-crm/core";
import { StrictMode, useState } from "react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { cdp, page, userEvent } from "vitest/browser";
import { TranscriptLog } from "../chat/transcript";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../components/table";
import { glowViolations } from "../lib/glow";
import { Board, type BoardText } from "../pipeline/board";
import { BoardCard } from "../pipeline/card";
import { MoveMenu } from "../pipeline/move-menu";
import {
  cleanup,
  emulate,
  emulateTouch,
  hexOf,
  hitsCircle,
  html,
  installThemes,
  loadAppFont,
  nextFrame,
  PRESET_KEYS,
  render,
  resetPage,
  seriousAxe,
  style,
  token,
  until,
} from "../test/harness";

/**
 * The pipeline primitives (1.9a; ADR-0019 U1, D3, D5; design-system §11 "Pipeline"), in real
 * Chromium: a real mouse drag and a touch long-press move a card once; Esc cancels; a click opens;
 * the Move menu moves by keyboard; the scroll cue fades only the hiding side and mirrors in RTL;
 * rings, targets, axe and no glow; the phone tabs and their swipe; the table's sort headers; the
 * read-only transcript. 1.9b: a card changed elsewhere glides from its old place (or rises in) with
 * a fading tint, and holds a static tint under reduced motion.
 */

const STAGES = [
  { id: "new", label: "New inquiry" },
  { id: "qualified", label: "Qualified" },
  { id: "booked", label: "Showing booked" },
  { id: "won", label: "Deal agreed" },
  { id: "lost", label: "Closed lost" },
];
const ITEMS = [
  { id: "a1", name: "Nadia Brooks", at: "new" },
  { id: "a2", name: "Owen Park", at: "new" },
  { id: "b1", name: "Lena Ortiz", at: "qualified" },
  { id: "c1", name: "Marcus Hale", at: "booked" },
  { id: "d1", name: "Priya Shah", at: "won" },
];
const TEXT: BoardText = {
  dropHint: (column) => `Move to ${column}`,
  pickedUp: (item, column) => `Picked up ${item} in ${column}.`,
  over: (item, column) => `${item} is over ${column}.`,
  cancelled: (item, column) => `${item} stays in ${column}.`,
};
const log = { moves: [] as [string, string][], opens: [] as string[] };

type Item = { id: string; name: string; at: string };
/** Changes made "elsewhere" (1.9b): a remote move or arrival, and the host's live set. */
const remote = {
  change: (_: {
    live: string[];
    move?: [string, string];
    add?: Item;
    highlighted?: string[];
    animate?: boolean;
  }): void => undefined,
};

function TestBoard({
  layout = "columns",
  staticDrag,
  width = 1100,
}: {
  layout?: "columns" | "tabs";
  staticDrag?: { itemId: string; overColumnId: string };
  width?: number;
}) {
  const [where, setWhere] = useState<Record<string, string>>(
    Object.fromEntries(ITEMS.map((i) => [i.id, i.at])),
  );
  const [added, setAdded] = useState<Item[]>([]);
  const [live, setLive] = useState<ReadonlySet<string>>(new Set());
  const [highlighted, setHighlighted] = useState<ReadonlySet<string>>(new Set());
  const [animate, setAnimate] = useState(false);
  remote.change = ({ live: ids, move: moved, add, highlighted: mine, animate: on }) => {
    setLive(new Set(ids));
    if (on !== undefined) setAnimate(on);
    if (mine) setHighlighted(new Set(mine));
    if (moved) setWhere((all) => ({ ...all, [moved[0]]: moved[1] }));
    if (add) {
      setAdded((all) => [add, ...all]);
      setWhere((all) => ({ ...all, [add.id]: add.at }));
    }
  };
  const move = (id: string, to: string) => {
    log.moves.push([id, to]);
    setWhere((all) => ({ ...all, [id]: to }));
  };
  const columns = STAGES.map((s) => {
    const items = [...added, ...ITEMS].filter((i) => where[i.id] === s.id);
    return {
      id: s.id,
      label: s.label,
      count: String(items.length),
      countLabel: `${items.length} clients`,
      items,
      empty: <p className="m-0 px-1 text-muted-foreground text-small">No clients here</p>,
    };
  });
  return (
    <div style={{ inlineSize: width }}>
      <Board
        label="Pipeline board"
        columns={columns}
        getId={(i) => i.id}
        getLabel={(i) => i.name}
        layout={layout}
        staticDrag={staticDrag}
        live={live}
        animateMoves={animate}
        highlighted={highlighted}
        text={TEXT}
        onMove={move}
        renderCard={(item) => (
          <BoardCard
            title={item.name}
            onOpen={() => log.opens.push(item.id)}
            action={
              <MoveMenu
                label={`Move ${item.name}, now in ${STAGES.find((s) => s.id === where[item.id])?.label}`}
                groupLabel="Move to"
                value={where[item.id] ?? "new"}
                options={STAGES.map((s) => ({ value: s.id, label: s.label }))}
                onMove={(to) => move(item.id, to)}
                triggerProps={{ "data-move-for": item.id }}
              />
            }
          >
            <p className="m-0 text-muted-foreground text-small">Buy a three-bedroom home.</p>
          </BoardCard>
        )}
      />
    </div>
  );
}

const q = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document) =>
  root.querySelector(sel) as T;
const center = (el: Element) => {
  const r = el.getBoundingClientRect();
  return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
};
const mouse = (type: "mousePressed" | "mouseMoved" | "mouseReleased", x: number, y: number) =>
  cdp().send("Input.dispatchMouseEvent", {
    type,
    x,
    y,
    button: "left",
    buttons: type === "mouseReleased" ? 0 : 1,
    clickCount: type === "mouseMoved" ? 0 : 1,
  });
const touch = (type: "touchStart" | "touchMove" | "touchEnd", x: number, y: number) =>
  cdp().send("Input.dispatchTouchEvent", {
    type,
    touchPoints: type === "touchEnd" ? [] : [{ x, y, id: 1 }],
  });
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** A finger swipe towards the start over the phone's stage panel: only a swipe lets the next one fade in. */
async function swipeToNext() {
  await emulateTouch(true);
  const p = center(q('[data-slot="board-panel"]'));
  await touch("touchStart", p.x + 100, p.y);
  for (let i = 1; i <= 6; i++) await touch("touchMove", p.x + 100 - i * 25, p.y + 2);
  await touch("touchEnd", p.x - 50, p.y + 2);
}

async function press(from: { x: number; y: number }) {
  await mouse("mousePressed", from.x, from.y);
}
async function glide(from: { x: number; y: number }, to: { x: number; y: number }, steps = 10) {
  for (let i = 1; i <= steps; i++) {
    await mouse(
      "mouseMoved",
      from.x + ((to.x - from.x) * i) / steps,
      from.y + ((to.y - from.y) * i) / steps,
    );
    await nextFrame();
  }
}
const cardOf = (id: string) => q(`[data-item="${id}"]`);
const columnOf = (id: string) => q(`[data-slot="board-column"][data-column="${id}"]`);

beforeAll(loadAppFont);
beforeAll(async () => {
  await page.viewport(1280, 900);
});
afterAll(async () => {
  await page.viewport(414, 896);
});
beforeEach(() => {
  installThemes();
  resetPage();
  log.moves = [];
  log.opens = [];
});
afterEach(cleanup);

describe("moving cards", () => {
  it("a real mouse drag lifts the card, marks the target in text, and moves it once", async () => {
    await render(
      <StrictMode>
        <TestBoard />
      </StrictMode>,
    );
    const from = center(q('[data-item="a1"] [data-slot="board-card-open"]'));
    const to = center(columnOf("qualified"));
    await press(from);
    await glide(from, to);
    expect(q('[data-slot="board-overlay"]')).not.toBeNull();
    expect(q('[data-slot="board-overlay"]').hasAttribute("inert")).toBe(true);
    expect(cardOf("a1").hasAttribute("data-dragging")).toBe(true);
    expect(columnOf("qualified").hasAttribute("data-over")).toBe(true);
    expect(q('[data-slot="board-drop-hint"]').textContent).toBe("Move to Qualified");
    await mouse("mouseReleased", to.x, to.y);
    await nextFrame();
    expect(log.moves).toEqual([["a1", "qualified"]]);
    expect(columnOf("qualified").contains(cardOf("a1"))).toBe(true);
    expect(cardOf("a1").hasAttribute("data-settle")).toBe(true);
    expect(log.opens).toEqual([]);
  });

  it("Esc cancels a drag: no move, the card stays", async () => {
    await render(<TestBoard />);
    const from = center(q('[data-item="a2"] [data-slot="board-card-open"]'));
    const to = center(columnOf("booked"));
    await press(from);
    await glide(from, to);
    await userEvent.keyboard("{Escape}");
    await mouse("mouseReleased", to.x, to.y);
    await nextFrame();
    expect(log.moves).toEqual([]);
    expect(columnOf("new").contains(cardOf("a2"))).toBe(true);
  });

  it("a click opens the card and never drags; dropping on its own column does nothing", async () => {
    await render(<TestBoard />);
    await userEvent.click(q('[data-item="b1"] [data-slot="board-card-open"]'));
    expect(log.opens).toEqual(["b1"]);
    const from = center(q('[data-item="b1"] [data-slot="board-card-open"]'));
    await press(from);
    await glide(from, { x: from.x, y: from.y + 40 });
    await mouse("mouseReleased", from.x, from.y + 40);
    await nextFrame();
    expect(log.moves).toEqual([]);
  });

  it("touch: a 250 ms press then a move drags; a quick swipe scrolls instead", async () => {
    await emulateTouch(true);
    await render(<TestBoard width={1100} />);
    let from = center(q('[data-item="a1"] [data-slot="board-card-open"]'));
    let to = center(columnOf("qualified"));
    await touch("touchStart", from.x, from.y);
    for (let i = 1; i <= 6; i++)
      await touch("touchMove", from.x + ((to.x - from.x) * i) / 6, from.y);
    await touch("touchEnd", to.x, from.y);
    await wait(60);
    expect(log.moves).toEqual([]);
    q('[data-slot="board-scroller"]').scrollLeft = 0;
    window.scrollTo(0, 0);
    await nextFrame();
    from = center(q('[data-item="a1"] [data-slot="board-card-open"]'));
    to = center(columnOf("qualified"));
    await touch("touchStart", from.x, from.y);
    await wait(320);
    for (let i = 1; i <= 10; i++) {
      await touch("touchMove", from.x + ((to.x - from.x) * i) / 10, from.y);
      await nextFrame();
    }
    await touch("touchEnd", to.x, from.y);
    await nextFrame();
    expect(log.moves).toEqual([["a1", "qualified"]]);
  });

  it("moves by keyboard through the Move menu: one call, the current stage checked", async () => {
    await render(<TestBoard />);
    const trigger = q('[data-move-for="c1"]');
    expect(trigger.getAttribute("aria-label")).toBe("Move Marcus Hale, now in Showing booked");
    expect(trigger.getAttribute("aria-haspopup")).toBe("menu");
    trigger.focus();
    await userEvent.keyboard("{Enter}");
    const menu = await until(() => q('[data-slot="menu-content"]'));
    const checked = menu.querySelector('[role="menuitemradio"][aria-checked="true"]');
    expect(checked?.textContent).toContain("Showing booked");
    await until(() => menu.contains(document.activeElement));
    // Typeahead to "Deal agreed", then Enter.
    await userEvent.keyboard("D");
    expect(document.activeElement?.textContent).toContain("Deal agreed");
    await userEvent.keyboard("{Enter}");
    await until(() => !q('[data-slot="menu-content"]'));
    expect(log.moves).toEqual([["c1", "won"]]);
    expect(columnOf("won").contains(cardOf("c1"))).toBe(true);
  });

  it("choosing the current stage closes the menu without a move", async () => {
    await render(<TestBoard />);
    await userEvent.click(q('[data-move-for="d1"]'));
    const menu = await until(() => q('[data-slot="menu-content"]'));
    const current = menu.querySelector(
      '[role="menuitemradio"][aria-checked="true"]',
    ) as HTMLElement;
    await userEvent.click(current);
    await until(() => !q('[data-slot="menu-content"]'));
    expect(log.moves).toEqual([]);
  });
});

describe("the scroll cue (1.6 gate)", () => {
  const scroller = () => q('[data-slot="board-scroller"]');
  const fade = () => ({
    start: scroller().hasAttribute("data-overflow-start"),
    end: scroller().hasAttribute("data-overflow-end"),
    mask: style(scroller()).maskImage,
  });

  it("fades only the side that hides columns, and nothing when every column fits", async () => {
    await render(<TestBoard width={900} />);
    await until(() => scroller().hasAttribute("data-overflow-end"));
    expect(fade().start).toBe(false);
    expect(fade().mask).toContain("linear-gradient(to right");
    scroller().scrollLeft = 200;
    await until(() => fade().start && fade().end);
    scroller().scrollLeft = scroller().scrollWidth;
    await until(() => fade().start && !fade().end);
    await cleanup();
    await render(<TestBoard width={1560} />);
    await nextFrame();
    expect(fade()).toEqual({ start: false, end: false, mask: "none" });
  });

  it("mirrors in right-to-left: the first column on the right, the fade on the left", async () => {
    await render(
      <div dir="rtl">
        <TestBoard width={900} />
      </div>,
    );
    expect(columnOf("new").getBoundingClientRect().left).toBeGreaterThan(
      columnOf("qualified").getBoundingClientRect().left,
    );
    await until(() => scroller().hasAttribute("data-overflow-end"));
    expect(fade().mask).toContain("linear-gradient(to left");
    scroller().scrollLeft = -scroller().scrollWidth;
    await until(() => fade().start && !fade().end);
  });

  it("keeps a focused card clear of the fade (scroll-padding)", async () => {
    await render(<TestBoard width={900} />);
    expect(style(scroller()).scrollPaddingInlineStart).toBe("48px");
    q<HTMLElement>('[data-item="d1"] [data-slot="board-card-open"]').focus();
    await nextFrame();
    const box = scroller().getBoundingClientRect();
    const card = cardOf("d1").getBoundingClientRect();
    expect(card.right).toBeLessThanOrEqual(box.right - 47);
  });
});

describe("accessibility and restraint", () => {
  for (const preset of PRESET_KEYS) {
    for (const mode of ["light", "dark"] as const) {
      it(`axe finds no serious issue on the board, mid-drag and with the menu open (${preset}, ${mode})`, async () => {
        resetPage(preset, mode);
        await render(<TestBoard staticDrag={{ itemId: "a2", overColumnId: "qualified" }} />);
        expect(await seriousAxe()).toEqual([]);
        await userEvent.click(q('[data-move-for="b1"]'));
        await until(() => q('[data-slot="menu-content"]'));
        expect(await seriousAxe()).toEqual([]);
      });
    }
  }

  for (const [preset, mode] of [
    ["lagoon", "light"],
    ["pine", "dark"],
  ] as const) {
    it(`rings every Tab stop at ≥ 3:1, the board's scroller through its wrapper (${preset}, ${mode})`, async () => {
      resetPage(preset, mode);
      const root = await render(<TestBoard width={900} />);
      const start = document.createElement("button");
      start.textContent = "start";
      root.prepend(start);
      start.focus();
      const canvas = token(root, "--canvas");
      const seen: string[] = [];
      for (let i = 0; i < 12; i++) {
        await userEvent.tab();
        const el = document.activeElement as HTMLElement | null;
        if (!el || !root.contains(el)) break;
        const ringed =
          el.getAttribute("data-slot") === "board-scroller"
            ? (el.closest('[data-slot="board"]') as HTMLElement)
            : el.getAttribute("data-slot") === "board-card-open"
              ? (el.closest('[data-slot="board-card"]') as HTMLElement)
              : el;
        await nextFrame();
        const s = style(ringed);
        const label = el.getAttribute("aria-label") ?? el.textContent?.trim() ?? el.tagName;
        seen.push(label);
        expect(s.outlineStyle, label).toBe("solid");
        expect(Number.parseFloat(s.outlineWidth), label).toBeGreaterThanOrEqual(2);
        expect(contrastRatio(hexOf(s.outlineColor), canvas), label).toBeGreaterThanOrEqual(3);
      }
      expect(seen[0]).toBe("Pipeline board");
      expect(seen.slice(1, 3)).toEqual(["Nadia Brooks", "Move Nadia Brooks, now in New inquiry"]);
    });
  }

  it("gives Move buttons a 24 px target, 44 px on touch", async () => {
    await render(<TestBoard />);
    expect(hitsCircle(q('[data-move-for="a1"]'), 24)).toBe(true);
    await cleanup();
    await emulateTouch(true);
    await render(<TestBoard />);
    expect(hitsCircle(q('[data-move-for="a1"]'), 44)).toBe(true);
  });

  it("announces pointer drags in the host's words and never glows", async () => {
    const root = await render(<TestBoard />);
    expect(root.querySelectorAll("[data-glow]").length).toBe(0);
    expect(glowViolations()).toEqual([]);
    const from = center(q('[data-item="a1"] [data-slot="board-card-open"]'));
    await press(from);
    await glide(from, center(columnOf("qualified")));
    const live = await until(() =>
      [...document.querySelectorAll('[aria-live="assertive"], [role="status"]')].find((n) =>
        n.textContent?.includes("Nadia Brooks"),
      ),
    );
    expect(live.textContent).toMatch(/Nadia Brooks/);
    await userEvent.keyboard("{Escape}");
    await mouse("mouseReleased", from.x, from.y);
    // dnd-kit's own draggable attributes stay off the card: its buttons are the focus targets.
    expect(cardOf("a1").getAttribute("role")).toBeNull();
    expect(cardOf("a1").hasAttribute("tabindex")).toBe(false);
  });

  it("under reduced motion the drop settles without animation", async () => {
    resetPage();
    document.documentElement.setAttribute("data-motion", "reduced");
    await render(<TestBoard />);
    const from = center(q('[data-item="a1"] [data-slot="board-card-open"]'));
    const to = center(columnOf("qualified"));
    await press(from);
    await glide(from, to);
    expect(style(q('[data-slot="board-overlay"]')).animationDuration).toBe("0.001s");
    await mouse("mouseReleased", to.x, to.y);
    await nextFrame();
    expect(style(q('[data-item="a1"] > *')).animationDuration).toBe("0.001s");
    expect(log.moves).toEqual([["a1", "qualified"]]);
  });
});

/**
 * A tinted card: the ring border, and `--soft` at full strength on the layer between the card's
 * surface and its content (so it reads in dark mode too, where `--soft` is translucent).
 */
function expectTint(card: HTMLElement) {
  expect(hexOf(style(card).borderColor)).toBe(token(card, "--ring"));
  const layer = getComputedStyle(card, "::before");
  expect(layer.opacity).toBe("1");
  expect(layer.zIndex).toBe("-1");
  expect(style(card).isolation).toBe("isolate");
  const soft = token(card, "--soft");
  expect(hexOf(layer.backgroundColor)).toBe(soft.startsWith("#") ? soft.slice(0, 7) : hexOf(soft));
}

describe("live changes (1.9b)", () => {
  const liveAnimation = (id: string) =>
    cardOf(id)
      .getAnimations()
      .find((a) => a.id === "board-live");
  const firstFrame = (animation: Animation | undefined): ComputedKeyframe =>
    (animation?.effect as KeyframeEffect | null)?.getKeyframes()[0] ?? {
      offset: 0,
      computedOffset: 0,
      composite: "auto",
      easing: "linear",
    };

  it("a card moved elsewhere glides from its old column, above the others, with a fading tint", async () => {
    await render(<TestBoard />);
    const before = cardOf("a1").getBoundingClientRect();
    remote.change({ live: ["a1"], move: ["a1", "booked"] });
    await until(() => cardOf("a1")?.closest('[data-column="booked"]'));
    const animation = liveAnimation("a1");
    expect(animation?.playState).toBe("running");
    const from = String(firstFrame(animation).transform);
    const [dx, dy] = (/translate\((-?[\d.]+)px, (-?[\d.]+)px\)/.exec(from) ?? [])
      .slice(1)
      .map(Number);
    // At its start, it is drawn where it was (the transform undoes the move)…
    animation?.pause();
    if (animation) animation.currentTime = 0;
    const start = cardOf("a1").getBoundingClientRect();
    expect(Math.abs(start.left - before.left)).toBeLessThan(2);
    expect(Math.abs(start.top - before.top)).toBeLessThan(2);
    expect(cardOf("a1").hasAttribute("data-gliding")).toBe(true);
    // The changed card glides above the neighbours sliding out of its way.
    expect(style(cardOf("a1")).zIndex).toBe("3");
    expect(cardOf("a1").getAttribute("data-highlight")).toBe("live");
    const liveCard = q('[data-item="a1"] > [data-slot="board-card"]');
    expect(style(liveCard).animationName).toBe("orvix-board-live-ring");
    expect(getComputedStyle(liveCard, "::before").animationName).toBe("orvix-board-live-tint");
    // …and the offset is exactly the way back from its new place (leftwards, in LTR).
    animation?.finish();
    const after = cardOf("a1").getBoundingClientRect();
    expect(dx).toBeLessThan(0);
    expect(Math.abs((dx ?? 0) - (before.left - after.left))).toBeLessThan(2);
    expect(Math.abs((dy ?? 0) - (before.top - after.top))).toBeLessThan(2);
    await until(() => !cardOf("a1").hasAttribute("data-gliding"), 2000);
    expect(glowViolations(document.body)).toEqual([]);
  });

  it("a new card rises in; cards not marked live just move", async () => {
    await render(<TestBoard />);
    remote.change({ live: ["z1"], add: { id: "z1", name: "Avery Lindqvist", at: "new" } });
    await until(() => cardOf("z1"));
    const rise = firstFrame(liveAnimation("z1"));
    expect(Number(rise.opacity)).toBe(0);
    expect(String(rise.transform)).toContain("translateY");
    // It makes room first: hidden while neighbours slide away, so no text shows through it.
    const timing = liveAnimation("z1")?.effect?.getTiming();
    expect(Number(timing?.delay)).toBeGreaterThanOrEqual(200);
    expect(timing?.fill).toBe("backwards");
    remote.change({ live: [], move: ["b1", "won"] });
    await until(() => cardOf("b1")?.closest('[data-column="won"]'));
    expect(liveAnimation("b1")).toBeUndefined();
    expect(cardOf("b1").hasAttribute("data-highlight")).toBe(false);
  });

  for (const mode of ["light", "dark"] as const) {
    it(`a card this view just moved shows its tint and ring, above the card's own colours (${mode})`, async () => {
      resetPage("lagoon", mode);
      await render(<TestBoard />);
      remote.change({ live: [], highlighted: ["a1"] });
      await until(() => cardOf("a1").getAttribute("data-highlight") === "");
      // The card fades its border in over --d1 (140 ms).
      await wait(400);
      expectTint(q('[data-item="a1"] > [data-slot="board-card"]'));
      expect(
        getComputedStyle(q('[data-item="b1"] > [data-slot="board-card"]'), "::before").content,
      ).toBe("none");
    });
  }

  /** A colour as painted over `layers` beneath it (canvas compositing), as `#rrggbb`. */
  function painted(...layers: string[]): string {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    const ctx = canvas.getContext("2d", { willReadFrequently: true }) as CanvasRenderingContext2D;
    for (const fill of layers) {
      ctx.fillStyle = fill;
      ctx.fillRect(0, 0, 1, 1);
    }
    const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
    return `#${[r, g, b].map((v) => (v ?? 0).toString(16).padStart(2, "0")).join("")}`;
  }

  for (const mode of ["light", "dark"] as const) {
    it(`text on a tinted card keeps AA contrast in every preset (${mode})`, async () => {
      const found: string[] = [];
      let checked = 0;
      for (const preset of PRESET_KEYS) {
        resetPage(preset, mode);
        await render(<TestBoard />);
        remote.change({ live: [], highlighted: ["a1"] });
        await until(() => cardOf("a1").getAttribute("data-highlight") === "");
        const card = q('[data-item="a1"] > [data-slot="board-card"]');
        const column = card.closest('[data-slot="board-column"]') as HTMLElement;
        const surface = painted(
          style(document.body).backgroundColor,
          style(column).backgroundColor,
          style(card).backgroundColor,
          getComputedStyle(card, "::before").backgroundColor,
        );
        for (const text of Array.from(card.querySelectorAll<HTMLElement>("p, button"))) {
          if (!text.textContent?.trim()) continue;
          checked += 1;
          const ink = painted(surface, style(text).color);
          const ratio = contrastRatio(ink, surface);
          if (ratio < 4.5)
            found.push(`${preset}: "${text.textContent.trim()}" ${ratio.toFixed(2)}`);
        }
        await cleanup();
      }
      expect(checked).toBeGreaterThanOrEqual(PRESET_KEYS.length * 2);
      expect(found).toEqual([]);
    });
  }

  it("while a live change lands, neighbours slide instead of jumping: no layout shift", async () => {
    await render(<TestBoard />);
    const shifts: number[] = [];
    const observer = new PerformanceObserver((list) => {
      for (const entry of list.getEntries())
        shifts.push((entry as unknown as { value: number }).value);
    });
    observer.observe({ type: "layout-shift" });
    remote.change({
      live: ["z1"],
      animate: true,
      add: { id: "z1", name: "Avery Lindqvist", at: "new" },
    });
    await until(() => cardOf("z1"));
    // The two cards already in the column moved down one place: each glides from where it was,
    // by the same sub-pixel distance (no half-pixel wobble between neighbours).
    const slides = ["a1", "a2"].map((id) => String(firstFrame(liveAnimation(id)).transform));
    for (const slide of slides) expect(slide).toMatch(/^translate\(0px, -[\d.]+px\)$/);
    expect(slides[0]).toBe(slides[1]);
    // Cards in other columns didn't move: no animation.
    expect(liveAnimation("b1")).toBeUndefined();
    await wait(800);
    observer.disconnect();
    expect(shifts.reduce((a, b) => a + b, 0)).toBe(0);
  });

  it("under reduced motion nothing glides and the tint holds still", async () => {
    resetPage();
    document.documentElement.setAttribute("data-motion", "reduced");
    await render(<TestBoard />);
    remote.change({ live: ["a1"], move: ["a1", "booked"] });
    await until(() => cardOf("a1")?.closest('[data-column="booked"]'));
    expect(liveAnimation("a1")).toBeUndefined();
    await wait(300);
    expectTint(q('[data-item="a1"] > [data-slot="board-card"]'));
  });
});

describe("phones: stage tabs (D5)", () => {
  it("shows one stage with counts in the tabs, arrow keys switch, and a swipe steps to the next", async () => {
    await page.viewport(390, 844);
    try {
      await render(<TestBoard layout="tabs" width={370} />);
      const tabs = [...document.querySelectorAll('[role="tab"]')];
      expect(tabs.map((t) => t.textContent)).toEqual([
        "New inquiry2, 2 clients",
        "Qualified1, 1 clients",
        "Showing booked1, 1 clients",
        "Deal agreed1, 1 clients",
        "Closed lost0, 0 clients",
      ]);
      expect(document.querySelectorAll('[data-slot="board-panel"]')).toHaveLength(1);
      expect(q('[data-slot="board-panel"]').getAttribute("data-column")).toBe("new");
      (tabs[0] as HTMLElement).focus();
      await userEvent.keyboard("{ArrowRight}");
      await until(() => q('[data-slot="board-panel"]').getAttribute("data-column") === "qualified");
      // A finger swipe towards the start reveals the next stage.
      await swipeToNext();
      await until(() => q('[data-slot="board-panel"]').getAttribute("data-column") === "booked");
      expect(q('[data-slot="board-panel"]').getAttribute("data-enter")).toBe("next");
      expect(await seriousAxe()).toEqual([]);
    } finally {
      await page.viewport(1280, 900);
    }
  });

  it("the axe check waits until the next stage has faded in", async () => {
    await render(<TestBoard layout="tabs" width={370} />);
    await swipeToNext();
    const panel = await until(() => document.querySelector('[data-enter="next"]'));
    const [fade] = panel.getAnimations();
    if (!fade) throw new Error("the panel doesn't fade in");
    // Held 40 ms into its 320, as axe read it in CI: its text has too little contrast there.
    fade.pause();
    fade.currentTime = 40;
    expect((await seriousAxe()).map((v) => v.id)).toEqual(["color-contrast"]);
    // Let go, slowly enough that a check without the wait would still meet the faint text.
    fade.updatePlaybackRate(0.2);
    fade.play();
    expect(await seriousAxe()).toEqual([]);
    expect(fade.playState).toBe("finished");
  });
});

describe("table and transcript", () => {
  it("marks only the sorted column with aria-sort; headers sort through buttons", async () => {
    const sorts: string[] = [];
    await render(
      <Table caption="Clients, sorted by score">
        <TableHeader>
          <TableRow>
            <TableHead onSort={() => sorts.push("name")}>Client</TableHead>
            <TableHead>Stage</TableHead>
            <TableHead sorted="descending" onSort={() => sorts.push("score")}>
              Score
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow>
            <TableCell>Nadia Brooks</TableCell>
            <TableCell>Qualified</TableCell>
            <TableCell>86</TableCell>
          </TableRow>
        </TableBody>
      </Table>,
    );
    const heads = [...document.querySelectorAll("th")];
    expect(heads.map((h) => h.getAttribute("aria-sort"))).toEqual([null, null, "descending"]);
    await userEvent.click(q('th button[data-slot="table-sort"]'));
    expect(sorts).toEqual(["name"]);
    expect(q('[data-slot="table-scroller"]').getAttribute("aria-labelledby")).toBe(q("caption").id);
    expect(await seriousAxe()).toEqual([]);
  });

  it("fades the edge that hides more columns, inside a frame that stays whole (1.14a)", async () => {
    const table = (width: number) => (
      <div style={{ width }}>
        <Table caption="Clients">
          <TableHeader>
            <TableRow>
              <TableHead className="min-w-64">Client</TableHead>
              <TableHead className="min-w-64">Next showing</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow>
              <TableCell>Nadia Brooks</TableCell>
              <TableCell>Fri, Dec 11</TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </div>
    );
    const scroller = () => q('[data-slot="table-scroller"]');
    const edges = () =>
      ["start", "end"].filter((side) => scroller().hasAttribute(`data-overflow-${side}`)).join();
    const mask = () => getComputedStyle(scroller()).maskImage;
    for (const dir of ["ltr", "rtl"] as const) {
      html.dir = dir;
      await render(table(300));
      await until(() => edges() === "end");
      expect(mask()).toContain(dir === "ltr" ? "to right" : "to left");
      const frame = scroller().parentElement as HTMLElement;
      expect(getComputedStyle(frame).maskImage).toBe("none");
      expect(getComputedStyle(frame).borderInlineEndWidth).toBe("1px");
      const way = dir === "ltr" ? 1 : -1;
      scroller().scrollLeft = 60 * way;
      await until(() => edges() === "start,end");
      scroller().scrollLeft = 2000 * way;
      await until(() => edges() === "start");
      cleanup();
    }
    html.dir = "ltr";
    await render(table(700));
    await nextFrame();
    expect(edges()).toBe("");
    expect(mask()).toBe("none");
  });

  it("renders a finished conversation read-only: numbered chips, sources, no live region", async () => {
    const citation: Citation = {
      handle: "c1",
      target: {
        kind: "catalogItem",
        catalogItemId: crypto.randomUUID(),
        title: "1047 Ardmoor Ave",
      },
    };
    const root = await render(
      <TranscriptLog
        speakers={{ user: "Client", assistant: "Assistant" }}
        catalogItemLabel="Property"
        entries={[
          { id: "u1", role: "user", text: "Is it still available?", citations: [], actions: [] },
          {
            id: "a1",
            role: "assistant",
            text: "Yes, it has four bedrooms [[c1]]. Shall I book a showing?",
            citations: [citation],
            actions: ["Searched properties", "Booked a showing"],
          },
        ]}
      />,
    );
    expect(root.querySelector('[data-slot="citation-chip"]')?.textContent).toBe("1");
    expect(root.textContent).toContain("Sources: 1 1047 Ardmoor Ave");
    expect(root.textContent).toContain("Client:");
    expect(root.querySelector('[data-slot="transcript-actions"]')?.textContent).toBe(
      "Searched propertiesBooked a showing",
    );
    expect(root.querySelectorAll('[aria-live], [role="status"], [role="log"]')).toHaveLength(0);
    expect(await seriousAxe()).toEqual([]);
  });
});

afterEach(async () => {
  document.documentElement.removeAttribute("data-motion");
  await emulate([]);
});
