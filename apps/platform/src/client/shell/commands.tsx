import { type CommandEntry, Kbd, KbdGroup } from "@orvix-ai-crm/ui";
import Moon from "lucide-react/icons/moon";
import Palette from "lucide-react/icons/palette";
import PanelLeftClose from "lucide-react/icons/panel-left-close";
import PanelLeftOpen from "lucide-react/icons/panel-left-open";
import Sparkles from "lucide-react/icons/sparkles";
import Sun from "lucide-react/icons/sun";
import type { OrvixBrand } from "./brand-types";
import { NAV, type NavId } from "./nav";
import { type ShortcutPlatform, shortcutKeys } from "./shortcuts";

/**
 * The command menu's entries (ADR-0017 §5): every workspace page, then the shell's actions. Pure
 * data plus icons; the menu maps each `id` to its action. Record search (clients, properties)
 * joins with 1.9–1.10.
 */

export type ShellCommandId = `go:${NavId}` | "assistant" | "appearance" | "mode" | "rail";

export interface ShellCommand extends CommandEntry {
  id: ShellCommandId;
}

export interface CommandContext {
  brand: OrvixBrand;
  dark: boolean;
  /** The rail exists (≥ 768 px). */
  hasRail: boolean;
  railCollapsed: boolean;
  platform: ShortcutPlatform;
}

function Keys({ keys }: { keys: string[] }) {
  return (
    <KbdGroup>
      {keys.map((k) => (
        <Kbd key={k}>{k}</Kbd>
      ))}
    </KbdGroup>
  );
}

export function workspaceCommands(c: CommandContext): ShellCommand[] {
  const go: ShellCommand[] = NAV.map((n) => {
    const Icon = n.icon;
    return {
      id: `go:${n.id}`,
      label: n.label(c.brand),
      group: "Go to",
      keywords: [...n.keywords(c.brand), n.id],
      icon: <Icon />,
    };
  });
  const actions: ShellCommand[] = [
    {
      id: "assistant",
      label: "Ask the assistant",
      group: "Actions",
      keywords: ["chat", "help", "ai"],
      icon: <Sparkles />,
      hint: <Keys keys={shortcutKeys("assistant", c.platform)} />,
    },
    {
      id: "appearance",
      label: "Appearance settings",
      group: "Actions",
      keywords: ["theme", "display", "density", "motion", "text size", "surfaces"],
      icon: <Palette />,
    },
    {
      id: "mode",
      label: c.dark ? "Switch to light mode" : "Switch to dark mode",
      group: "Actions",
      keywords: ["theme", "appearance", "dark", "light"],
      icon: c.dark ? <Sun /> : <Moon />,
    },
  ];
  if (c.hasRail) {
    actions.push({
      id: "rail",
      label: c.railCollapsed ? "Expand the sidebar" : "Collapse the sidebar",
      group: "Actions",
      keywords: ["navigation", "rail", "menu"],
      icon: c.railCollapsed ? <PanelLeftOpen /> : <PanelLeftClose />,
    });
  }
  return [...go, ...actions];
}
