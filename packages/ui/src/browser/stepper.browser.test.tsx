import { useState } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { Field, FieldLabel } from "../components/field";
import { ListingCover } from "../components/listing-cover";
import { Stepper } from "../components/stepper";
import {
  cleanup,
  emulate,
  emulateTouch,
  hitsCircle,
  html,
  installThemes,
  loadAppFont,
  nextFrame,
  render,
  resetPage,
  seriousAxe,
  style,
} from "../test/harness";

/**
 * The stepper (ADR-0020 U8) and the table's cover thumbnail (1.10a): named buttons, typing, the
 * limit nudge, the ring on the value's frame, targets, axe, and no roll under reduced motion.
 */

let last = "";
function Bedrooms({ initial = "3" }: { initial?: string }) {
  const [value, setValue] = useState(initial);
  last = value;
  return (
    <div style={{ padding: 40 }}>
      <Field>
        <FieldLabel>Bedrooms</FieldLabel>
        <Stepper
          label="Bedrooms"
          min={0}
          max={10}
          value={value}
          onValueChange={(next) => {
            last = next;
            setValue(next);
          }}
        />
      </Field>
    </div>
  );
}

const q = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T;
const button = (name: string) => q<HTMLButtonElement>(`button[aria-label="${name}"]`);
const input = () => q<HTMLInputElement>('[data-slot="stepper"] input');

beforeAll(loadAppFont);
beforeEach(() => {
  installThemes();
  resetPage();
});
afterEach(cleanup);

describe("Stepper", () => {
  it("names its buttons after the field and steps the value both ways", async () => {
    await render(<Bedrooms />);
    expect(input().getAttribute("inputmode")).toBe("numeric");
    button("Increase Bedrooms").click();
    await nextFrame();
    expect(last).toBe("4");
    button("Decrease Bedrooms").click();
    button("Decrease Bedrooms").click();
    await nextFrame();
    expect(last).toBe("2");
  });

  it("accepts typing, and starts from the minimum when empty", async () => {
    await render(<Bedrooms initial="" />);
    input().focus();
    await userEvent.keyboard("7");
    expect(last).toBe("7");
    await userEvent.clear(input());
    button("Increase Bedrooms").click();
    await nextFrame();
    expect(last).toBe("0");
  });

  it("nudges at a limit instead of changing the value", async () => {
    await render(<Bedrooms initial="10" />);
    button("Increase Bedrooms").click();
    await nextFrame();
    expect(last).toBe("10");
    const group = q('[data-slot="stepper"]');
    expect(group.getAnimations().length).toBeGreaterThan(0);
  });

  it("rolls the value under full motion and not under reduced motion", async () => {
    await render(<Bedrooms />);
    button("Increase Bedrooms").click();
    await nextFrame();
    expect(q('[data-slot="stepper-frame"] [aria-hidden="true"]')?.textContent).toBe("3");
    await cleanup();
    html.setAttribute("data-motion", "reduced");
    await emulate([{ name: "prefers-reduced-motion", value: "reduce" }]);
    await render(<Bedrooms />);
    button("Increase Bedrooms").click();
    await nextFrame();
    expect(last).toBe("4");
    expect(q('[data-slot="stepper-frame"] [aria-hidden="true"]')).toBeNull();
    expect(q('[data-slot="stepper"]').getAnimations().length).toBe(0);
  });

  it("draws the focus ring on the value's frame, which clips the rolling text", async () => {
    await render(<Bedrooms />);
    button("Decrease Bedrooms").focus();
    await userEvent.tab();
    expect(document.activeElement).toBe(input());
    const frame = q('[data-slot="stepper-frame"]');
    expect(style(frame).outlineStyle).toBe("solid");
    expect(Number.parseFloat(style(frame).outlineWidth)).toBeGreaterThanOrEqual(2);
  });

  it("has 24 px targets (44 px on touch) and no serious axe issue", async () => {
    await render(<Bedrooms />);
    expect(hitsCircle(button("Increase Bedrooms"), 24)).toBe(true);
    expect(await seriousAxe()).toEqual([]);
    await cleanup();
    await emulateTouch(true);
    await emulate([{ name: "pointer", value: "coarse" }]);
    await render(<Bedrooms />);
    expect(hitsCircle(button("Increase Bedrooms"), 44)).toBe(true);
  });
});

describe("ListingCover", () => {
  it("shows the fallback for a listing with no photo: the label on cards, the icon only in a thumbnail", async () => {
    await render(
      <div style={{ width: 240 }}>
        <ListingCover image={null} hasVideo={false} />
        <div style={{ width: 56 }}>
          <ListingCover image={null} hasVideo={false} variant="thumb" />
        </div>
      </div>,
    );
    const [card, thumb] = [...document.querySelectorAll('[data-slot="cover-fallback"]')];
    expect(card?.textContent).toBe("No photo yet");
    expect(card?.hasAttribute("data-empty")).toBe(true);
    expect(thumb?.textContent).toBe("");
    const r = (thumb as HTMLElement).getBoundingClientRect();
    expect(Math.round((r.width / r.height) * 10) / 10).toBe(1.5);
    expect(await seriousAxe()).toEqual([]);
  });
});
