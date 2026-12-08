import { contrastRatio } from "@orvix-ai-crm/core";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { Button, IconButton } from "../components/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../components/card";
import { Checkbox } from "../components/checkbox";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
  Input,
  Textarea,
} from "../components/field";
import { Kbd, KbdGroup } from "../components/kbd";
import { Radio, RadioGroup } from "../components/radio";
import { Segmented } from "../components/segmented";
import { Select, SelectTrigger, SelectValue } from "../components/select";
import { Separator } from "../components/separator";
import { Skeleton } from "../components/skeleton";
import { StatusBadge } from "../components/status";
import { Switch } from "../components/switch";
import { Tabs, TabsList, TabsPanel, TabsTab } from "../components/tabs";
import { ThemeSwitch } from "../components/theme-switch";
import { glowViolations } from "../lib/glow";
import {
  byTestId,
  cleanup,
  emulate,
  emulateTouch,
  hexOf,
  hitsCircle,
  html,
  installThemes,
  PRESET_KEYS,
  render,
  resetPage,
  seriousAxe,
  style,
  token,
} from "../test/harness";

/**
 * 1.5b static primitives in a real browser (ADR-0016 §4): states and forced states, keyboard,
 * focus rings, target sizes (24 px; 44 px on touch), forced colours, the glow budget, and axe with
 * 0 serious or critical issues in every preset × mode.
 */

beforeAll(installThemes);
beforeEach(() => resetPage());
afterEach(cleanup);

const noop = () => {};

/** Every static primitive and state, as on the preview page. */
function KitchenSink() {
  return (
    <main className="grid gap-6 bg-canvas p-6">
      <h1>Primitives</h1>
      <div className="flex flex-wrap items-center gap-3">
        <Button glow>Book a showing</Button>
        <Button variant="smoked">Smoked</Button>
        <Button variant="ghost">Ghost</Button>
        <Button variant="link">Link</Button>
        <Button variant="danger">Delete</Button>
        <Button loading>Booking…</Button>
        <Button disabled>Disabled</Button>
        <Button size="sm">Small</Button>
        <Button size="lg" variant="smoked">
          Large
        </Button>
        <IconButton label="Close">×</IconButton>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge tone="success">Booked</StatusBadge>
        <StatusBadge tone="danger">Slot taken</StatusBadge>
        <StatusBadge tone="warning">Pending</StatusBadge>
        <StatusBadge tone="replay">Replay</StatusBadge>
        <StatusBadge tone="demo">Demo</StatusBadge>
        <StatusBadge tone="live">Live</StatusBadge>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Card title</CardTitle>
          <CardDescription>Secondary text on a card.</CardDescription>
        </CardHeader>
        <CardContent>
          <Field>
            <FieldLabel>Full name</FieldLabel>
            <Input placeholder="Maya Chen" />
            <FieldDescription>As it appears on the lease.</FieldDescription>
          </Field>
          <Field invalid>
            <FieldLabel>Email</FieldLabel>
            <Input defaultValue="maya@" />
            <FieldError>Enter a full email address.</FieldError>
          </Field>
          <Field disabled>
            <FieldLabel>Reference</FieldLabel>
            <Input defaultValue="CR-12AB34" />
          </Field>
          <Field>
            <FieldLabel>Notes</FieldLabel>
            <Textarea placeholder="Anything we should know" />
          </Field>
        </CardContent>
      </Card>
      <div className="grid gap-3">
        {/* biome-ignore lint/a11y/noLabelWithoutControl: Base UI's checkbox is the label's control. */}
        <label className="flex items-center gap-2 text-ui">
          <Checkbox defaultChecked /> Email me updates
        </label>
        {/* biome-ignore lint/a11y/noLabelWithoutControl: as above. */}
        <label className="flex items-center gap-2 text-ui">
          <Checkbox indeterminate /> Some selected
        </label>
        {/* biome-ignore lint/a11y/noLabelWithoutControl: as above. */}
        <label className="flex items-center gap-2 text-ui">
          <Checkbox disabled /> Unavailable
        </label>
        {/* biome-ignore lint/a11y/noLabelWithoutControl: as above. */}
        <label className="flex items-center gap-2 text-ui">
          <Switch defaultChecked /> Notifications
        </label>
        <RadioGroup aria-label="Looking to" defaultValue="buy">
          {/* biome-ignore lint/a11y/noLabelWithoutControl: Base UI's radio is the label's control. */}
          <label className="flex items-center gap-2 text-ui">
            <Radio value="buy" /> Buy
          </label>
          {/* biome-ignore lint/a11y/noLabelWithoutControl: as above. */}
          <label className="flex items-center gap-2 text-ui">
            <Radio value="rent" /> Rent
          </label>
        </RadioGroup>
      </div>
      <Select defaultValue="maya" items={{ maya: "Maya Chen", daniel: "Daniel Ortiz" }}>
        <SelectTrigger aria-label="Agent" className="w-56">
          <SelectValue />
        </SelectTrigger>
      </Select>
      <Segmented
        label="View"
        value="board"
        onValueChange={noop}
        options={[
          { value: "board", label: "Board" },
          { value: "table", label: "Table" },
        ]}
      />
      <Tabs defaultValue="overview">
        <TabsList aria-label="Lead">
          <TabsTab value="overview">Overview</TabsTab>
          <TabsTab value="transcript">Transcript</TabsTab>
        </TabsList>
        <TabsPanel value="overview">Overview panel</TabsPanel>
        <TabsPanel value="transcript">Transcript panel</TabsPanel>
      </Tabs>
      <div className="flex items-center gap-3">
        <ThemeSwitch />
        <KbdGroup>
          <Kbd>Ctrl</Kbd>
          <Kbd>K</Kbd>
        </KbdGroup>
        <Separator orientation="vertical" className="h-6" />
        <Skeleton className="h-4 w-32" />
      </div>
    </main>
  );
}

describe("axe: every primitive in every preset × mode", () => {
  for (const mode of ["light", "dark"] as const) {
    it(`0 serious or critical issues in ${mode} mode across ${PRESET_KEYS.length} presets`, async () => {
      resetPage("lagoon", mode);
      const root = await render(<KitchenSink />);
      const found: string[] = [];
      for (const preset of PRESET_KEYS) {
        html.setAttribute("data-preset", preset);
        for (const v of await seriousAxe(root))
          found.push(`${preset}/${mode}: ${v.id} ${v.targets.join(" | ")}`);
      }
      expect(found).toEqual([]);
    });
  }
});

describe("Button", () => {
  it("paints the primary capsule from the scope's gloss stops and label colour", async () => {
    const root = await render(<Button data-testid="b">Book</Button>);
    const b = byTestId("b", root);
    const hi = token(b, "--primary-hi");
    expect(style(b).backgroundImage).toMatch(/^linear-gradient/);
    expect(style(b).backgroundImage).toContain(rgbOf(hi));
    expect(hexOf(style(b).color)).toBe(token(b, "--primary-foreground"));
    expect(style(b).borderTopLeftRadius).toBe("999px");
  });

  it("activates with Enter and Space, but not while disabled or loading", async () => {
    const onClick = vi.fn();
    const root = await render(
      <div>
        <Button data-testid="a" onClick={onClick}>
          Go
        </Button>
        <Button data-testid="d" disabled onClick={onClick}>
          Off
        </Button>
        <Button data-testid="l" loading onClick={onClick}>
          Saving
        </Button>
      </div>,
    );
    byTestId("a", root).focus();
    await userEvent.keyboard("{Enter}");
    await userEvent.keyboard(" ");
    expect(onClick).toHaveBeenCalledTimes(2);
    await userEvent.click(byTestId("l", root), { force: true });
    await userEvent.click(byTestId("d", root), { force: true });
    expect(onClick).toHaveBeenCalledTimes(2);
  });

  it("keeps a loading button focusable and busy; skips a disabled one in the tab order", async () => {
    const root = await render(
      <div>
        <Button data-testid="first">First</Button>
        <Button data-testid="off" disabled>
          Off
        </Button>
        <Button data-testid="busy" loading>
          Saving
        </Button>
      </div>,
    );
    const busy = byTestId("busy", root);
    expect(busy.getAttribute("aria-busy")).toBe("true");
    expect(style(busy).opacity).toBe("1");
    expect(style(byTestId("off", root)).opacity).toBe("0.5");
    expect(busy.querySelector("svg.animate-spin")).not.toBeNull();
    byTestId("first", root).focus();
    await userEvent.tab();
    expect(document.activeElement).toBe(busy);
  });

  it("gives icon-only buttons their label as the accessible name", async () => {
    const root = await render(<IconButton data-testid="i" label="Close panel" />);
    expect(byTestId("i", root).getAttribute("aria-label")).toBe("Close panel");
  });
});

describe("forced states (data-force-state, owner 1.5b)", () => {
  it("renders the real hover style statically", async () => {
    const root = await render(
      <div className="flex flex-wrap gap-4 p-4">
        <Button data-testid="real">Primary</Button>
        <Button data-testid="forced" data-force-state="hover">
          Primary
        </Button>
        <Button data-testid="real-ghost" variant="ghost">
          Ghost
        </Button>
        <Button data-testid="forced-ghost" variant="ghost" data-force-state="hover">
          Ghost
        </Button>
        <Button data-testid="real-smoked" variant="smoked">
          Smoked
        </Button>
        <Button data-testid="forced-smoked" variant="smoked" data-force-state="hover">
          Smoked
        </Button>
        <p data-testid="park" className="p-4">
          Pointer parking
        </p>
      </div>,
    );
    // Park the pointer away from the buttons (earlier tests leave it wherever they clicked).
    await userEvent.hover(byTestId("park", root));
    const pairs = [
      ["real", "forced", "backgroundImage"],
      ["real-ghost", "forced-ghost", "backgroundColor"],
      ["real-smoked", "forced-smoked", "backgroundImage"],
    ] as const;
    for (const [real, forced, prop] of pairs) {
      const before = style(byTestId(real, root))[prop];
      expect(style(byTestId(forced, root))[prop]).not.toBe(before);
      await userEvent.hover(byTestId(real, root));
      await waitTransitions(byTestId(real, root));
      expect(style(byTestId(real, root))[prop]).toBe(style(byTestId(forced, root))[prop]);
      await userEvent.unhover(byTestId(real, root));
    }
  });

  it("renders the keyboard focus ring statically", async () => {
    const root = await render(
      <Button data-testid="f" variant="ghost" data-force-state="focus">
        Focus
      </Button>,
    );
    const f = byTestId("f", root);
    expect(style(f).outlineStyle).toBe("solid");
    expect(style(f).outlineWidth).toBe("2px");
    expect(hexOf(style(f).outlineColor)).toBe(token(f, "--ring"));
  });
});

describe("focus rings on every interactive primitive (U1)", () => {
  for (const [preset, mode] of [
    ["lagoon", "light"],
    ["lagoon", "dark"],
    ["pine", "light"],
    ["pine", "dark"],
  ] as const) {
    it(`draws a 2 px outline at ≥ 3:1 for each Tab stop (${preset}, ${mode})`, async () => {
      resetPage(preset, mode);
      const root = await render(<KitchenSink />);
      const start = document.createElement("button");
      start.textContent = "start";
      root.prepend(start);
      start.focus();
      const canvas = token(root, "--canvas");
      const seen: string[] = [];
      for (let i = 0; i < 40; i++) {
        await userEvent.tab();
        const el = document.activeElement as HTMLElement | null;
        if (!el || el === document.body || !root.contains(el)) break;
        const s = style(el);
        const label =
          el.getAttribute("aria-label") ?? el.textContent?.trim().slice(0, 16) ?? el.tagName;
        seen.push(label);
        expect(s.outlineStyle, label).toBe("solid");
        expect(Number.parseFloat(s.outlineWidth), label).toBeGreaterThanOrEqual(2);
        expect(contrastRatio(hexOf(s.outlineColor), canvas), label).toBeGreaterThanOrEqual(3);
      }
      expect(seen.length).toBeGreaterThan(15);
    });
  }
});

/** One of each interactive primitive, in compact density (the smallest sizes). */
function Targets() {
  return (
    <div className="flex flex-wrap items-center gap-6 p-8" data-density="compact">
      <Button data-testid="t-sm" size="sm">
        S
      </Button>
      <Button data-testid="t-md">Medium</Button>
      <IconButton data-testid="t-icon" label="Close">
        ×
      </IconButton>
      <Button data-testid="t-link" variant="link">
        Link
      </Button>
      <Checkbox data-testid="t-checkbox" aria-label="Check" />
      <RadioGroup aria-label="Pick" defaultValue="a">
        <Radio data-testid="t-radio" value="a" aria-label="A" />
      </RadioGroup>
      <Switch data-testid="t-switch" aria-label="Toggle" />
      <ThemeSwitch />
      <Input data-testid="t-input" aria-label="Name" className="w-40" />
      <Segmented
        label="Size"
        value="s"
        onValueChange={noop}
        size="sm"
        options={[
          { value: "s", label: "S" },
          { value: "m", label: "M" },
        ]}
      />
      <Tabs defaultValue="a">
        <TabsList aria-label="T">
          <TabsTab value="a">A</TabsTab>
        </TabsList>
      </Tabs>
    </div>
  );
}

describe("target sizes (WCAG 2.5.8: 24 px; 44 px on touch)", () => {
  const targets = (root: HTMLElement) => [
    ...root.querySelectorAll<HTMLElement>(
      '[data-testid^="t-"], [data-slot="theme-switch"], [data-slot="segmented-item"], [data-slot="tabs-tab"]',
    ),
  ];

  it("every target contains a 24 px circle, even in compact density", async () => {
    const root = await render(<Targets />);
    const small = targets(root).filter((el) => !hitsCircle(el, 24));
    expect(small.map((el) => el.dataset.testid ?? el.dataset.slot)).toEqual([]);
    expect(targets(root).length).toBe(12);
  });

  it("every target contains a 44 px circle on a coarse pointer", async () => {
    await emulateTouch(true);
    expect(matchMedia("(pointer: coarse)").matches).toBe(true);
    const root = await render(<Targets />);
    const small = targets(root).filter((el) => !hitsCircle(el, 44));
    expect(small.map((el) => el.dataset.testid ?? el.dataset.slot)).toEqual([]);
  });
});

describe("fields", () => {
  it("wires label, help and error to the control; invalid shows the error in danger text", async () => {
    const root = await render(
      <div>
        <Field invalid>
          <FieldLabel>Email</FieldLabel>
          <Input data-testid="email" defaultValue="maya@" />
          <FieldDescription>We only use it for this booking.</FieldDescription>
          <FieldError>Enter a full email address.</FieldError>
        </Field>
        <Field disabled>
          <FieldLabel>Reference</FieldLabel>
          <Input data-testid="ref" defaultValue="x" />
        </Field>
      </div>,
    );
    const email = byTestId("email", root);
    expect(email.getAttribute("aria-invalid")).toBe("true");
    const described = (email.getAttribute("aria-describedby") ?? "").split(/\s+/);
    const texts = described.map((id) => document.getElementById(id)?.textContent);
    expect(texts).toEqual(
      expect.arrayContaining(["We only use it for this booking.", "Enter a full email address."]),
    );
    const label = root.querySelector("label");
    expect(label?.htmlFor).toBe(email.id);
    const error = [...root.querySelectorAll('[data-slot="field-error"]')][0] as HTMLElement;
    expect(hexOf(style(error).color)).toBe(token(error, "--danger-text"));
    expect(hexOf(style(email).borderTopColor)).toBe(token(email, "--danger-text"));
    expect((byTestId("ref", root) as HTMLInputElement).disabled).toBe(true);
  });
});

describe("status capsules", () => {
  it("keeps white labels ≥ 4.5:1 on the base colour, and the Demo chip dashed", async () => {
    const root = await render(
      <div>
        {(["success", "danger", "warning", "replay"] as const).map((tone) => (
          <StatusBadge key={tone} data-testid={tone} tone={tone}>
            {tone}
          </StatusBadge>
        ))}
        <StatusBadge data-testid="demo" tone="demo">
          Demo
        </StatusBadge>
      </div>,
    );
    for (const tone of ["success", "danger", "warning", "replay"]) {
      const el = byTestId(tone, root);
      expect(
        contrastRatio(hexOf(style(el).color), hexOf(style(el).backgroundColor)),
      ).toBeGreaterThanOrEqual(4.5);
    }
    expect(style(byTestId("demo", root)).borderTopStyle).toBe("dashed");
  });
});

describe("forced colours", () => {
  it("swaps gloss for system colours and keeps checked state visible", async () => {
    await emulate([{ name: "forced-colors", value: "active" }]);
    const root = await render(
      <div>
        <Button data-testid="b">Book</Button>
        <Checkbox data-testid="c" defaultChecked aria-label="Checked" />
      </div>,
    );
    const b = byTestId("b", root);
    expect(style(b).backgroundImage).toBe("none");
    expect(style(b).borderTopStyle).toBe("solid");
    const c = byTestId("c", root);
    expect(style(c).backgroundColor).not.toBe(style(root).backgroundColor);
  });
});

describe("glow budget (design-system §9)", () => {
  it("is opt-in and only on an enabled primary capsule", async () => {
    const root = await render(
      <div>
        <Button data-testid="p" glow>
          A
        </Button>
        <Button data-testid="s" variant="smoked" glow>
          B
        </Button>
        <Button data-testid="d" glow disabled>
          C
        </Button>
        <Button data-testid="n">D</Button>
      </div>,
    );
    expect(byTestId("p", root).hasAttribute("data-glow")).toBe(true);
    for (const id of ["s", "d", "n"])
      expect(byTestId(id, root).hasAttribute("data-glow")).toBe(false);
    expect(style(byTestId("p", root)).boxShadow).toMatch(/0px 12px 28px -6px/);
  });

  it("scales the underglow with --glow (off at 0)", async () => {
    html.style.setProperty("--glow", "0");
    const root = await render(
      <Button data-testid="p" glow>
        A
      </Button>,
    );
    expect(style(byTestId("p", root)).boxShadow).toMatch(/\/ 0\)|, 0\)/);
  });

  it("warns in development when a view has two glowing actions, once", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await render(
      <div>
        <Button glow>One</Button>
        <Button glow>Two</Button>
      </div>,
    );
    await Promise.resolve();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).toMatch(/Glow budget: 2 glowing actions in one view/);
    expect(glowViolations().map((v) => v.count)).toEqual([2]);
    warn.mockRestore();
  });

  it("counts each data-view separately (a dialog or sheet is its own view)", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await render(
      <div>
        <section data-view="">
          <Button glow>Page action</Button>
        </section>
        <section data-view="">
          <Button glow>Dialog action</Button>
        </section>
      </div>,
    );
    await Promise.resolve();
    expect(warn).not.toHaveBeenCalled();
    expect(glowViolations()).toEqual([]);
    warn.mockRestore();
  });
});

/** "#04746e" → "rgb(4, 116, 110)" (computed gradients use rgb()). */
function rgbOf(hex: string): string {
  const n = Number.parseInt(hex.slice(1), 16);
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`;
}

async function waitTransitions(el: Element): Promise<void> {
  await Promise.all(
    el.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => undefined)),
  );
}
