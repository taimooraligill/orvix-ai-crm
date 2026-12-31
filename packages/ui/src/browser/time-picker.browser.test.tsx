import { useState } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { Field, FieldError, FieldLabel } from "../components/field";
import { Sheet, SheetContent, SheetTitle } from "../components/sheet";
import { TimePicker } from "../components/time-picker";
import type { TimeOption } from "../lib/time-match";
import {
  cleanup,
  emulateTouch,
  hitsCircle,
  html,
  installThemes,
  loadAppFont,
  nextFrame,
  PRESET_KEYS,
  render,
  resetPage,
  seriousAxe,
} from "../test/harness";

/**
 * The time picker (ADR-0021 B8) on Base UI's Combobox: typing narrows and the first match is taken
 * on Enter, Tab or leaving; clearing clears; Esc on a closed list belongs to the sheet; targets,
 * axe in every preset, and times that keep their order in a right-to-left page.
 */

const pad = (n: number) => String(n).padStart(2, "0");
const format = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  hour: "numeric",
  minute: "2-digit",
});
/** Every 15 minutes from 7:00 AM round to 6:45 AM. */
const OPTIONS: TimeOption[] = Array.from({ length: 96 }, (_, i) => {
  const m = (420 + i * 15) % 1440;
  return {
    value: `${pad(Math.floor(m / 60))}:${pad(m % 60)}`,
    label: format.format(Date.UTC(2000, 0, 1, 0, m)),
  };
});

let value: string | null = null;
let changes = 0;
function Opens({
  initial = null,
  options = OPTIONS,
}: {
  initial?: string | null;
  options?: TimeOption[];
}) {
  const [time, setTime] = useState(initial);
  value = time;
  return (
    <div style={{ padding: 40, minHeight: 420 }}>
      <Field>
        <FieldLabel>Opens</FieldLabel>
        <TimePicker
          id="opens"
          value={time}
          options={options}
          onValueChange={(next) => {
            changes += 1;
            value = next;
            setTime(next);
          }}
          emptyText="No times match. Times are every 15 minutes."
        />
      </Field>
      <button type="button" id="after">
        After
      </button>
    </div>
  );
}

let closed = 0;
function InSheet() {
  const [time, setTime] = useState<string | null>("09:00");
  value = time;
  return (
    <Sheet
      open
      onOpenChange={(next) => {
        if (!next) closed += 1;
      }}
    >
      <SheetContent side="end">
        <SheetTitle>Hours</SheetTitle>
        <TimePicker
          id="opens"
          aria-label="Opens"
          value={time}
          options={OPTIONS}
          onValueChange={setTime}
        />
      </SheetContent>
    </Sheet>
  );
}

const q = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T;
const input = () => q<HTMLInputElement>("#opens");
const items = () => [...document.querySelectorAll<HTMLElement>('[data-slot="time-picker-item"]')];
const settle = async () => {
  await nextFrame();
  await nextFrame();
};
/** Waits for a state, never a duration (the 1.10a flake's lesson). */
async function until(test: () => boolean): Promise<void> {
  for (let i = 0; i < 180 && !test(); i++) await nextFrame();
  expect(test()).toBe(true);
}

beforeAll(loadAppFont);
beforeEach(() => {
  installThemes();
  resetPage();
  value = null;
  changes = 0;
});
afterEach(cleanup);

describe("TimePicker", () => {
  it("is a combobox named by its field, listing every time from the opening hours on", async () => {
    await render(<Opens />);
    expect(input().getAttribute("role")).toBe("combobox");
    expect(input().getAttribute("aria-labelledby")).toBeTruthy();
    await userEvent.click(input());
    await until(() => items().length === 96);
    expect(items()[0]?.textContent).toBe("7:00 AM");
    expect(items().at(-1)?.textContent).toBe("6:45 AM");
  });

  it("typing narrows, and Enter takes the highlighted first match", async () => {
    await render(<Opens />);
    input().focus();
    await userEvent.keyboard("2p");
    await until(() => items().length === 4);
    expect(items().map((i) => i.textContent)).toEqual(["2:00 PM", "2:15 PM", "2:30 PM", "2:45 PM"]);
    await until(() => items()[0]?.hasAttribute("data-highlighted") === true);
    await userEvent.keyboard("{Enter}");
    await until(() => value === "14:00");
    expect(input().value).toBe("2:00 PM");
  });

  it("Tab takes the first match too, and focus moves on", async () => {
    await render(<Opens />);
    input().focus();
    await userEvent.keyboard("930");
    await until(() => items().length === 2);
    await userEvent.tab();
    await until(() => value === "09:30");
    expect(input().value).toBe("9:30 AM");
    expect(document.activeElement).toBe(q("#after"));
  });

  it("text that matches nothing says so and goes back to the last time", async () => {
    await render(<Opens initial="09:00" />);
    await userEvent.click(input());
    await userEvent.clear(input());
    await until(() => value === null);
    await userEvent.keyboard("9:10");
    await until(() => document.body.textContent?.includes("Times are every 15 minutes") === true);
    await userEvent.tab();
    await settle();
    expect(value).toBeNull();
    expect(input().value).toBe("");
  });

  it("arrow keys pick another time, and the chosen one is marked in the list", async () => {
    await render(<Opens initial="09:00" />);
    input().focus();
    await userEvent.keyboard("{ArrowDown}");
    await until(() => items().length === 96);
    const chosen = q('[data-time="09:00"]');
    expect(chosen.getAttribute("aria-selected")).toBe("true");
    await until(() => chosen.hasAttribute("data-highlighted"));
    await userEvent.keyboard("{ArrowDown}{Enter}");
    await until(() => value === "09:15");
  });

  it("opening and leaving without typing changes nothing, also for a time off the grid", async () => {
    const options = [
      ...OPTIONS.slice(0, 9),
      { value: "09:10", label: "9:10 AM" },
      ...OPTIONS.slice(9),
    ];
    await render(<Opens initial="09:10" options={options} />);
    expect(input().value).toBe("9:10 AM");
    await userEvent.click(input());
    await until(() => items().length === 97);
    expect(q('[data-time="09:10"]').getAttribute("aria-selected")).toBe("true");
    q<HTMLButtonElement>("#after").focus();
    await settle();
    expect(changes).toBe(0);
    expect(value).toBe("09:10");
  });

  it("Esc closes the list first; on a closed list it reaches the sheet and keeps the time", async () => {
    closed = 0;
    await render(<InSheet />);
    await until(() => input() !== null);
    await userEvent.click(input());
    await until(() => items().length === 96);
    await userEvent.keyboard("{Escape}");
    await until(() => input().getAttribute("aria-expanded") === "false");
    expect(closed).toBe(0);
    await userEvent.keyboard("{Escape}");
    await until(() => closed === 1);
    expect(value).toBe("09:00");
    expect(input().value).toBe("9:00 AM");
  });

  it("marks an invalid field, and meets the target sizes (24 px, 44 px on touch)", async () => {
    await render(
      <div style={{ padding: 60 }}>
        <Field invalid>
          <FieldLabel>Closes</FieldLabel>
          <TimePicker id="opens" value={null} options={OPTIONS} onValueChange={() => undefined} />
          <FieldError match>End time must be after 9:00 AM</FieldError>
        </Field>
      </div>,
    );
    await nextFrame();
    expect(input().hasAttribute("data-invalid")).toBe(true);
    expect(input().getAttribute("aria-describedby")).toBeTruthy();
    expect(hitsCircle(input(), 24)).toBe(true);
    await emulateTouch(true);
    await nextFrame();
    expect(hitsCircle(input(), 44)).toBe(true);
    await userEvent.click(input());
    await until(() => items().length === 96);
    // The popup scales in: measure once it has arrived.
    await until(() => q('[data-slot="time-picker-popup"]').getAnimations().length === 0);
    expect(items()[1]?.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
  });

  it("is what its label points at: a click on the label goes to the field", async () => {
    await render(<Opens initial="09:30" />);
    const label = q<HTMLLabelElement>('[data-slot="field-label"]');
    expect(label.htmlFor).toBe("opens");
    expect(input().id).toBe("opens");
    await userEvent.click(label);
    await until(() => document.activeElement === input());
  });

  it("keeps a time's own order in a right-to-left page, clear of the clock", async () => {
    html.setAttribute("dir", "rtl");
    await render(<Opens initial="09:30" />);
    // The field follows the page (the time at its right edge, the clock at the left), and only the
    // text in it keeps its own order: with `dir="auto"` its padding would flip under the clock.
    const style = getComputedStyle(input());
    expect(style.unicodeBidi).toBe("plaintext");
    expect(style.textAlign).toBe("right");
    const clock = q('[data-slot="time-picker"] > svg').getBoundingClientRect();
    const field = input().getBoundingClientRect();
    expect(clock.right).toBeLessThanOrEqual(field.left + Number.parseFloat(style.paddingLeft));
    await userEvent.click(input());
    await until(() => items().length === 96);
    const text = q('[data-time="09:30"] bdi').firstChild as Text;
    const left = (from: number, to: number) => {
      const range = document.createRange();
      range.setStart(text, from);
      range.setEnd(text, to);
      return range.getBoundingClientRect().left;
    };
    // The digits sit to the left of "AM", as written.
    expect(left(0, 4)).toBeLessThan(left(5, 7));
  });

  it("hides the page from screen readers only while its list is open", async () => {
    await render(<Opens initial="09:00" />);
    const after = q("#after");
    expect(after.closest('[aria-hidden="true"]')).toBeNull();
    await userEvent.click(input());
    await until(() => after.closest('[aria-hidden="true"]') !== null);
    expect(input().closest('[aria-hidden="true"]')).toBeNull();
    await userEvent.tab();
    await until(() => after.closest('[aria-hidden="true"]') === null);
    expect(document.activeElement).toBe(after);
  });

  it("has no serious axe violations, closed and open, in every preset and mode", async () => {
    for (const preset of PRESET_KEYS) {
      for (const mode of ["light", "dark"] as const) {
        resetPage(preset, mode);
        await render(<Opens initial="09:00" />);
        expect(await seriousAxe(), `${preset} ${mode}, closed`).toEqual([]);
        await userEvent.click(input());
        await until(() => items().length === 96);
        await until(() => q('[data-slot="time-picker-popup"]').getAnimations().length === 0);
        // While the list is open Base UI hides the rest of the page from screen readers, as React
        // Aria's combobox does; Tab closes the list and shows it again (the test above).
        const open = (await seriousAxe()).filter((issue) => issue.id !== "aria-hidden-focus");
        expect(open, `${preset} ${mode}, open`).toEqual([]);
        await cleanup();
      }
    }
  }, 60_000);
});
