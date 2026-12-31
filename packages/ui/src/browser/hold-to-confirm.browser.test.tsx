import { contrastRatio } from "@orvix-ai-crm/core";
import { StrictMode, useState } from "react";
import { flushSync } from "react-dom";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { cdp, page, userEvent } from "vitest/browser";
import { HoldToConfirm } from "../components/hold-to-confirm";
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
 * Hold to confirm (ADR-0020 U5; probe P1 of step 1.10a): every plain activation opens the in-place
 * confirm (a quick click or tap, Enter, Space, a synthesized click); only a completed pointer hold
 * commits, on release, and swallows its click; an early release opens the confirm; releasing
 * outside or a cancelled pointer does nothing; keys never hold; a touch long-press opens no
 * context menu and doesn't scroll. Real input through CDP.
 */

const log = { confirms: 0 };
/** Longer than any test: a press that ends early stays early, however slow the machine is. */
const ENDLESS = 600_000;
let holdFor: (ms: number) => void;

function Harness({ hold = 600 }: { hold?: number }) {
  const [holdMs, setHoldMs] = useState(hold);
  holdFor = setHoldMs;
  return (
    <StrictMode>
      <div style={{ padding: 40 }}>
        <HoldToConfirm
          label="Delete property"
          question="Delete Maple Street Farmhouse?"
          holdMs={holdMs}
          onConfirm={() => {
            log.confirms += 1;
          }}
        />
        <button type="button" data-testid="after">
          After
        </button>
      </div>
    </StrictMode>
  );
}

const q = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T;
const holdButton = () => q<HTMLButtonElement>('[data-slot="hold-to-confirm"]');
const confirmGroup = () => q('[data-slot="hold-confirm"]');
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
const touch = (type: "touchStart" | "touchEnd" | "touchCancel", x: number, y: number) =>
  cdp().send("Input.dispatchTouchEvent", {
    type,
    touchPoints: type === "touchStart" ? [{ x, y, id: 1 }] : [],
  });
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const progressOf = (el: HTMLElement) => Number(el.style.getPropertyValue("--progress") || "0");

beforeAll(loadAppFont);
beforeAll(async () => {
  await page.viewport(1024, 700);
});
afterAll(async () => {
  await page.viewport(414, 896);
});
beforeEach(() => {
  installThemes();
  resetPage();
  log.confirms = 0;
});
afterEach(cleanup);

describe("HoldToConfirm: plain activations open the in-place confirm", () => {
  it("a quick mouse click opens the confirm with focus on Cancel, and commits nothing", async () => {
    await render(<Harness hold={ENDLESS} />);
    const at = center(holdButton());
    await mouse("mousePressed", at.x, at.y);
    await until(() => holdButton().dataset.phase === "holding");
    await mouse("mouseReleased", at.x, at.y);
    const group = await until(confirmGroup);
    expect(group.getAttribute("role")).toBe("group");
    expect(group.textContent).toContain("Delete Maple Street Farmhouse?");
    expect(document.activeElement?.textContent).toBe("Cancel");
    expect(log.confirms).toBe(0);
  });

  it.each(["{Enter}", " "])("the keyboard (%s) opens the confirm", async (key) => {
    await render(<Harness />);
    holdButton().focus();
    await userEvent.keyboard(key);
    await until(confirmGroup);
    expect(log.confirms).toBe(0);
  });

  it("a synthesized click (as a screen reader or switch device sends) opens the confirm", async () => {
    await render(<Harness />);
    holdButton().click();
    await until(confirmGroup);
    expect(log.confirms).toBe(0);
  });

  it("Delete in the confirm commits once; Cancel and Esc go back with focus on the button", async () => {
    await render(<Harness />);
    holdButton().click();
    await until(confirmGroup);
    await userEvent.keyboard("{Escape}");
    await until(() => holdButton());
    expect(document.activeElement).toBe(holdButton());
    holdButton().click();
    await until(confirmGroup);
    (document.activeElement as HTMLElement).click(); // Cancel
    await until(() => holdButton());
    expect(document.activeElement).toBe(holdButton());
    holdButton().click();
    const group = await until(confirmGroup);
    const action = [...group.querySelectorAll("button")].find(
      (b) => b.textContent === "Delete property",
    ) as HTMLButtonElement;
    action.click();
    expect(log.confirms).toBe(1);
  });

  it("a key held down (auto-repeat) never starts the fill", async () => {
    await render(<Harness />);
    const el = holdButton();
    el.focus();
    for (let i = 0; i < 12; i++) {
      el.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Enter", repeat: i > 0, bubbles: true }),
      );
      await wait(60);
    }
    expect(progressOf(el)).toBe(0);
    expect(el.dataset.phase).toBe("idle");
    expect(log.confirms).toBe(0);
  });
});

describe("HoldToConfirm: the pointer hold", () => {
  it("a completed mouse hold commits on release and opens no confirm", async () => {
    await render(<Harness />);
    const el = holdButton();
    const at = center(el);
    await mouse("mousePressed", at.x, at.y);
    await until(() => el.dataset.phase === "armed", 3000);
    expect(el.textContent).toContain("Release to delete");
    expect(log.confirms).toBe(0); // nothing before the up-event (WCAG 2.5.2)
    await mouse("mouseReleased", at.x, at.y);
    await nextFrame();
    expect(log.confirms).toBe(1);
    expect(confirmGroup()).toBeNull();
    // The swallow expires: a later keyboard activation still opens the confirm.
    await wait(700);
    holdButton().focus();
    await userEvent.keyboard("{Enter}");
    await until(confirmGroup);
    expect(log.confirms).toBe(1);
  });

  it("an early release reverses the fill and opens the confirm (never a dead end)", async () => {
    await render(<Harness hold={ENDLESS} />);
    const el = holdButton();
    const at = center(el);
    await mouse("mousePressed", at.x, at.y);
    await until(() => progressOf(el) > 0);
    await mouse("mouseReleased", at.x, at.y);
    await until(confirmGroup);
    expect(log.confirms).toBe(0);
  });

  it("releasing outside after a full hold does nothing (the captured click is swallowed)", async () => {
    await render(<Harness />);
    const el = holdButton();
    const at = center(el);
    await mouse("mousePressed", at.x, at.y);
    await until(() => el.dataset.phase === "armed", 3000);
    await mouse("mouseMoved", at.x, at.y + 200);
    await mouse("mouseReleased", at.x, at.y + 200);
    await wait(150);
    expect(log.confirms).toBe(0);
    expect(confirmGroup()).toBeNull();
    await until(() => progressOf(holdButton()) === 0, 1000);
  });

  it("touch: a tap opens the confirm; a long-press commits on release with no context menu or scroll", async () => {
    await emulateTouch(true);
    await render(<Harness hold={ENDLESS} />);
    const menus: boolean[] = [];
    const onMenu = (e: Event) => menus.push(e.defaultPrevented);
    document.addEventListener("contextmenu", onMenu);
    try {
      let at = center(holdButton());
      await touch("touchStart", at.x, at.y);
      await until(() => holdButton().dataset.phase === "holding");
      await touch("touchEnd", at.x, at.y);
      await until(confirmGroup);
      expect(log.confirms).toBe(0);
      await userEvent.keyboard("{Escape}");
      await until(() => holdButton());

      flushSync(() => holdFor(600));
      at = center(holdButton());
      const scrollY = window.scrollY;
      await touch("touchStart", at.x, at.y);
      await until(() => holdButton().dataset.phase === "armed", 3000);
      await wait(700); // past Chromium's long-press delay
      await touch("touchEnd", at.x, at.y);
      await wait(150);
      expect(log.confirms).toBe(1);
      expect(confirmGroup()).toBeNull();
      expect(window.scrollY).toBe(scrollY);
      expect(menus.every((prevented) => prevented)).toBe(true);
    } finally {
      document.removeEventListener("contextmenu", onMenu);
    }
  });

  it.each(["blur", "lost capture"] as const)(
    "a hold abandoned by %s resets; the next quick click opens the confirm, never a delete",
    async (how) => {
      await render(<Harness />);
      const el = holdButton();
      let pointer = -1;
      el.addEventListener("pointerdown", (event) => {
        pointer = event.pointerId;
      });
      const at = center(el);
      await mouse("mousePressed", at.x, at.y);
      await until(() => el.dataset.phase === "armed", 3000);
      if (how === "blur") window.dispatchEvent(new Event("blur"));
      else {
        expect(el.hasPointerCapture(pointer)).toBe(true);
        // A capture lost without a release. Chromium in this test frame drops capture on
        // `releasePointerCapture` without delivering the event to the button, so it is sent here.
        el.dispatchEvent(
          new PointerEvent("lostpointercapture", { pointerId: pointer, bubbles: true }),
        );
      }
      await until(() => holdButton().dataset.phase === "idle", 1000);
      expect(holdButton().textContent).not.toContain("Release to delete");
      // The release that never reached the page, then a fresh, quick click.
      await mouse("mouseReleased", at.x, at.y);
      await wait(700); // past the time in which a click of the abandoned press is swallowed
      await until(() => progressOf(holdButton()) === 0);
      flushSync(() => holdFor(ENDLESS));
      await mouse("mousePressed", at.x, at.y);
      await until(() => holdButton().dataset.phase === "holding");
      expect(progressOf(holdButton())).toBeLessThan(0.5);
      await mouse("mouseReleased", at.x, at.y);
      await until(confirmGroup);
      expect(log.confirms).toBe(0);
    },
  );

  it("starts every press from an empty fill, even when it's over before the next frame", async () => {
    await render(<Harness />);
    const el = holdButton();
    const at = center(el);
    await mouse("mousePressed", at.x, at.y);
    await until(() => el.dataset.phase === "armed");
    // No frames from here on, so the abandoned hold's full fill is still there when the click comes.
    const frames = window.requestAnimationFrame;
    window.requestAnimationFrame = () => 0;
    try {
      window.dispatchEvent(new Event("blur"));
      await mouse("mouseReleased", at.x, at.y);
      expect(progressOf(el)).toBe(1);
      await mouse("mousePressed", at.x, at.y);
      await mouse("mouseReleased", at.x, at.y);
    } finally {
      window.requestAnimationFrame = frames;
    }
    await until(confirmGroup);
    expect(log.confirms).toBe(0);
  });

  it("a cancelled touch does nothing", async () => {
    await emulateTouch(true);
    await render(<Harness />);
    const at = center(holdButton());
    await touch("touchStart", at.x, at.y);
    await until(() => holdButton().dataset.phase === "holding");
    await touch("touchCancel", at.x, at.y);
    await wait(150);
    expect(log.confirms).toBe(0);
    expect(confirmGroup()).toBeNull();
  });
});

describe("HoldToConfirm: look and accessibility", () => {
  it("names the button by its label and links the hint", async () => {
    await render(<Harness />);
    const el = holdButton();
    const hint = document.getElementById(el.getAttribute("aria-describedby") ?? "");
    expect(hint?.textContent).toBe("Hold to delete now, or press once to confirm.");
    expect(el.querySelector('[data-slot="hold-fill"]')?.getAttribute("aria-hidden")).toBe("true");
  });

  it("keeps every glyph at AA: red on the track, white on the fill, in 6 presets × 2 modes", async () => {
    for (const preset of PRESET_KEYS) {
      for (const mode of ["light", "dark"] as const) {
        resetPage(preset, mode);
        await render(<Harness />);
        const el = holdButton();
        const fill = el.querySelector('[data-slot="hold-fill"]') as HTMLElement;
        const red = hexOf(style(el).color);
        const fillBg = hexOf(style(fill).backgroundColor);
        const white = hexOf(style(fill).color);
        // The track is transparent: the label sits on the page canvas or a card surface.
        for (const name of ["--canvas", "--surface"]) {
          expect(
            contrastRatio(red, token(el, name)),
            `${preset}/${mode} track on ${name}`,
          ).toBeGreaterThanOrEqual(4.5);
        }
        expect(contrastRatio(white, fillBg), `${preset}/${mode} fill`).toBeGreaterThanOrEqual(4.5);
        await cleanup();
      }
    }
  });

  it("the fill clips from the inline start, mirrored in RTL", async () => {
    await render(<Harness />);
    const fill = holdButton().querySelector('[data-slot="hold-fill"]') as HTMLElement;
    holdButton().style.setProperty("--progress", "0.25");
    expect(style(fill).clipPath).toBe("inset(0px 75% 0px 0px)");
    html.setAttribute("dir", "rtl");
    expect(style(fill).clipPath).toBe("inset(0px 0px 0px 75%)");
  });

  it("has a 24 px target (44 px on touch), axe 0 serious, and a ring when focused", async () => {
    await render(<Harness />);
    expect(hitsCircle(holdButton(), 24)).toBe(true);
    const start = document.createElement("button");
    start.textContent = "start";
    document.body.prepend(start);
    start.focus();
    await userEvent.tab();
    expect(document.activeElement).toBe(holdButton());
    expect(style(holdButton()).outlineStyle).toBe("solid");
    start.remove();
    expect(await seriousAxe()).toEqual([]);
    holdButton().click();
    await until(confirmGroup);
    expect(await seriousAxe()).toEqual([]);
    await cleanup();
    await emulateTouch(true);
    await emulate([{ name: "pointer", value: "coarse" }]);
    await render(<Harness />);
    expect(hitsCircle(holdButton(), 44)).toBe(true);
  });
});
