import { contrastRatio } from "@orvix-ai-crm/core";
import { useState } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { Button } from "../components/button";
import { Dock, DockItem, DockList } from "../components/dock";
import { PageHeader } from "../components/page-header";
import { Rail, RailItem, RailSection } from "../components/rail";
import { SidePanel } from "../components/side-panel";
import { SkipLink } from "../components/skip-link";
import { TooltipProvider } from "../components/tooltip";
import { glowViolations } from "../lib/glow";
import {
  byTestId,
  cleanup,
  emulateTouch,
  hexOf,
  hitsCircle,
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
  until,
} from "../test/harness";

/**
 * 1.6 shell primitives in a real browser (ADR-0017): the rail (links through `render`, collapse,
 * tooltips, rings on the sidebar), the mobile dock (44 px targets, the rising bubble), the skip link,
 * the paired side panel (inert when closed, focus in and back, Esc) and the page header; axe 0
 * serious or critical across every preset × mode.
 */

/** The tooltip with these words; the last item's can still be on its way out. */
const tooltip = (words: string) =>
  until(() =>
    [...document.querySelectorAll('[data-slot="tooltip-content"]')].find(
      (tip) => tip.textContent === words,
    ),
  );

beforeAll(installThemes);
beforeAll(loadAppFont);
beforeEach(() => {
  resetPage();
  html.setAttribute("data-motion", "reduced");
});
afterEach(cleanup);

const Icon = () => (
  <svg viewBox="0 0 16 16" className="size-[18px]" aria-hidden="true">
    <circle cx="8" cy="8" r="6" fill="currentColor" />
  </svg>
);

function DemoRail({ collapsed = false }: { collapsed?: boolean }) {
  return (
    <TooltipProvider>
      <Rail label="Workspace" collapsed={collapsed} data-testid="rail">
        <RailItem data-testid="ask" icon={<Icon />} label="Ask the assistant" />
        <nav aria-label="Workspace pages">
          <RailSection label="Main">
            <li>
              <RailItem
                data-testid="pipeline"
                icon={<Icon />}
                label="Pipeline"
                count={24}
                render={<a href="#pipeline" aria-current="page" />}
              />
            </li>
            <li>
              <RailItem
                data-testid="calendar"
                icon={<Icon />}
                label="Calendar"
                render={<a href="#calendar" />}
              />
            </li>
          </RailSection>
        </nav>
      </Rail>
    </TooltipProvider>
  );
}

describe("rail", () => {
  it("renders links through `render`, keeps names, and marks the current page", async () => {
    const root = await render(<DemoRail />);
    const rail = byTestId("rail", root);
    expect(rail.tagName).toBe("ASIDE");
    expect(rail.getAttribute("aria-label")).toBe("Workspace");
    const pipeline = byTestId("pipeline", root);
    expect(pipeline.tagName).toBe("A");
    expect(pipeline.textContent).toContain("Pipeline");
    expect(pipeline.textContent).toContain("24");
    expect(hexOf(style(pipeline).backgroundColor)).toBe(token(pipeline, "--sidebar-active"));
    expect(byTestId("ask", root).tagName).toBe("BUTTON");
    const list = root.querySelector("ul");
    expect(document.getElementById(list?.getAttribute("aria-labelledby") ?? "")?.textContent).toBe(
      "Main",
    );
  });

  it("collapses to 72 px, hides labels visually only, and names items in a tooltip", async () => {
    const root = await render(<DemoRail />);
    expect(byTestId("rail", root).getBoundingClientRect().width).toBeCloseTo(268, 0);
    await cleanup();
    const collapsed = await render(<DemoRail collapsed />);
    const rail = byTestId("rail", collapsed);
    await settle(rail);
    expect(rail.getBoundingClientRect().width).toBeCloseTo(72, 0);
    // Items fit the icon rail (grids sized to long labels once pushed the current pill out).
    const edge = rail.getBoundingClientRect();
    for (const item of rail.querySelectorAll<HTMLElement>('[data-slot="rail-item"]')) {
      const box = item.getBoundingClientRect();
      expect(box.right, item.textContent ?? "").toBeLessThanOrEqual(edge.right - 10);
      expect(box.left, item.textContent ?? "").toBeGreaterThanOrEqual(edge.left + 10);
    }
    const calendar = byTestId("calendar", collapsed);
    const label = [...calendar.querySelectorAll("span")].find((s) => s.textContent === "Calendar");
    expect(label && Number(style(label).opacity)).toBe(0);
    expect(calendar.textContent).toContain("Calendar");
    byTestId("pipeline", collapsed).focus();
    await userEvent.tab();
    expect(document.activeElement).toBe(calendar);
    await tooltip("Calendar");
  });

  it("a count in words (1.9b): read once, as text; the collapsed tooltip repeats it", async () => {
    const counted = (collapsed: boolean) => (
      <TooltipProvider>
        <Rail label="Workspace" collapsed={collapsed} data-testid="rail">
          <nav aria-label="Workspace pages">
            <RailSection label="Main">
              <li>
                <RailItem
                  data-testid="pipeline"
                  icon={<Icon />}
                  label="Pipeline"
                  count="50+"
                  countLabel="50 or more in New inquiry"
                  render={<a href="#pipeline" />}
                />
              </li>
              <li>
                <RailItem
                  data-testid="calendar"
                  icon={<Icon />}
                  label="Calendar"
                  render={<a href="#calendar" />}
                />
              </li>
            </RailSection>
          </nav>
        </Rail>
      </TooltipProvider>
    );
    const root = await render(counted(false));
    const pipeline = byTestId("pipeline", root);
    const badge = pipeline.querySelector<HTMLElement>('[data-slot="rail-count"]');
    expect(badge?.textContent).toBe("50+");
    expect(badge?.getAttribute("aria-hidden")).toBe("true");
    expect(pipeline.querySelector(".sr-only")?.textContent).toBe(", 50 or more in New inquiry");
    await cleanup();
    const collapsed = await render(counted(true));
    await settle(byTestId("rail", collapsed));
    byTestId("calendar", collapsed).focus();
    await userEvent.tab({ shift: true });
    await tooltip("Pipeline · 50+");
  });

  it("shows no tooltip while expanded", async () => {
    const root = await render(<DemoRail />);
    byTestId("ask", root).focus();
    await userEvent.tab();
    await new Promise((r) => setTimeout(r, 300));
    expect(document.querySelector('[data-slot="tooltip-content"]')).toBeNull();
  });

  for (const mode of ["light", "dark"] as const) {
    it(`draws rings at ≥ 3:1 on the sidebar for every preset (${mode})`, async () => {
      const found: string[] = [];
      for (const preset of PRESET_KEYS) {
        resetPage(preset, mode);
        html.setAttribute("data-motion", "reduced");
        const root = await render(<DemoRail />);
        const rail = byTestId("rail", root);
        for (const id of ["ask", "pipeline", "calendar"]) {
          const el = byTestId(id, root);
          el.focus();
          el.setAttribute("data-force-state", "focus");
          const ring = hexOf(style(el).outlineColor);
          expect(style(el).outlineStyle).toBe("solid");
          expect(ring).toBe(token(rail, "--sidebar-ring"));
          // Light rails are opaque; dark ones are glass, whose ring is checked over the brightest
          // bloom by the token gate (ADR-0012 U1).
          if (mode === "light") {
            const ratio = contrastRatio(ring, token(rail, "--sidebar"));
            if (ratio < 3) found.push(`${preset}/${id}: ${ratio.toFixed(2)}`);
          }
        }
        await cleanup();
      }
      expect(found).toEqual([]);
    });
  }
});

function DemoDock() {
  return (
    <Dock label="Primary">
      <DockList>
        <li>
          <DockItem
            data-testid="d-pipeline"
            icon={<Icon />}
            label="Pipeline"
            render={<a href="#p" aria-current="page" />}
          />
        </li>
        <li>
          <DockItem
            data-testid="d-catalog"
            icon={<Icon />}
            label="Properties"
            render={<a href="#c" />}
          />
        </li>
        <li>
          <DockItem data-testid="d-more" icon={<Icon />} label="More" />
        </li>
      </DockList>
    </Dock>
  );
}

describe("dock", () => {
  it("is a labelled nav whose items contain a 44 px circle on touch", async () => {
    await emulateTouch(true);
    const root = await render(<DemoDock />);
    expect(root.querySelector("nav")?.getAttribute("aria-label")).toBe("Primary");
    const items = [...root.querySelectorAll<HTMLElement>('[data-slot="dock-item"]')];
    expect(items.length).toBe(3);
    expect(items.filter((el) => !hitsCircle(el, 44)).map((el) => el.dataset.testid)).toEqual([]);
  });

  it("raises the current item's bubble 20 px and its label 8 px", async () => {
    const root = await render(<DemoDock />);
    const current = byTestId("d-pipeline", root);
    const other = byTestId("d-catalog", root);
    expect(style(current.querySelector(".dock-bubble") as Element).translate).toBe("0px -20px");
    expect(style(current.querySelector(".dock-label") as Element).translate).toBe("0px -8px");
    expect(style(other.querySelector(".dock-bubble") as Element).translate).toBe("none");
  });
});

describe("skip link", () => {
  it("is the first Tab stop, shows on focus and focuses main without a hash change", async () => {
    const root = await render(
      <div>
        <SkipLink />
        <Button>Before main</Button>
        <main id="main" tabIndex={-1}>
          Content
        </main>
      </div>,
    );
    const link = root.querySelector<HTMLElement>('[data-slot="skip-link"]') as HTMLElement;
    const offscreen = link.getBoundingClientRect().bottom;
    expect(offscreen).toBeLessThanOrEqual(0);
    document.body.focus();
    await userEvent.tab();
    expect(document.activeElement).toBe(link);
    await settle(link);
    expect(link.getBoundingClientRect().top).toBeGreaterThanOrEqual(0);
    const hash = location.hash;
    await userEvent.keyboard("{Enter}");
    expect(document.activeElement?.id).toBe("main");
    expect(location.hash).toBe(hash);
  });
});

function DemoPanels({ initiallyOpen = false }: { initiallyOpen?: boolean }) {
  const [open, setOpen] = useState(initiallyOpen);
  return (
    <div className="flex">
      <Button data-testid="opener" onClick={() => setOpen(true)}>
        Appearance
      </Button>
      <main className="flex-1">Board</main>
      <SidePanel
        data-testid="panel"
        open={open}
        onOpenChange={setOpen}
        title="Appearance"
        description="Mode, surfaces and motion"
        closeLabel="Close appearance"
      >
        <Button data-testid="inside" variant="ghost">
          Reset
        </Button>
      </SidePanel>
    </div>
  );
}

describe("side panel", () => {
  it("is inert and 0 px wide when closed, and opens to its width", async () => {
    const root = await render(<DemoPanels />);
    const panel = byTestId("panel", root);
    expect(panel.inert).toBe(true);
    expect(panel.getBoundingClientRect().width).toBe(0);
    await userEvent.click(byTestId("opener", root));
    await until(() => !panel.inert);
    // Wait for the end state, not for animations: under heavy load `settle()` could run before
    // the width transition existed and read 0 (1.7 gotcha; once more in 1.8a, while the gate
    // checker drove Chromium in parallel; 0 of 19 instrumented reruns reproduced it).
    await until(() => Math.abs(panel.getBoundingClientRect().width - 344) < 0.5, 3000).catch(
      () => undefined,
    );
    expect(panel.getBoundingClientRect().width).toBeCloseTo(344, 0);
  });

  it("moves focus to its heading, closes on Esc and returns focus to the opener", async () => {
    const root = await render(<DemoPanels />);
    const opener = byTestId("opener", root);
    opener.focus();
    await userEvent.keyboard("{Enter}");
    const panel = byTestId("panel", root);
    await until(() => panel.contains(document.activeElement));
    expect(document.activeElement?.tagName).toBe("H2");
    expect(document.activeElement?.textContent).toBe("Appearance");
    await userEvent.tab();
    expect(panel.contains(document.activeElement)).toBe(true);
    await userEvent.keyboard("{Escape}");
    await until(() => panel.inert);
    expect(document.activeElement).toBe(opener);
  });

  it("doesn't take focus when it starts open (a deep link)", async () => {
    const before = document.activeElement;
    const root = await render(<DemoPanels initiallyOpen />);
    expect(byTestId("panel", root).inert).toBe(false);
    expect(document.activeElement).toBe(before);
  });

  it("closes from its labelled close button", async () => {
    const root = await render(<DemoPanels initiallyOpen />);
    const close = root.querySelector<HTMLElement>('[aria-label="Close appearance"]');
    await userEvent.click(close as HTMLElement);
    await until(() => byTestId("panel", root).inert);
  });
});

describe("page header", () => {
  it("has one focusable h1, a labelled breadcrumb and the current crumb marked", async () => {
    const root = await render(
      <PageHeader
        title="Pipeline"
        crumbs={[
          <a key="w" href="#w">
            Workspace
          </a>,
          "Pipeline",
        ]}
        description="Every client, from first inquiry to a signed deal."
      />,
    );
    const h1s = root.querySelectorAll("h1");
    expect(h1s.length).toBe(1);
    expect(h1s[0]?.tabIndex).toBe(-1);
    expect(root.querySelector("nav")?.getAttribute("aria-label")).toBe("Breadcrumb");
    expect(root.querySelector('[aria-current="page"]')?.textContent).toBe("Pipeline");
  });
});

function DemoShell() {
  return (
    <div className="flex gap-3 p-3">
      <SkipLink />
      <DemoRail />
      <main id="main" tabIndex={-1} data-view="" className="grid flex-1 gap-4">
        <PageHeader title="Pipeline" crumbs={["Workspace", "Pipeline"]} />
        <Button glow>Add a client</Button>
      </main>
      <SidePanel open onOpenChange={vi.fn()} title="Assistant" side="start" width={384}>
        <p>Bookings always wait for your approval.</p>
      </SidePanel>
      <DemoDock />
    </div>
  );
}

describe("axe and glow: the composed shell in every preset × mode", () => {
  for (const mode of ["light", "dark"] as const) {
    it(`0 serious or critical issues, glow within budget (${mode})`, async () => {
      const found: string[] = [];
      resetPage("lagoon", mode);
      html.setAttribute("data-motion", "reduced");
      const root = await render(<DemoShell />);
      for (const preset of PRESET_KEYS) {
        html.setAttribute("data-preset", preset);
        for (const v of await seriousAxe(root))
          found.push(`${preset}/${mode}: ${v.id} ${v.targets.join(" | ")}`);
      }
      expect(found).toEqual([]);
      expect(glowViolations()).toEqual([]);
    });
  }
});
