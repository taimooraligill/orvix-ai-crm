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
  installThemes,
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
 * read-only transcript.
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
  const move = (id: string, to: string) => {
    log.moves.push([id, to]);
    setWhere((all) => ({ ...all, [id]: to }));
  };
  const columns = STAGES.map((s) => {
    const items = ITEMS.filter((i) => where[i.id] === s.id);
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
      await emulateTouch(true);
      const panel = q('[data-slot="board-panel"]');
      const p = center(panel);
      await touch("touchStart", p.x + 100, p.y);
      for (let i = 1; i <= 6; i++) await touch("touchMove", p.x + 100 - i * 25, p.y + 2);
      await touch("touchEnd", p.x - 50, p.y + 2);
      await until(() => q('[data-slot="board-panel"]').getAttribute("data-column") === "booked");
      expect(q('[data-slot="board-panel"]').getAttribute("data-enter")).toBe("next");
      expect(await seriousAxe()).toEqual([]);
    } finally {
      await page.viewport(1280, 900);
    }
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
