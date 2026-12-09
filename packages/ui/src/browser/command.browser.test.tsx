import { useState } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { Button } from "../components/button";
import {
  type CommandEntry,
  CommandMenu,
  type CommandRecordGroup,
  commandMatches,
  groupCommands,
} from "../components/command";
import { BrandScope } from "../lib/scope";
import {
  byTestId,
  cleanup,
  hexOf,
  html,
  installThemes,
  nextFrame,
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
 * The 1.6 command menu (ADR-0017 U2): Base UI Dialog + inline Autocomplete. Matching, keyboard
 * operation, focus return (or not, when a command moved focus itself), the empty state, nested
 * brand scopes, and axe with 0 serious or critical issues in every preset × mode. 1.9b: record
 * groups from a server search (not filtered locally, a Searching… row, Enter opens a record).
 */

beforeAll(installThemes);
beforeEach(() => {
  resetPage();
  html.setAttribute("data-motion", "reduced");
});
afterEach(cleanup);

const COMMANDS: CommandEntry[] = [
  { id: "go-pipeline", label: "Pipeline", group: "Go to", keywords: ["leads", "clients"] },
  { id: "go-catalog", label: "Properties", group: "Go to", keywords: ["catalog", "listings"] },
  { id: "go-calendar", label: "Calendar", group: "Go to", keywords: ["showings"] },
  { id: "theme", label: "Switch to dark mode", group: "Actions", hint: "Appearance" },
  { id: "assistant", label: "Ask the assistant", group: "Actions" },
];

describe("matching", () => {
  it("matches word prefixes of the label or keywords, ignoring case and accents", () => {
    const pipeline = COMMANDS[0] as CommandEntry;
    expect(commandMatches(pipeline, "")).toBe(true);
    expect(commandMatches(pipeline, "PIPE")).toBe(true);
    expect(commandMatches(pipeline, "clie")).toBe(true);
    expect(commandMatches(pipeline, "line")).toBe(false);
    expect(commandMatches({ id: "x", label: "Café hours", group: "G" }, "cafe ho")).toBe(true);
    expect(commandMatches(COMMANDS[3] as CommandEntry, "dark mode")).toBe(true);
    expect(commandMatches(COMMANDS[3] as CommandEntry, "dark light")).toBe(false);
  });

  it("groups commands in the order their groups first appear", () => {
    expect(groupCommands(COMMANDS).map((g) => [g.value, g.items.length])).toEqual([
      ["Go to", 3],
      ["Actions", 2],
    ]);
  });
});

function Demo({ onSelect }: { onSelect: (c: CommandEntry) => boolean | undefined }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <Button data-testid="trigger" variant="smoked" onClick={() => setOpen(true)}>
        Search
      </Button>
      <Button data-testid="elsewhere" variant="ghost">
        Elsewhere
      </Button>
      <CommandMenu
        open={open}
        onOpenChange={setOpen}
        commands={COMMANDS}
        onSelect={onSelect}
        label="Command menu"
        closeLabel="Close command menu"
      />
    </div>
  );
}

const menu = () => document.querySelector<HTMLElement>('[data-slot="command"]');
const input = () => document.querySelector<HTMLInputElement>('[data-slot="command-input"]');
const highlighted = () =>
  document.querySelector<HTMLElement>('[data-slot="command-item"][data-highlighted]');
const visibleItems = () =>
  [...document.querySelectorAll<HTMLElement>('[data-slot="command-item"]')].map((el) =>
    el.textContent?.trim(),
  );

async function openMenu(root: HTMLElement): Promise<HTMLElement> {
  const trigger = byTestId("trigger", root);
  trigger.focus();
  await userEvent.keyboard("{Enter}");
  const el = await until(() => menu());
  await settle(el);
  return el;
}

describe("keyboard", () => {
  it("focuses the combobox, highlights the first match and filters as you type", async () => {
    const root = await render(<Demo onSelect={() => undefined} />);
    const el = await openMenu(root);
    expect(el.getAttribute("role")).toBe("dialog");
    expect(el.getAttribute("aria-label")).toBe("Command menu");
    expect(document.activeElement).toBe(input());
    expect(input()?.getAttribute("role")).toBe("combobox");
    expect(highlighted()?.textContent).toContain("Pipeline");
    await userEvent.keyboard("show");
    await until(() => visibleItems().length === 1);
    expect(visibleItems()).toEqual(["Calendar"]);
    expect(highlighted()?.textContent).toContain("Calendar");
  });

  it("runs the highlighted command on Enter, closes and returns focus", async () => {
    const onSelect = vi.fn(() => undefined);
    const root = await render(<Demo onSelect={onSelect} />);
    await openMenu(root);
    await userEvent.keyboard("{ArrowDown}");
    expect(highlighted()?.textContent).toContain("Properties");
    await userEvent.keyboard("{Enter}");
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect((onSelect.mock.calls[0] as unknown as [CommandEntry])[0].id).toBe("go-catalog");
    await until(() => menu() === null);
    expect(document.activeElement).toBe(byTestId("trigger", root));
  });

  it("leaves focus alone when the command moved it", async () => {
    let root: HTMLElement | null = null;
    const onSelect = vi.fn(() => {
      byTestId("elsewhere", root as HTMLElement).focus();
      return true;
    });
    root = await render(<Demo onSelect={onSelect} />);
    await openMenu(root);
    await userEvent.keyboard("{Enter}");
    await until(() => menu() === null);
    expect(document.activeElement).toBe(byTestId("elsewhere", root));
  });

  it("shows the empty state, and closes on Esc with focus back on the trigger", async () => {
    const root = await render(<Demo onSelect={() => undefined} />);
    await openMenu(root);
    await userEvent.keyboard("zzzz");
    await until(() => visibleItems().length === 0);
    expect(menu()?.textContent).toContain("No matches");
    await userEvent.keyboard("{Escape}");
    await until(() => menu() === null);
    expect(document.activeElement).toBe(byTestId("trigger", root));
  });

  it("has a visible close button whose name starts with its visible text", async () => {
    const root = await render(<Demo onSelect={() => undefined} />);
    await openMenu(root);
    const close = document.querySelector<HTMLElement>('[data-slot="command-close"]');
    expect(close?.checkVisibility()).toBe(true);
    expect(close?.textContent).toBe("Esc Close command menu");
    await userEvent.click(close as HTMLElement);
    await until(() => menu() === null);
  });
});

describe("focus rings (1.5b U1: every Tab stop)", () => {
  for (const mode of ["light", "dark"] as const) {
    it(`rings the search row and the close button in ${mode} mode`, async () => {
      resetPage("lagoon", mode);
      html.setAttribute("data-motion", "reduced");
      const root = await render(<Demo onSelect={() => undefined} />);
      const el = await openMenu(root);
      const ring = token(el, "--ring");
      const row = el.querySelector<HTMLElement>('[data-slot="command-search"]') as HTMLElement;
      expect(document.activeElement).toBe(input());
      expect(style(row).outlineStyle).toBe("solid");
      expect(style(row).outlineWidth).toBe("2px");
      expect(hexOf(style(row).outlineColor)).toBe(ring);
      const seen: string[] = [];
      for (let i = 0; i < 2; i++) {
        await userEvent.tab();
        // Reduced motion makes every property change a 1 ms transition (motion.css), the outline
        // colour too; read it a frame later.
        await nextFrame();
        const stop = document.activeElement as HTMLElement;
        expect(el.contains(stop)).toBe(true);
        seen.push(stop.dataset.slot ?? stop.tagName);
        // The input's ring is drawn on its row; every other stop rings itself.
        const ringed = stop === input() ? row : stop;
        expect(style(ringed).outlineStyle, stop.dataset.slot).toBe("solid");
        expect(style(ringed).outlineWidth, stop.dataset.slot).toBe("2px");
        expect(hexOf(style(ringed).outlineColor), stop.dataset.slot).toBe(ring);
        if (stop !== input()) expect(style(row).outlineStyle).toBe("none");
      }
      // The focus trap cycles input → close → input (a list that doesn't scroll isn't a stop).
      expect(seen).toEqual(["command-close", "command-input"]);
    });
  }
});

describe("scope and accessibility", () => {
  it("keeps a nested brand scope", async () => {
    const root = await render(
      <BrandScope preset="pine">
        <Demo onSelect={() => undefined} />
      </BrandScope>,
    );
    const el = await openMenu(root);
    expect(token(el, "--primary")).toBe(tokens("pine", "light")["--primary"]);
  });

  for (const mode of ["light", "dark"] as const) {
    it(`0 serious or critical axe issues in every preset (${mode})`, async () => {
      resetPage("lagoon", mode);
      html.setAttribute("data-motion", "reduced");
      const root = await render(<Demo onSelect={() => undefined} />);
      const el = await openMenu(root);
      const found: string[] = [];
      for (const query of ["", "ca"]) {
        if (query) await userEvent.keyboard(query);
        await until(() => highlighted());
        for (const preset of PRESET_KEYS) {
          html.setAttribute("data-preset", preset);
          for (const v of await seriousAxe(el))
            found.push(`${preset}/${mode} "${query}": ${v.id} ${v.targets.join(" | ")}`);
        }
      }
      expect(found).toEqual([]);
    });
  }
});

// ── 1.9b: record groups (client search) ──

const CLIENTS = [
  { id: "client:1", label: "Nadia Brooks", group: "Clients", hint: "Showing booked" },
  { id: "client:2", label: "Marcus Hill", group: "Clients", hint: "Qualified" },
];
/** The host's search, answered when the test says so. */
const search = { queries: [] as string[], answer: (): void => undefined };

function RecordsDemo({ onSelect }: { onSelect: (c: CommandEntry) => boolean | undefined }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [answered, setAnswered] = useState("");
  search.answer = () => setAnswered(query);
  const asked = query.trim().length >= 2;
  const records: CommandRecordGroup[] = asked
    ? [{ group: "Clients", items: answered === query ? CLIENTS : [], pending: answered !== query }]
    : [];
  return (
    <div>
      <Button data-testid="trigger" variant="smoked" onClick={() => setOpen(true)}>
        Search
      </Button>
      <CommandMenu
        open={open}
        onOpenChange={setOpen}
        commands={COMMANDS}
        records={records}
        onQueryChange={(q) => {
          search.queries.push(q);
          setQuery(q);
        }}
        onSelect={onSelect}
        label="Command menu"
        closeLabel="Close command menu"
      />
    </div>
  );
}

const groupLabels = () =>
  [...document.querySelectorAll('[data-slot="command-group"]')].map((g) =>
    g.firstElementChild?.textContent?.trim(),
  );

describe("record groups (1.9b, client search)", () => {
  beforeEach(() => {
    search.queries = [];
  });

  it("shows Searching… (announced) until the records arrive, then lists them unfiltered after the commands", async () => {
    const root = await render(<RecordsDemo onSelect={() => undefined} />);
    await openMenu(root);
    await userEvent.keyboard("ma");
    const row = await until(() => document.querySelector('[data-slot="command-searching"]'));
    expect(row.textContent).toBe("Searching…");
    expect(row.getAttribute("aria-hidden")).toBe("true");
    expect(document.querySelector('[role="status"]')?.textContent).toBe("Searching…");
    expect(menu()?.textContent).not.toContain("No matches");
    expect(search.queries.at(-1)).toBe("ma");
    search.answer();
    await until(() => visibleItems().includes("Nadia BrooksShowing booked"));
    // "ma" matches neither name's word starts locally ("Marcus" does), yet both server rows show.
    expect(visibleItems()).toEqual(["Nadia BrooksShowing booked", "Marcus HillQualified"]);
    expect(groupLabels()).toEqual(["Clients"]);
    expect(document.querySelector('[data-slot="command-searching"]')).toBeNull();
    expect(highlighted()?.textContent).toContain("Nadia Brooks");
  });

  it("runs a record on Enter like a command, and forgets the query when the menu closes", async () => {
    const onSelect = vi.fn(() => true);
    const root = await render(<RecordsDemo onSelect={onSelect} />);
    await openMenu(root);
    await userEvent.keyboard("na");
    search.answer();
    await until(() => visibleItems().length > 0);
    await userEvent.keyboard("{ArrowDown}{Enter}");
    expect((onSelect.mock.calls[0] as unknown as [CommandEntry])[0].id).toBe("client:2");
    await until(() => menu() === null);
    expect(search.queries.at(-1)).toBe("");
  });

  it("puts matching commands first, records after", async () => {
    const root = await render(<RecordsDemo onSelect={() => undefined} />);
    await openMenu(root);
    await userEvent.keyboard("ca");
    search.answer();
    await until(() => groupLabels().length === 2);
    expect(groupLabels()).toEqual(["Go to", "Clients"]);
  });

  for (const mode of ["light", "dark"] as const) {
    it(`0 serious or critical axe issues while searching and with results (${mode})`, async () => {
      resetPage("agency", mode);
      html.setAttribute("data-motion", "reduced");
      const root = await render(<RecordsDemo onSelect={() => undefined} />);
      const el = await openMenu(root);
      await userEvent.keyboard("ma");
      await until(() => document.querySelector('[data-slot="command-searching"]'));
      expect(await seriousAxe(el)).toEqual([]);
      search.answer();
      await until(() => visibleItems().length === 2);
      expect(await seriousAxe(el)).toEqual([]);
    });
  }
});
