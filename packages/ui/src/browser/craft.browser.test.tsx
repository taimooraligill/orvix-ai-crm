import { useState } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { APPEARANCE_STORAGE_KEY } from "../appearance/preferences";
import { AmbientLight } from "../components/ambient-light";
import { Avatar } from "../components/avatar";
import { Logo } from "../components/logo";
import { Segmented } from "../components/segmented";
import { Skeleton } from "../components/skeleton";
import { Switch } from "../components/switch";
import { Tabs, TabsList, TabsPanel, TabsTab } from "../components/tabs";
import { ThemeSwitch } from "../components/theme-switch";
import { BrandScope } from "../lib/scope";
import {
  byTestId,
  cleanup,
  hexOf,
  html,
  installThemes,
  loadAppFont,
  nextFrame,
  render,
  resetPage,
  settle,
  style,
  token,
  tokens,
  until,
} from "../test/harness";

/**
 * 1.5b craft layer in a real browser: the Spotlight beam and the sliding glass lens follow the
 * active item in LTR and RTL, keyboard operation, programmatic sync without callbacks, the Solar /
 * Lunar switch, monogram avatars, the logo, the skeleton and ambient light.
 */

beforeAll(installThemes);
beforeAll(loadAppFont);
beforeEach(() => resetPage());
afterEach(cleanup);

const near = (a: number, b: number, tolerance = 1) => Math.abs(a - b) <= tolerance;

function TabsDemo() {
  return (
    <Tabs defaultValue="overview" className="w-[28rem]">
      <TabsList aria-label="Lead">
        <TabsTab value="overview">Overview</TabsTab>
        <TabsTab value="qualification">Qualification</TabsTab>
        <TabsTab value="transcript">Transcript</TabsTab>
      </TabsList>
      <TabsPanel value="overview">Overview panel</TabsPanel>
      <TabsPanel value="qualification">Qualification panel</TabsPanel>
      <TabsPanel value="transcript">Transcript panel</TabsPanel>
    </Tabs>
  );
}

const beam = (root: ParentNode) => root.querySelector('[data-slot="tabs-beam"]') as HTMLElement;
const activeTab = (root: ParentNode) =>
  root.querySelector('[role="tab"][aria-selected="true"]') as HTMLElement;

describe("Spotlight tabs", () => {
  for (const dir of ["ltr", "rtl"] as const) {
    it(`puts the beam on the active tab and springs it with the arrow keys (${dir})`, async () => {
      const root = await render(
        <BrandScope preset="lagoon" dir={dir}>
          <TabsDemo />
        </BrandScope>,
      );
      await settle(root);
      const check = async () => {
        await until(() => beam(root).style.getPropertyValue("--active-tab-width"));
        await settle(beam(root));
        const b = beam(root).getBoundingClientRect();
        const t = activeTab(root).getBoundingClientRect();
        expect(
          near(b.left, t.left) && near(b.width, t.width),
          `${dir} beam ${b.left}/${b.width} tab ${t.left}/${t.width}`,
        ).toBe(true);
      };
      await check();
      activeTab(root).focus();
      await userEvent.keyboard(dir === "ltr" ? "{ArrowRight}" : "{ArrowLeft}");
      expect(activeTab(root).textContent).toBe("Qualification");
      expect(root.querySelector('[role="tabpanel"]:not([hidden])')?.textContent).toBe(
        "Qualification panel",
      );
      await check();
    });
  }

  it("draws the bar in the link colour and scales the cone with the ambient setting", async () => {
    html.style.setProperty("--glow", "0.5");
    const root = await render(<TabsDemo />);
    const b = beam(root);
    expect(hexOf(getComputedStyle(b, "::before").backgroundColor)).toBe(token(b, "--link"));
    expect(Number(getComputedStyle(b, "::after").opacity)).toBeCloseTo(0.35 + 0.65 * 0.5, 2);
    expect(style(b).transitionTimingFunction).toMatch(/^linear\(0 0%, 0\.063 /);
  });
});

function SegmentedDemo({ onChange }: { onChange?: (v: string) => void }) {
  const [value, setValue] = useState("board");
  return (
    <div>
      <Segmented
        label="View"
        value={value}
        onValueChange={(v) => {
          setValue(v);
          onChange?.(v);
        }}
        options={[
          { value: "board", label: "Board" },
          { value: "table", label: "Table" },
          { value: "calendar", label: "Calendar" },
        ]}
      />
      <button type="button" data-testid="sync" onClick={() => setValue("calendar")}>
        Sync
      </button>
    </div>
  );
}

const lens = (root: ParentNode) =>
  root.querySelector('[data-slot="segmented-lens"]') as HTMLElement;
const checked = (root: ParentNode) =>
  root.querySelector('[role="radio"][aria-checked="true"]') as HTMLElement;

describe("sliding glass switcher", () => {
  for (const dir of ["ltr", "rtl"] as const) {
    it(`keeps the lens on the chosen item, with one tab stop and arrow keys (${dir})`, async () => {
      const onChange = vi.fn();
      const root = await render(
        <BrandScope preset="lagoon" dir={dir}>
          <SegmentedDemo onChange={onChange} />
        </BrandScope>,
      );
      const check = async () => {
        await nextFrame();
        await settle(lens(root));
        const l = lens(root).getBoundingClientRect();
        const c = checked(root).getBoundingClientRect();
        expect(
          near(l.left, c.left) && near(l.width, c.width),
          `${dir} lens ${l.left}/${l.width} item ${c.left}/${c.width}`,
        ).toBe(true);
      };
      expect(root.querySelector('[role="radiogroup"]')?.getAttribute("aria-label")).toBe("View");
      await check();
      const radios = [...root.querySelectorAll<HTMLElement>('[role="radio"]')];
      expect(radios.filter((r) => r.tabIndex === 0)).toHaveLength(1);
      checked(root).focus();
      await userEvent.keyboard(dir === "ltr" ? "{ArrowRight}" : "{ArrowLeft}");
      expect(checked(root).textContent).toBe("Table");
      expect(onChange).toHaveBeenCalledWith("table");
      await check();
    });
  }

  it("follows a programmatic value without calling onValueChange", async () => {
    const onChange = vi.fn();
    const root = await render(<SegmentedDemo onChange={onChange} />);
    await userEvent.click(byTestId("sync", root));
    expect(checked(root).textContent).toBe("Calendar");
    await nextFrame();
    await settle(lens(root));
    expect(
      near(lens(root).getBoundingClientRect().left, checked(root).getBoundingClientRect().left),
    ).toBe(true);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("springs the lens with --spring only after the first placement", async () => {
    const root = await render(<SegmentedDemo />);
    await until(() => lens(root).className.includes("ease-spring"));
    expect(style(lens(root)).transitionTimingFunction).toMatch(/^linear\(0 0%, 0\.063 /);
  });
});

describe("switch", () => {
  for (const dir of ["ltr", "rtl"] as const) {
    it(`moves the knob to the inline end when on (${dir})`, async () => {
      const root = await render(
        <BrandScope preset="lagoon" dir={dir}>
          <Switch data-testid="s" aria-label="Notifications" />
        </BrandScope>,
      );
      const s = byTestId("s", root);
      const knob = s.firstElementChild as HTMLElement;
      const before = knob.getBoundingClientRect().left;
      await userEvent.click(s);
      expect(s.getAttribute("aria-checked")).toBe("true");
      await settle(knob);
      const after = knob.getBoundingClientRect().left;
      expect(dir === "ltr" ? after > before + 10 : after < before - 10).toBe(true);
    });
  }
});

describe("Solar / Lunar theme switch", () => {
  it("follows the painted mode and stores an explicit choice when switched", async () => {
    const root = await render(<ThemeSwitch />);
    const sw = root.querySelector('[role="switch"]') as HTMLElement;
    expect(sw.getAttribute("aria-label")).toBe("Dark mode");
    expect(sw.getAttribute("aria-checked")).toBe("false");
    await userEvent.click(sw);
    await until(() => html.getAttribute("data-mode") === "dark");
    expect(sw.getAttribute("aria-checked")).toBe("true");
    expect(JSON.parse(localStorage.getItem(APPEARANCE_STORAGE_KEY) ?? "{}").mode).toBe("dark");
    html.setAttribute("data-mode", "light");
    await until(() => sw.getAttribute("aria-checked") === "false");
  });

  it("slides the knob to the inline end and fades the stars in for dark", async () => {
    const root = await render(<ThemeSwitch checked onCheckedChange={() => {}} />);
    const sw = root.querySelector('[role="switch"]') as HTMLElement;
    const knob = sw.querySelector(".theme-switch-knob") as HTMLElement;
    await settle(sw);
    const s = sw.getBoundingClientRect();
    const k = knob.getBoundingClientRect();
    expect(near(s.right - k.right, 4, 1.5)).toBe(true);
    expect(Number(style(sw.querySelector(".theme-switch-stars") as Element).opacity)).toBeCloseTo(
      0.9,
      2,
    );
    expect(style(knob).transitionTimingFunction).toMatch(/^linear\(0 0%, 0\.066 /);
  });
});

describe("prerendered markup before hydration (ADR-0017 'Revision 1.7')", () => {
  /** Server markup in the page, as a prerendered document has it (no React attached). */
  function serverRender(markup: string): HTMLElement {
    const host = document.createElement("div");
    host.innerHTML = markup;
    document.body.append(host);
    return host;
  }
  const knobAtEnd = (sw: Element) => {
    const s = sw.getBoundingClientRect();
    const k = (sw.querySelector(".theme-switch-knob") as Element).getBoundingClientRect();
    return near(s.right - k.right, 4, 1.5);
  };

  it("an uncontrolled theme switch follows <html data-mode>, whatever the server assumed", async () => {
    const host = serverRender(renderToString(<ThemeSwitch />));
    const sw = host.querySelector('[role="switch"]') as HTMLElement;
    // The server snapshot is the HTML default (dark), so the markup says checked.
    expect(sw.hasAttribute("data-checked")).toBe(true);
    expect(sw.hasAttribute("data-follow-mode")).toBe(true);
    html.setAttribute("data-mode", "light");
    await settle(sw);
    expect(knobAtEnd(sw)).toBe(false);
    html.setAttribute("data-mode", "dark");
    await settle(sw);
    expect(knobAtEnd(sw)).toBe(true);
    host.remove();
  });

  it("a pending choice wins over the painted mode until it lands", async () => {
    const host = serverRender(renderToString(<ThemeSwitch />));
    const sw = host.querySelector('[role="switch"]') as HTMLElement;
    html.setAttribute("data-mode", "light");
    sw.setAttribute("data-pending", "dark");
    await settle(sw);
    expect(knobAtEnd(sw)).toBe(true);
    host.remove();
  });

  it("a controlled switch keeps following its own checked state", async () => {
    const host = serverRender(renderToString(<ThemeSwitch checked onCheckedChange={() => {}} />));
    const sw = host.querySelector('[role="switch"]') as HTMLElement;
    expect(sw.hasAttribute("data-follow-mode")).toBe(false);
    html.setAttribute("data-mode", "light");
    await settle(sw);
    expect(knobAtEnd(sw)).toBe(true);
    host.remove();
  });

  it("the sliding glass switcher shows its choice before the lens is measured", async () => {
    const host = serverRender(
      renderToString(
        <Segmented
          label="View"
          value="b"
          onValueChange={() => {}}
          options={[
            { value: "a", label: "Board" },
            { value: "b", label: "Table" },
          ]}
        />,
      ),
    );
    expect(host.querySelector('[data-slot="segmented-lens"]')).toBeNull();
    const [a, b] = [...host.querySelectorAll('[data-slot="segmented-item"]')] as HTMLElement[];
    expect(style(b as Element).backgroundColor).not.toBe("rgba(0, 0, 0, 0)");
    expect(style(b as Element).boxShadow).not.toBe("none");
    expect(style(a as Element).backgroundColor).toBe("rgba(0, 0, 0, 0)");
    host.remove();
  });
});

describe("monogram avatar", () => {
  it("shows initials on the brand's step-9 disc and re-themes with a nested scope", async () => {
    const root = await render(
      <div>
        <Avatar name="Maya Chen" />
        <BrandScope preset="pine">
          <Avatar name="Maya Chen" />
        </BrandScope>
        <Avatar name="Daniel Ortiz" label="Daniel Ortiz" />
      </div>,
    );
    const [outer, inner, labelled] = [
      ...root.querySelectorAll<HTMLElement>('[data-slot="avatar"]'),
    ];
    expect(outer?.textContent).toBe("MC");
    expect(outer?.getAttribute("aria-hidden")).toBe("true");
    const tone = outer?.dataset.tone as string;
    expect(hexOf(style(outer as Element).backgroundColor)).toBe(
      tokens("lagoon", "light")[`--${tone}-9`],
    );
    expect(hexOf(style(inner as Element).backgroundColor)).toBe(
      tokens("pine", "light")[`--${tone}-9`],
    );
    expect(labelled?.getAttribute("role")).toBe("img");
    expect(labelled?.getAttribute("aria-label")).toBe("Daniel Ortiz");
  });
});

describe("logo", () => {
  const brand = {
    name: "Example Co",
    mark: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="currentColor"/></svg>',
    tile: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect width="24" height="24" rx="7" fill="var(--primary)"/></svg>',
    wordmark: { lead: "Example", trail: "Co" },
  };

  it("names the lockup by its wordmark and a standalone mark or tile by the brand name", async () => {
    const root = await render(
      <div>
        <Logo brand={brand} />
        <Logo brand={brand} variant="mark" />
        <Logo brand={brand} variant="tile" size={12} />
      </div>,
    );
    const [lockup, mark, tile] = [...root.querySelectorAll<HTMLElement>('[data-slot="logo"]')];
    expect(lockup?.textContent).toBe("Example Co");
    expect(lockup?.querySelector("svg")?.closest("[aria-hidden]")).not.toBeNull();
    expect(mark?.getAttribute("role")).toBe("img");
    expect(mark?.getAttribute("aria-label")).toBe("Example Co");
    expect(tile?.querySelector("span")?.getBoundingClientRect().width).toBe(16);
  });
});

describe("skeleton and ambient light", () => {
  it("shimmers at full motion and stays static with reduced motion", async () => {
    const root = await render(<Skeleton data-testid="sk" className="h-4 w-40" />);
    const sk = byTestId("sk", root);
    expect(sk.getAttribute("aria-hidden")).toBe("true");
    expect(style(sk).animationName).toBe("orvix-shimmer");
    expect(style(sk).animationDuration).toBe("1.6s");
    html.setAttribute("data-motion", "reduced");
    expect(style(sk).animationDuration).toBe("0.001s");
  });

  it("sets --glow for its subtree and drives the blooms' opacity", async () => {
    const root = await render(<AmbientLight data-testid="a" intensity={0.6} className="h-20" />);
    const a = byTestId("a", root);
    expect(Number(getComputedStyle(a, "::before").opacity)).toBeCloseTo(0.6, 2);
  });
});
