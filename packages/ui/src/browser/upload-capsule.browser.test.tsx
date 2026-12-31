import { StrictMode, useState } from "react";
import { flushSync } from "react-dom";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { UploadCapsule, type UploadPhase } from "../components/upload-capsule";
import {
  cleanup,
  emulate,
  hitsCircle,
  html,
  installThemes,
  loadAppFont,
  nextFrame,
  render,
  resetPage,
  seriousAxe,
  until,
} from "../test/harness";

/**
 * The upload capsule (ADR-0020 U6, A7, A8, A10; owner note 1 of the 1.10b gate list): the idle
 * label and "Uploaded" never share the capsule, watched on every mutation and every frame through
 * whole uploads; one focusable button in every phase (`aria-disabled`, never `disabled`); a press
 * while unavailable says why instead of opening the picker; drops; no `accept`; the face narrows
 * inside its slot; targets and axe.
 */

const log = { files: [] as File[][], unavailable: 0 };
let setPhase: (phase: UploadPhase) => void = () => undefined;
let setUnavailable: (value: boolean) => void = () => undefined;

function Harness({ initial = "idle" as UploadPhase }) {
  const [phase, set] = useState<UploadPhase>(initial);
  const [unavailable, setUn] = useState(false);
  setPhase = set;
  setUnavailable = setUn;
  return (
    <StrictMode>
      <div style={{ padding: 40, display: "flex", gap: 12, alignItems: "center" }}>
        <UploadCapsule
          label="Choose a file"
          dropHint="or drop it here"
          busyLabel="Adding pet-policy.md…"
          doneLabel="Uploaded"
          phase={phase}
          unavailable={unavailable}
          aria-describedby="limit"
          onFiles={(files) => log.files.push(files)}
          onUnavailable={() => {
            log.unavailable += 1;
          }}
        />
        <p id="limit" data-testid="beside">
          1 of 3 documents added
        </p>
      </div>
    </StrictMode>
  );
}

const q = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T;
const button = () => q<HTMLButtonElement>('[data-slot="upload-button"]');
const slot = () => q<HTMLElement>('[data-slot="upload-capsule"]');
const fileInput = () => q<HTMLInputElement>('[data-slot="upload-capsule"] input[type="file"]');
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const go = (phase: UploadPhase) => flushSync(() => setPhase(phase));

/** Watches the capsule: any moment the idle label and "Uploaded" (or any two labels) coexist. */
function watch(root: Element) {
  const shared: string[] = [];
  const labels = () =>
    [...root.querySelectorAll("[data-label]")].map((el) => el.getAttribute("data-label"));
  const look = (where: string) => {
    const now = labels();
    if (now.includes("idle") && now.includes("done")) shared.push(`${where}: idle + done`);
    if (now.length > 1) shared.push(`${where}: ${now.join(" + ")}`);
  };
  const observer = new MutationObserver(() => look("mutation"));
  observer.observe(root, { childList: true, subtree: true, attributes: true });
  let frame = 0;
  const sample = () => {
    look("frame");
    frame = requestAnimationFrame(sample);
  };
  frame = requestAnimationFrame(sample);
  return {
    shared,
    stop: () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    },
  };
}

const settled = (label: UploadPhase) =>
  until(() => q(`[data-label="${label}"]:not([data-leaving])`), 3000);

beforeAll(loadAppFont);
beforeEach(() => {
  installThemes();
  resetPage();
  log.files = [];
  log.unavailable = 0;
});
afterEach(cleanup);

describe("UploadCapsule", () => {
  it("never shows the idle label and Uploaded together, through whole uploads (every mutation and frame)", async () => {
    await render(<Harness />);
    const watcher = watch(slot());
    // The page's path: idle → busy → done → idle.
    go("busy");
    await settled("busy");
    go("done");
    await settled("done");
    await wait(200);
    go("idle");
    await settled("idle");
    // A direct swap (a fast upload whose busy phase never painted), and a phase changed mid-fade.
    go("done");
    await settled("done");
    go("idle");
    await wait(40);
    go("busy");
    await wait(40);
    go("done");
    await settled("done");
    go("idle");
    await settled("idle");
    watcher.stop();
    expect(watcher.shared).toEqual([]);
  });

  it("swaps labels in one commit under reduced motion, still never sharing", async () => {
    await emulate([{ name: "prefers-reduced-motion", value: "reduce" }]);
    await render(<Harness />);
    const watcher = watch(slot());
    go("done");
    await nextFrame();
    expect(q('[data-label="done"]')).not.toBeNull();
    go("idle");
    await nextFrame();
    expect(q('[data-label="idle"]')).not.toBeNull();
    watcher.stop();
    expect(watcher.shared).toEqual([]);
  });

  it("keeps focus on its one button in every phase: aria-disabled, never disabled", async () => {
    await render(<Harness />);
    const b = button();
    b.focus();
    for (const phase of ["busy", "done", "idle"] as const) {
      go(phase);
      await settled(phase);
      expect(document.activeElement).toBe(b);
      expect(b.disabled).toBe(false);
      expect(b.getAttribute("aria-disabled")).toBe(phase === "idle" ? null : "true");
    }
    flushSync(() => setUnavailable(true));
    await nextFrame();
    expect(document.activeElement).toBe(b);
    expect(b.getAttribute("aria-disabled")).toBe("true");
    expect(b.getAttribute("aria-describedby")).toBe("limit");
  });

  it("opens the picker from idle only; a press while unavailable says why instead", async () => {
    await render(<Harness />);
    const clicks: HTMLInputElement[] = [];
    const original = HTMLInputElement.prototype.click;
    HTMLInputElement.prototype.click = function (this: HTMLInputElement) {
      clicks.push(this);
    };
    try {
      button().click();
      expect(clicks).toEqual([fileInput()]);
      go("busy");
      button().click();
      expect(clicks).toHaveLength(1);
      go("idle");
      flushSync(() => setUnavailable(true));
      button().click();
      expect(clicks).toHaveLength(1);
      expect(log.unavailable).toBe(1);
    } finally {
      HTMLInputElement.prototype.click = original;
    }
    expect(fileInput().hasAttribute("accept")).toBe(false);
    expect(fileInput().hidden).toBe(true);
  });

  it("passes every dropped file to the host, cancels the browser's default, and refuses while busy", async () => {
    await render(<Harness />);
    const drop = () => {
      const data = new DataTransfer();
      data.items.add(new File(["# A"], "a.md"));
      data.items.add(new File(["B"], "b.txt"));
      const event = new DragEvent("drop", { dataTransfer: data, bubbles: true, cancelable: true });
      button().dispatchEvent(event);
      return event;
    };
    const first = drop();
    expect(first.defaultPrevented).toBe(true);
    expect(log.files.map((files) => files.map((f) => f.name))).toEqual([["a.md", "b.txt"]]);
    go("busy");
    expect(drop().defaultPrevented).toBe(true);
    expect(log.files).toHaveLength(1);
    go("idle");
    flushSync(() => setUnavailable(true));
    drop();
    expect(log.files).toHaveLength(1);
    expect(log.unavailable).toBe(1);
  });

  it("narrows to 10.5 rem inside its own slot, so nothing beside it moves", async () => {
    await render(<Harness />);
    const before = slot().getBoundingClientRect();
    const beside = q('[data-testid="beside"]').getBoundingClientRect();
    go("busy");
    await settled("busy");
    go("done");
    await settled("done");
    await until(() => Math.abs(button().getBoundingClientRect().width - 168) < 1, 3000);
    const after = slot().getBoundingClientRect();
    expect(after.width).toBeCloseTo(before.width, 1);
    expect(q('[data-testid="beside"]').getBoundingClientRect().left).toBeCloseTo(beside.left, 1);
  });

  it("is a 44 px target in every phase, with no serious axe issues in light and dark", async () => {
    await render(<Harness />);
    for (const mode of ["light", "dark"] as const) {
      html.setAttribute("data-mode", mode);
      for (const phase of ["idle", "busy", "done"] as const) {
        go(phase);
        await settled(phase);
        await wait(260);
        expect(hitsCircle(button(), 44), `${mode} ${phase}`).toBe(true);
        expect(await seriousAxe(), `${mode} ${phase}`).toEqual([]);
      }
      go("idle");
      await settled("idle");
      flushSync(() => setUnavailable(true));
      await nextFrame();
      expect(await seriousAxe(), `${mode} unavailable`).toEqual([]);
      flushSync(() => setUnavailable(false));
    }
  });
});
