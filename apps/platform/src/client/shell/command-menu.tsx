import {
  type CommandEntry,
  CommandMenu,
  type CommandRecordGroup,
  setAppearance,
} from "@orvix-ai-crm/ui";
import { useQuery } from "@tanstack/react-query";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { usePipelineEnv } from "../pipeline/api";
import { term } from "./brands";
import {
  CLIENT_PREFIX,
  CLIENT_SEARCH_DEBOUNCE_MS,
  clientCommand,
  clientSearchQuery,
  clientSearchTerm,
} from "./client-search";
import { type ShellCommandId, workspaceCommands } from "./commands";
import { usePaintedMode } from "./hooks";
import { type NavId, navEntry } from "./nav";
import { useWorkspace } from "./workspace";

/**
 * The workspace command menu (ADR-0017 U2), loaded on first use. Navigations and panels move focus
 * themselves (the new page's heading, the panel's title), so the menu doesn't send it back.
 *
 * Client search (1.9b, ADR-0017 "Revision 1.9" §5): from 2 characters, after a short pause, the
 * top 5 matches of `GET /api/leads?q=` form a "Clients" group (server-matched, so not filtered
 * again here), with a "Searching…" row until they arrive. Choosing one opens the client's drawer
 * from any workspace page (`openClient`); the drawer takes focus.
 */

function useDebounced(value: string, ms: number): string {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(value), ms);
    return () => window.clearTimeout(timer);
  }, [value, ms]);
  return settled;
}

export default function WorkspaceCommandMenu({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const workspace = useWorkspace();
  const { brand, hasRail, railCollapsed, setRailCollapsed, setPanel, platform, openClient } =
    workspace;
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const dark = usePaintedMode() === "dark";
  const commands = useMemo(
    () => workspaceCommands({ brand, dark, hasRail, railCollapsed, platform }),
    [brand, dark, hasRail, railCollapsed, platform],
  );

  const env = usePipelineEnv();
  const [typed, setTyped] = useState("");
  const wanted = clientSearchTerm(typed);
  const asked = clientSearchTerm(useDebounced(typed, CLIENT_SEARCH_DEBOUNCE_MS));
  const found = useQuery({
    ...clientSearchQuery(env, asked ?? ""),
    enabled: asked !== undefined && asked === wanted,
  });
  const records = useMemo<CommandRecordGroup[]>(() => {
    if (wanted === undefined) return [];
    const pending = asked !== wanted || found.isFetching;
    const items = pending || found.isError ? [] : (found.data ?? []);
    return [
      { group: term(brand, "lead"), items: items.map((c) => clientCommand(brand, c)), pending },
    ];
  }, [brand, wanted, asked, found.isFetching, found.isError, found.data]);

  const run = (command: CommandEntry): boolean | undefined => {
    if (command.id.startsWith(CLIENT_PREFIX)) {
      openClient(command.id.slice(CLIENT_PREFIX.length));
      return true;
    }
    const id = command.id as ShellCommandId;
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
      records={records}
      onQueryChange={setTyped}
      onSelect={run}
      label="Command menu"
      placeholder={`Search pages, actions and ${term(brand, "lead").toLocaleLowerCase(brand.locale)}`}
      closeLabel="Close the command menu"
      searchingText="Searching…"
      locale={brand.locale}
    />
  );
}
