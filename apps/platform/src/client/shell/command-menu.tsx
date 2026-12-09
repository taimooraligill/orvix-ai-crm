import { CommandMenu, setAppearance } from "@orvix-ai-crm/ui";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { useMemo } from "react";
import { type ShellCommandId, workspaceCommands } from "./commands";
import { usePaintedMode } from "./hooks";
import { type NavId, navEntry } from "./nav";
import { useWorkspace } from "./workspace";

/**
 * The workspace command menu (ADR-0017 U2), loaded on first use. Navigations and panels move focus
 * themselves (the new page's heading, the panel's title), so the menu doesn't send it back.
 */
export default function WorkspaceCommandMenu({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const workspace = useWorkspace();
  const { brand, hasRail, railCollapsed, setRailCollapsed, setPanel, platform } = workspace;
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const dark = usePaintedMode() === "dark";
  const commands = useMemo(
    () => workspaceCommands({ brand, dark, hasRail, railCollapsed, platform }),
    [brand, dark, hasRail, railCollapsed, platform],
  );

  const run = (id: ShellCommandId): boolean | undefined => {
    if (id.startsWith("go:")) {
      const to = navEntry(id.slice(3) as NavId).to;
      if (pathname === to) return undefined;
      void navigate({ to });
      return true;
    }
    switch (id) {
      case "assistant":
        setPanel("ai", true);
        return true;
      case "appearance":
        setPanel("appearance", true);
        return true;
      case "mode":
        setAppearance({ mode: dark ? "light" : "dark" });
        return undefined;
      case "rail":
        setRailCollapsed(!railCollapsed);
        return undefined;
      default:
        return undefined;
    }
  };

  return (
    <CommandMenu
      open={open}
      onOpenChange={onOpenChange}
      commands={commands}
      onSelect={(command) => run(command.id as ShellCommandId)}
      label="Command menu"
      placeholder="Search pages and actions"
      closeLabel="Close the command menu"
      locale={brand.locale}
    />
  );
}
