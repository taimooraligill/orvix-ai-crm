import "../test/entry.css";
import { contrastRatio, generateBrandTheme, PRESETS, type TokenMap } from "@orvix-ai-crm/core";
import axe from "axe-core";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cdp, userEvent } from "vitest/browser";
import { applyAppearance, setAppearance } from "../appearance/appearance";
import { APPEARANCE_DEFAULTS, APPEARANCE_STORAGE_KEY } from "../appearance/preferences";
import { type ThemeScope, themeCss } from "../theme/theme-css";

/**
 * Real-browser proofs for 1.5a (ADR-0012 revision 1.5, ADR-0016): the cascade, modes, motion,
 * focus rings and rendered contrast. Every preset is a scope; `pine` uses sans headings and
 * roundness 0 so scoped heading and radius tokens are visible.
 */

const html = document.documentElement;
const themes = new Map(
  PRESETS.map((p) => {
    const r = generateBrandTheme(p.seeds);
    if (!r.ok) throw new Error(`${p.key} failed`);
    return [p.key, r.theme] as const;
  }),
);
const tokens = (key: string, mode: "light" | "dark"): TokenMap =>
  themes.get(key)?.[mode] ?? ({} as TokenMap);

function hexOf(rgb: string): string {
  const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(rgb);
  if (!m) throw new Error(`Not an rgb() colour: ${rgb}`);
  return `#${[m[1], m[2], m[3]].map((v) => Number(v).toString(16).padStart(2, "0")).join("")}`;
}
const style = (el: Element) => getComputedStyle(el);
const mount = (markup: string) => {
  const root = document.createElement("div");
  root.innerHTML = markup;
  document.body.append(root);
  return root;
};
const byId = (id: string) => document.getElementById(id) as HTMLElement;

beforeAll(() => {
  const scopes: ThemeScope[] = PRESETS.map((p) => ({
    key: p.key,
    theme: themes.get(p.key) as ThemeScope["theme"],
    roundness: p.key === "pine" ? 0 : 0.55,
    heading: p.key === "pine" ? "sans" : "serif",
  }));
  const el = document.createElement("style");
  el.textContent = themeCss(scopes);
  document.head.append(el);
});

beforeEach(() => {
  localStorage.clear();
  for (const [name, value] of Object.entries({
    "data-preset": "lagoon",
    "data-mode": "light",
    "data-motion": "full",
    "data-surfaces": "glass",
  })) {
    html.setAttribute(name, value);
  }
});

afterEach(async () => {
  document.body.replaceChildren();
  await cdp().send("Emulation.setEmulatedMedia", { features: [] });
});

describe("brand scopes (nested data-preset)", () => {
  it("re-themes only its subtree, in both modes, and falls back when removed", async () => {
    mount(`
      <div id="outer" class="bg-primary rounded-surface font-heading">outer</div>
      <section id="scope" data-preset="pine">
        <div id="inner" class="bg-primary rounded-surface font-heading">inner</div>
      </section>`);
    const outer = byId("outer");
    const inner = byId("inner");
    expect(hexOf(style(outer).backgroundColor)).toBe(tokens("lagoon", "light")["--primary"]);
    expect(hexOf(style(inner).backgroundColor)).toBe(tokens("pine", "light")["--primary"]);
    expect(style(outer).borderTopLeftRadius).toBe("19.9px");
    expect(style(inner).borderTopLeftRadius).toBe("10px");
    expect(style(outer).fontFamily).toMatch(/^"Source Serif 4 Variable"/);
    expect(style(inner).fontFamily).toMatch(/^"Inter Variable"/);

    html.setAttribute("data-mode", "dark");
    expect(hexOf(style(outer).backgroundColor)).toBe(tokens("lagoon", "dark")["--primary"]);
    expect(hexOf(style(inner).backgroundColor)).toBe(tokens("pine", "dark")["--primary"]);

    byId("scope").removeAttribute("data-preset");
    expect(hexOf(style(inner).backgroundColor)).toBe(tokens("lagoon", "dark")["--primary"]);
  });

  it("resets the text colour at each scope root (inherited colour doesn't leak)", () => {
    mount(`<section id="scope" data-preset="pine"><p id="text">text</p></section>`);
    html.setAttribute("data-preset", "navy");
    expect(hexOf(style(byId("text")).color)).toBe(tokens("pine", "light")["--foreground"]);
  });

  it("has no default Tailwind palette (only semantic and brand colours)", () => {
    mount(`<div id="x" class="bg-red-500 text-blue-600 border-zinc-200">x</div>`);
    expect(style(byId("x")).backgroundColor).toBe("rgba(0, 0, 0, 0)");
  });

  it("serves the 12-step scales as utilities", () => {
    mount(`<div id="s" class="bg-primary-3 text-neutral-12 border-secondary-8 border">s</div>`);
    const light = tokens("lagoon", "light");
    expect(hexOf(style(byId("s")).backgroundColor)).toBe(light["--primary-3"]);
    expect(hexOf(style(byId("s")).color)).toBe(light["--neutral-12"]);
  });
});

describe("motion", () => {
  const markup = `<div id="m" class="transition-colors duration-300">m<span id="k" class="keep-motion transition-transform duration-300">k</span></div>`;

  it("keeps durations at full motion, collapses them with data-motion=reduced, except .keep-motion", () => {
    mount(markup);
    expect(style(byId("m")).transitionDuration).toBe("0.3s");
    html.setAttribute("data-motion", "reduced");
    expect(style(byId("m")).transitionDuration).toBe("0.001s");
    expect(style(byId("k")).transitionDuration).toBe("0.3s");
  });

  it("follows the OS prefers-reduced-motion even when the in-app setting is Full", async () => {
    mount(markup);
    await cdp().send("Emulation.setEmulatedMedia", {
      features: [{ name: "prefers-reduced-motion", value: "reduce" }],
    });
    expect(style(byId("m")).transitionDuration).toBe("0.001s");
    expect(style(byId("k")).transitionDuration).toBe("0.3s");
  });
});

describe("focus rings (U1)", () => {
  const surfaces = `
    <div class="bg-canvas p-4"><button id="on-canvas">a</button></div>
    <div class="card p-4"><button id="on-card">b</button></div>
    <div class="bg-surface-2 p-4"><button id="on-raised">c</button></div>
    <div data-surface="sidebar" class="bg-sidebar p-4"><button id="on-sidebar">d</button></div>`;

  for (const preset of PRESETS) {
    for (const mode of ["light", "dark"] as const) {
      it(`${preset.name} · ${mode}: a 2 px outline at ≥ 3:1 against every surface`, async () => {
        html.setAttribute("data-preset", preset.key);
        html.setAttribute("data-mode", mode);
        mount(surfaces);
        const t = tokens(preset.key, mode);
        const backgrounds: Record<string, string> = {
          "on-canvas": t["--canvas"] as string,
          "on-card": t["--surface"] as string,
          "on-raised": t["--surface-2"] as string,
          // The dark sidebar is glass; its worst case over the canvas is checked in core too.
          "on-sidebar": mode === "light" ? (t["--sidebar"] as string) : (t["--canvas"] as string),
        };
        for (const id of Object.keys(backgrounds)) {
          await userEvent.tab();
          const el = byId(id);
          expect(document.activeElement).toBe(el);
          expect(el.matches(":focus-visible")).toBe(true);
          const s = style(el);
          expect(s.outlineStyle).toBe("solid");
          expect(s.outlineWidth).toBe("2px");
          expect(s.outlineOffset).toBe("2px");
          const ring = hexOf(s.outlineColor);
          expect(ring).toBe(id === "on-sidebar" ? t["--sidebar-ring"] : t["--ring"]);
          expect(contrastRatio(ring, backgrounds[id] as string)).toBeGreaterThanOrEqual(3);
        }
      });
    }
  }

  it("uses the system Highlight colour in forced-colors mode", async () => {
    mount(surfaces);
    await cdp().send("Emulation.setEmulatedMedia", {
      features: [{ name: "forced-colors", value: "active" }],
    });
    await userEvent.tab();
    const ring = style(byId("on-canvas")).outlineColor;
    expect(ring).not.toBe(style(document.body).color);
    expect(style(document.querySelector(".card") as Element).boxShadow).toBe("none");
  });
});

describe("rendered contrast (axe-core)", () => {
  const specimen = `
    <main>
      <section class="bg-canvas p-4">
        <h1 class="display text-section text-foreground">Section headline</h1>
        <p class="text-muted-foreground">Secondary text on the canvas.</p>
        <a href="#x" class="text-link">A link on the canvas</a>
      </section>
      <section class="card p-4">
        <p class="text-foreground">Body text on a card.</p>
        <p class="text-muted-foreground">Secondary text on a card.</p>
        <a href="#y" class="text-link">A link on a card</a>
        <span class="bg-soft text-soft-foreground px-2">Chip</span>
      </section>
      <section class="bg-surface-2 p-4"><p class="text-muted-foreground">Secondary text, raised.</p></section>
      <p class="bg-primary text-primary-foreground p-2">Primary button label</p>
      <p class="bg-primary-hi text-primary-foreground p-2">Label on the top gloss stop</p>
      <p class="bg-primary-lo text-primary-foreground p-2">Label on the base stop</p>
      <p class="bg-primary-hover text-primary-foreground p-2">Label on hover</p>
      <nav aria-label="Sidebar sample" class="bg-sidebar p-4">
        <p class="text-sidebar-foreground">Sidebar item</p>
        <p class="text-sidebar-muted">Sidebar secondary</p>
      </nav>
      <section class="bg-canvas p-4">
        <p class="bg-primary-9 text-primary-contrast">Primary 9</p>
        <p class="bg-secondary-9 text-secondary-contrast">Secondary 9</p>
        <p class="bg-neutral-9 text-neutral-contrast">Neutral 9</p>
        <p class="bg-primary-1 text-primary-11">Primary 11 on 1</p>
        <p class="bg-neutral-2 text-neutral-12">Neutral 12 on 2</p>
        <p class="bg-success text-white">Success</p>
        <p class="bg-danger text-white">Danger</p>
        <p class="bg-replay text-white">Replay</p>
        <p class="bg-warning text-white">Warning</p>
        <p class="text-danger-text">Danger text</p>
      </section>
    </main>`;

  it("detects a planted low-contrast pair (the harness works)", async () => {
    const root = mount(
      `<main><p class="bg-canvas text-neutral-3 p-2">Too faint to read</p></main>`,
    );
    const results = await axe.run(root, { resultTypes: ["violations"] });
    expect(results.violations.map((v) => v.id)).toContain("color-contrast");
  });

  for (const preset of PRESETS) {
    for (const mode of ["light", "dark"] as const) {
      it(`${preset.name} · ${mode}: 0 serious or critical violations`, async () => {
        html.setAttribute("data-preset", preset.key);
        html.setAttribute("data-mode", mode);
        // The dark sidebar is translucent glass: axe measures it over the canvas.
        const root = mount(specimen);
        const results = await axe.run(root, { resultTypes: ["violations"] });
        const serious = results.violations.filter(
          (v) => v.impact === "serious" || v.impact === "critical",
        );
        expect(
          serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`),
        ).toEqual([]);
      });
    }
  }
});

describe("appearance runtime", () => {
  it("stores a change and applies it (instantly here: tests run in an iframe, which never cross-fades)", async () => {
    const start = vi.spyOn(document, "startViewTransition");
    applyAppearance({ ...APPEARANCE_DEFAULTS });
    expect(html.getAttribute("data-mode")).toBe("dark");
    setAppearance({ mode: "light" });
    expect(JSON.parse(localStorage.getItem(APPEARANCE_STORAGE_KEY) ?? "{}").mode).toBe("light");
    await expect.poll(() => html.getAttribute("data-mode")).toBe("light");
    expect(window.self).not.toBe(window.top);
    expect(start).not.toHaveBeenCalled();
    start.mockRestore();
  });

  it("switches instantly (no transition) with reduced motion", () => {
    applyAppearance({ ...APPEARANCE_DEFAULTS, motion: "reduced" });
    setAppearance({ motion: "reduced", mode: "light" });
    expect(html.getAttribute("data-mode")).toBe("light");
    expect(html.getAttribute("data-motion")).toBe("reduced");
  });

  it("resolves 'system' from the colour-scheme media query", async () => {
    await cdp().send("Emulation.setEmulatedMedia", {
      features: [{ name: "prefers-color-scheme", value: "light" }],
    });
    applyAppearance({ ...APPEARANCE_DEFAULTS, mode: "system" });
    expect(html.getAttribute("data-mode")).toBe("light");
    await cdp().send("Emulation.setEmulatedMedia", {
      features: [{ name: "prefers-color-scheme", value: "dark" }],
    });
    applyAppearance({ ...APPEARANCE_DEFAULTS, mode: "system" });
    expect(html.getAttribute("data-mode")).toBe("dark");
  });
});
