import axe from "axe-core";
import type { ReactNode } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { Button } from "../components/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "../components/dialog";
import { Field, FieldLabel, Input } from "../components/field";
import {
  Menu,
  MenuContent,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuSeparator,
  MenuShortcut,
  MenuTrigger,
} from "../components/menu";
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverTitle,
  PopoverTrigger,
} from "../components/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../components/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "../components/sheet";
import { Toaster, ToastProvider, useToast } from "../components/toast";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "../components/tooltip";
import { BrandScope } from "../lib/scope";
import {
  byTestId,
  cleanup,
  html,
  installThemes,
  loadAppFont,
  PRESET_KEYS,
  render,
  resetPage,
  seriousAxe,
  settle,
  style,
  token,
  tokens,
  until,
} from "../test/harness";

/**
 * 1.5b overlays in a real browser: keyboard operation, focus trap and return, Esc, toasts in a
 * live region, popups that keep a nested brand scope (portal hosts), springs, and axe with 0
 * serious or critical issues for every open overlay in every preset × mode.
 */

beforeAll(installThemes);
beforeAll(loadAppFont);
beforeEach(() => {
  resetPage();
  // Keyboard and focus facts don't depend on timing; collapse transitions to keep tests quick.
  html.setAttribute("data-motion", "reduced");
});
afterEach(cleanup);

const popup = (slot: string) => document.querySelector<HTMLElement>(`[data-slot="${slot}"]`);
const settled = (slot: string) => {
  const el = popup(slot);
  return el?.checkVisibility() && !el.hasAttribute("data-starting-style") ? el : null;
};
/** Closed: removed, or hidden (a closed Select stays mounted for typeahead). */
const gone = (slot: string) => {
  const el = popup(slot);
  return el === null || !el.checkVisibility();
};

function DialogDemo({ glow = false }: { glow?: boolean }) {
  return (
    <Dialog>
      <DialogTrigger render={<Button data-testid="open" variant="smoked" />}>
        Cancel booking
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Cancel this showing?</DialogTitle>
          <DialogDescription>Maya Chen will be told by email.</DialogDescription>
        </DialogHeader>
        <Field>
          <FieldLabel>Reason</FieldLabel>
          <Input data-testid="reason" />
        </Field>
        <DialogFooter>
          <DialogClose render={<Button variant="ghost" />}>Keep it</DialogClose>
          <Button variant="danger" glow={glow}>
            Cancel showing
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function MenuDemo({ onArchive }: { onArchive?: () => void }) {
  return (
    <Menu>
      <MenuTrigger render={<Button data-testid="open" variant="smoked" />}>
        Lead actions
      </MenuTrigger>
      <MenuContent>
        <MenuGroup>
          <MenuGroupLabel>Lead</MenuGroupLabel>
          <MenuItem onClick={() => {}}>
            Open lead <MenuShortcut>Enter</MenuShortcut>
          </MenuItem>
          <MenuItem data-testid="archive" onClick={onArchive}>
            Archive
          </MenuItem>
        </MenuGroup>
        <MenuSeparator />
        <MenuItem tone="danger">Delete</MenuItem>
      </MenuContent>
    </Menu>
  );
}

const AGENTS = { maya: "Maya Chen", daniel: "Daniel Ortiz", priya: "Priya Raman" };

function SelectDemo() {
  return (
    <Select defaultValue="maya" items={AGENTS}>
      <SelectTrigger data-testid="open" aria-label="Agent" className="w-56">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {Object.entries(AGENTS).map(([value, label]) => (
          <SelectItem key={value} value={value}>
            {label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function PopoverDemo() {
  return (
    <Popover>
      <PopoverTrigger render={<Button data-testid="open" variant="smoked" />}>
        Details
      </PopoverTrigger>
      <PopoverContent>
        <PopoverTitle>Showing details</PopoverTitle>
        <PopoverDescription>Tue 10:30 at 14 Maple St.</PopoverDescription>
        <Button size="sm" variant="ghost">
          Copy address
        </Button>
      </PopoverContent>
    </Popover>
  );
}

function TooltipDemo() {
  return (
    <TooltipProvider>
      <Button data-testid="before" variant="ghost">
        Before
      </Button>
      <Tooltip>
        <TooltipTrigger render={<Button data-testid="open" variant="ghost" />}>Help</TooltipTrigger>
        <TooltipContent>Bookings always wait for your approval.</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

function SheetDemo() {
  return (
    <Sheet>
      <SheetTrigger render={<Button data-testid="open" variant="smoked" />}>
        Appearance
      </SheetTrigger>
      <SheetContent>
        <SheetHeader>
          <SheetTitle>Appearance</SheetTitle>
          <SheetDescription>Mode, surfaces and motion.</SheetDescription>
        </SheetHeader>
        <Button variant="ghost">Reset</Button>
      </SheetContent>
    </Sheet>
  );
}

function ToastDemo({ type }: { type?: string }) {
  const toast = useToast();
  return (
    <Button
      data-testid="open"
      variant="smoked"
      onClick={() =>
        toast.add({ title: "Showing booked", description: "Tue 10:30 with Maya Chen.", type })
      }
    >
      Notify
    </Button>
  );
}

const OVERLAYS: { name: string; slot: string; ui: () => ReactNode }[] = [
  { name: "dialog", slot: "dialog-content", ui: () => <DialogDemo /> },
  { name: "sheet", slot: "sheet-content", ui: () => <SheetDemo /> },
  { name: "popover", slot: "popover-content", ui: () => <PopoverDemo /> },
  { name: "menu", slot: "menu-content", ui: () => <MenuDemo /> },
  { name: "select", slot: "select-content", ui: () => <SelectDemo /> },
  { name: "tooltip", slot: "tooltip-content", ui: () => <TooltipDemo /> },
];

/** Opens an overlay the way a user would and waits until its entry transition has finished. */
async function open(slot: string, root: HTMLElement): Promise<HTMLElement> {
  if (slot === "tooltip-content") {
    // Tooltips open on keyboard focus (`:focus-visible`), so Tab onto the trigger.
    byTestId("before", root).focus();
    await userEvent.tab();
  } else {
    await userEvent.click(byTestId("open", root));
  }
  const el = await until(() => settled(slot));
  await settle(el);
  return el;
}

describe("dialog", () => {
  it("opens from the keyboard, traps focus, closes on Esc and returns focus", async () => {
    const root = await render(<DialogDemo />);
    const trigger = byTestId("open", root);
    trigger.focus();
    await userEvent.keyboard("{Enter}");
    const dialog = await until(() => settled("dialog-content"));
    expect(dialog.getAttribute("role")).toBe("dialog");
    const title = document.getElementById(dialog.getAttribute("aria-labelledby") ?? "");
    expect(title?.textContent).toBe("Cancel this showing?");
    expect(dialog.contains(document.activeElement)).toBe(true);
    for (let i = 0; i < 8; i++) {
      await userEvent.tab();
      expect(dialog.contains(document.activeElement)).toBe(true);
    }
    await userEvent.keyboard("{Escape}");
    await until(() => gone("dialog-content"));
    expect(document.activeElement).toBe(trigger);
  });

  it("is its own view for the glow budget", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const root = await render(
      <div>
        <Button glow>Page action</Button>
        <DialogDemo glow />
      </div>,
    );
    await open("dialog-content", root);
    await Promise.resolve();
    expect(popup("dialog-content")?.hasAttribute("data-view")).toBe(true);
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });
});

describe("sheet", () => {
  it("slides in at the inline end: the right edge in LTR, the left edge in RTL", async () => {
    const root = await render(<SheetDemo />);
    let sheet = await open("sheet-content", root);
    // Wait for the end state, not for animations: a CSS transition starts a frame after
    // `data-starting-style` is removed, so under load `settle` can sample before the slide begins
    // (1.9a verify: -348 px, the start). A sheet that never arrives still fails (the 1.8a pattern).
    const at = (edge: () => number) =>
      until(() => Math.abs(edge() - 12) < 0.5, 3000).catch(() => false);
    await at(() => innerWidth - sheet.getBoundingClientRect().right);
    expect(innerWidth - sheet.getBoundingClientRect().right).toBeCloseTo(12, 0);
    await userEvent.keyboard("{Escape}");
    await until(() => gone("sheet-content"));
    await cleanup();

    const rtl = await render(
      <BrandScope preset="lagoon" dir="rtl">
        <SheetDemo />
      </BrandScope>,
    );
    sheet = await open("sheet-content", rtl);
    await at(() => sheet.getBoundingClientRect().left);
    expect(sheet.getBoundingClientRect().left).toBeCloseTo(12, 0);
  });
});

describe("popover", () => {
  it("closes on Esc and returns focus to its trigger", async () => {
    const root = await render(<PopoverDemo />);
    await open("popover-content", root);
    await userEvent.keyboard("{Escape}");
    await until(() => gone("popover-content"));
    expect(document.activeElement).toBe(byTestId("open", root));
  });
});

describe("menu", () => {
  it("opens with Enter, moves with arrows, activates with Enter and returns focus", async () => {
    const onArchive = vi.fn();
    const root = await render(<MenuDemo onArchive={onArchive} />);
    const trigger = byTestId("open", root);
    trigger.focus();
    await userEvent.keyboard("{Enter}");
    const menu = await until(() => settled("menu-content"));
    expect(menu.getAttribute("role")).toBe("menu");
    await until(() => menu.querySelector("[data-highlighted]"));
    expect(menu.querySelector("[data-highlighted]")?.textContent).toContain("Open lead");
    await userEvent.keyboard("{ArrowDown}");
    expect(menu.querySelector("[data-highlighted]")?.textContent).toBe("Archive");
    await userEvent.keyboard("{Enter}");
    expect(onArchive).toHaveBeenCalledTimes(1);
    await until(() => gone("menu-content"));
    expect(document.activeElement).toBe(trigger);
  });
});

describe("select", () => {
  it("opens from the keyboard, picks with arrows and Enter, and shows the new value", async () => {
    const root = await render(<SelectDemo />);
    const trigger = byTestId("open", root);
    expect(trigger.textContent).toContain("Maya Chen");
    trigger.focus();
    await userEvent.keyboard("{ArrowDown}");
    const list = await until(() => settled("select-content"));
    await until(() => list.querySelector("[data-highlighted]"));
    await userEvent.keyboard("{ArrowDown}");
    await userEvent.keyboard("{Enter}");
    await until(() => gone("select-content"));
    expect(trigger.textContent).toContain("Daniel Ortiz");
    expect(document.activeElement).toBe(trigger);
  });
});

describe("select: the accepted focus-guard exception (owner, 1.5b gate; ADR-0016)", () => {
  it("keeps aria-hidden-focus active: a focusable element inside aria-hidden is flagged", async () => {
    const root = await render(
      <main>
        <div aria-hidden="true">
          <button type="button">Hidden but focusable</button>
        </div>
      </main>,
    );
    expect((await seriousAxe(root)).map((v) => v.id)).toContain("aria-hidden-focus");
  });

  it("with a Select open, flags aria-hidden-focus on Base UI's focus guards only", async () => {
    const root = await render(
      <main>
        <Field>
          <FieldLabel>Agent</FieldLabel>
          <Select defaultValue="maya" items={AGENTS}>
            <SelectTrigger data-testid="open">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Object.entries(AGENTS).map(([value, label]) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      </main>,
    );
    await open("select-content", root);
    // Steady state, as on the gate page.
    await new Promise((r) => setTimeout(r, 600));
    expect(document.querySelectorAll("[data-base-ui-focus-guard]").length).toBeGreaterThan(0);
    const result = await axe.run(document, { resultTypes: ["violations"] });
    const serious = result.violations.filter(
      (v) => v.impact === "serious" || v.impact === "critical",
    );
    const unexpected = serious.flatMap((v) =>
      v.nodes
        .map((n) => n.target.join(" "))
        .filter(
          (t) =>
            v.id !== "aria-hidden-focus" ||
            !document.querySelector(t)?.matches("[data-base-ui-focus-guard]"),
        )
        .map((t) => `${v.id}: ${t}`),
    );
    expect(unexpected).toEqual([]);
  });
});

describe("tooltip", () => {
  it("shows on keyboard focus and hides on Esc", async () => {
    const root = await render(<TooltipDemo />);
    const tip = await open("tooltip-content", root);
    expect(tip.textContent).toBe("Bookings always wait for your approval.");
    await userEvent.keyboard("{Escape}");
    await until(() => gone("tooltip-content"));
  });
});

describe("toast", () => {
  it("rises in a live region, then dismisses itself after its timeout", async () => {
    const root = await render(
      <ToastProvider timeout={400}>
        <ToastDemo type="success" />
        <Toaster />
      </ToastProvider>,
    );
    await userEvent.click(byTestId("open", root));
    const toast = await until(() => settled("toast"));
    expect(toast.textContent).toContain("Showing booked");
    expect(toast.querySelector("svg")).not.toBeNull();
    const live = toast.closest("[aria-live]") ?? document.querySelector("[aria-live]");
    expect(live?.getAttribute("aria-live")).toMatch(/polite|assertive/);
    await until(() => gone("toast"), 3000);
  });

  it("keeps the dismiss button out of the tab order until the stack expands (no aria-hidden focus)", async () => {
    const root = await render(
      <ToastProvider timeout={0}>
        <ToastDemo />
        <Toaster />
      </ToastProvider>,
    );
    await userEvent.click(byTestId("open", root));
    const toast = await until(() => settled("toast"));
    await userEvent.hover(byTestId("open", root));
    const close = toast.querySelector<HTMLElement>('[aria-label="Dismiss"]') as HTMLElement;
    await until(() => close.getAttribute("aria-hidden") === "true");
    expect(close.tabIndex).toBe(-1);
    // Tab from the page reaches the toast (it expands the stack), then its dismiss button.
    byTestId("open", root).focus();
    await userEvent.tab();
    expect(document.activeElement).toBe(toast);
    await until(() => close.getAttribute("aria-hidden") === "false");
    expect(close.tabIndex).toBe(0);
    await userEvent.tab();
    expect(document.activeElement).toBe(close);
  });

  it("closes from its labelled dismiss button", async () => {
    const root = await render(
      <ToastProvider timeout={0}>
        <ToastDemo />
        <Toaster />
      </ToastProvider>,
    );
    await userEvent.click(byTestId("open", root));
    const toast = await until(() => settled("toast"));
    const close = toast.querySelector<HTMLElement>('[aria-label="Dismiss"]');
    expect(close).not.toBeNull();
    await userEvent.click(close as HTMLElement);
    await until(() => gone("toast"));
  });
});

describe("nested brand scopes reach every overlay (portal hosts)", () => {
  for (const mode of ["light", "dark"] as const) {
    it(`popups opened inside a pine scope use pine's tokens on a lagoon page (${mode})`, async () => {
      resetPage("lagoon", mode);
      html.setAttribute("data-motion", "reduced");
      for (const overlay of OVERLAYS) {
        const root = await render(<BrandScope preset="pine">{overlay.ui()}</BrandScope>);
        const el = await open(overlay.slot, root);
        expect(token(el, "--primary"), overlay.name).toBe(tokens("pine", mode)["--primary"]);
        expect(token(el, "--primary"), overlay.name).not.toBe(tokens("lagoon", mode)["--primary"]);
        expect(el.closest("[data-portal-host]")?.getAttribute("data-preset"), overlay.name).toBe(
          "pine",
        );
        await cleanup();
        expect(document.querySelector("[data-portal-host]"), overlay.name).toBeNull();
      }
    });
  }

  it("keeps the toast in the scope too", async () => {
    const root = await render(
      <BrandScope preset="pine">
        <ToastProvider timeout={0}>
          <ToastDemo />
          <Toaster />
        </ToastProvider>
      </BrandScope>,
    );
    await userEvent.click(byTestId("open", root));
    const toast = await until(() => settled("toast"));
    expect(token(toast, "--primary")).toBe(tokens("pine", "light")["--primary"]);
  });
});

describe("motion", () => {
  it("opens popups on the snappy spring and dialogs on the soft spring; reduced motion collapses both", async () => {
    html.setAttribute("data-motion", "full");
    const root = await render(
      <div>
        <PopoverDemo />
      </div>,
    );
    const pop = await open("popover-content", root);
    expect(style(pop).transitionTimingFunction).toMatch(/^linear\(0 0%, 0\.063 /);
    expect(style(pop).transitionDuration).toMatch(/0\.465s/);
    await cleanup();
    const dlg = await render(<DialogDemo />);
    const dialog = await open("dialog-content", dlg);
    expect(style(dialog).transitionTimingFunction).toMatch(/^linear\(0 0%, 0\.066 /);
    html.setAttribute("data-motion", "reduced");
    expect(style(dialog).transitionDuration).toMatch(/^0\.001s/);
  });
});

describe("axe: every open overlay in every preset × mode", () => {
  for (const mode of ["light", "dark"] as const) {
    it(`0 serious or critical issues (${mode})`, async () => {
      const found: string[] = [];
      for (const overlay of OVERLAYS) {
        resetPage("lagoon", mode);
        html.setAttribute("data-motion", "reduced");
        const root = await render(overlay.ui());
        const el = await open(overlay.slot, root);
        for (const preset of PRESET_KEYS) {
          html.setAttribute("data-preset", preset);
          for (const v of await seriousAxe(el))
            found.push(`${overlay.name} ${preset}/${mode}: ${v.id} ${v.targets.join(" | ")}`);
        }
        await cleanup();
      }
      const toastRoot = await render(
        <ToastProvider timeout={0}>
          <ToastDemo type="success" />
          <Toaster />
        </ToastProvider>,
      );
      await userEvent.click(byTestId("open", toastRoot));
      const toast = await until(() => settled("toast"));
      for (const preset of PRESET_KEYS) {
        html.setAttribute("data-preset", preset);
        for (const v of await seriousAxe(toast))
          found.push(`toast ${preset}/${mode}: ${v.id} ${v.targets.join(" | ")}`);
      }
      expect(found).toEqual([]);
    });
  }
});
