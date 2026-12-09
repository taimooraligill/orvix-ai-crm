import { Autocomplete } from "@base-ui/react/autocomplete";
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import Search from "lucide-react/icons/search";
import { type ReactNode, useEffect, useId, useMemo, useRef, useState } from "react";
import { cn } from "../lib/cn";
import { usePortalContainer } from "../lib/scope";
import { scrim } from "./dialog";
import { Kbd } from "./kbd";

/**
 * Command menu (design-system §11, ADR-0017 U2): a glass dialog holding an inline Base UI
 * Autocomplete, as in Base UI's command-palette pattern. The input is a combobox over a grouped
 * listbox; the first match is always highlighted, arrows move, Enter runs the highlighted command,
 * Esc closes, and focus returns to where it was. Matching ignores case and accents and also checks
 * each command's keywords.
 *
 * Record groups (1.9b, ADR-0017 "Revision 1.9" §5) come from a server search the host runs on
 * `onQueryChange`: they follow the commands, are never filtered here (the server already matched
 * them), and show a "Searching…" row while their search runs (announced through the status region).
 */
export interface CommandEntry {
  id: string;
  label: string;
  /** Group heading, in display order of first appearance. */
  group: string;
  keywords?: readonly string[];
  icon?: ReactNode;
  /** Trailing hint (a shortcut or a short description). */
  hint?: ReactNode;
}

/** Server results for the current query (e.g. clients), shown after the matching commands. */
export interface CommandRecordGroup {
  group: string;
  items: readonly CommandEntry[];
  /** The group's search is running: a "Searching…" row, and the empty text waits. */
  pending?: boolean;
}

// A type alias (not an interface), so it meets Base UI's indexable `Group` shape.
type CommandGroup = {
  value: string;
  items: CommandEntry[];
  pending?: boolean;
};

export interface CommandMenuProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  commands: readonly CommandEntry[];
  /**
   * Runs a command. Return `true` when the command moves focus itself (a navigation focuses the new
   * page's heading, a panel its title); otherwise focus returns to where it was before the menu.
   */
  onSelect: (command: CommandEntry) => boolean | undefined;
  /** Accessible name of the dialog. */
  label?: string;
  placeholder?: string;
  emptyText?: string;
  closeLabel?: string;
  /** Footer hints; pass translated strings. */
  hints?: { move: string; run: string; close: string };
  locale?: string;
  /** Record groups for the current query (1.9b), after the commands, not filtered locally. */
  records?: readonly CommandRecordGroup[];
  /** The typed query, for a host that searches records; `""` again when the menu closes. */
  onQueryChange?: (query: string) => void;
  /** The pending row's text (and its announcement). */
  searchingText?: string;
}

const fold = (text: string, locale?: string) =>
  text.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase(locale);

/** Whether every word of `query` starts a word in the command's label or keywords. */
export function commandMatches(command: CommandEntry, query: string, locale?: string): boolean {
  const words = fold(query, locale).split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const haystack = fold([command.label, ...(command.keywords ?? [])].join(" "), locale)
    .split(/[\s/·,-]+/)
    .filter(Boolean);
  return words.every((w) => haystack.some((h) => h.startsWith(w)));
}

export function groupCommands(commands: readonly CommandEntry[]): CommandGroup[] {
  const groups = new Map<string, CommandEntry[]>();
  for (const command of commands) {
    const list = groups.get(command.group) ?? [];
    list.push(command);
    groups.set(command.group, list);
  }
  return [...groups].map(([value, items]) => ({ value, items }));
}

export function CommandMenu({
  open,
  onOpenChange,
  label = "Command menu",
  ...body
}: CommandMenuProps) {
  const container = usePortalContainer();
  // Set when the chosen command moved focus, so closing the dialog doesn't move it back.
  const focusHandled = useRef(false);
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal container={container}>
        <DialogPrimitive.Backdrop data-slot="command-backdrop" className={scrim} />
        <DialogPrimitive.Popup
          data-slot="command"
          data-view=""
          aria-label={label}
          initialFocus={() => {
            focusHandled.current = false;
            return true;
          }}
          finalFocus={() => !focusHandled.current}
          className={cn(
            "glass fixed inset-x-0 top-[max(0.75rem,12dvh)] z-50 mx-auto flex max-h-[min(34rem,calc(100dvh-1.5rem))] w-[min(36rem,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-panel text-foreground outline-none",
            "transition-[opacity,scale,translate] duration-[465ms] ease-spring data-ending-style:duration-(--d2) data-ending-style:ease-standard",
            "data-starting-style:-translate-y-2 data-starting-style:scale-[0.97] data-starting-style:opacity-0 data-ending-style:scale-[0.97] data-ending-style:opacity-0",
          )}
        >
          <CommandBody
            {...body}
            label={label}
            onRun={(moved) => {
              focusHandled.current = moved;
              onOpenChange(false);
            }}
          />
        </DialogPrimitive.Popup>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

/** The search and its list, mounted with the popup, so the query starts empty on every open. */
function CommandBody({
  commands,
  onSelect,
  label,
  placeholder = "Search pages and actions",
  emptyText = "No matches",
  closeLabel = "Close",
  hints = { move: "Move", run: "Open", close: "Close" },
  locale,
  records,
  onQueryChange,
  searchingText = "Searching…",
  onRun,
}: Omit<CommandMenuProps, "open" | "onOpenChange" | "label"> & {
  label: string;
  onRun: (focusMoved: boolean) => void;
}) {
  const hintId = useId();
  const [query, setQuery] = useState("");
  const queryChange = useRef(onQueryChange);
  queryChange.current = onQueryChange;
  // The host's search follows the input, and forgets the query when the menu closes.
  useEffect(() => () => queryChange.current?.(""), []);
  const groups = useMemo(() => groupCommands(commands), [commands]);
  const shown = useMemo(() => {
    const matched = groupCommands(commands.filter((c) => commandMatches(c, query, locale)));
    const found: CommandGroup[] = (records ?? [])
      .filter((r) => r.items.length > 0 || r.pending)
      .map((r) => ({ value: r.group, items: [...r.items], pending: r.pending }));
    return [...matched, ...found];
  }, [commands, query, locale, records]);
  const searching = shown.some((g) => g.pending);
  return (
    <Autocomplete.Root
      open
      inline
      items={groups}
      filteredItems={shown}
      autoHighlight="always"
      keepHighlight
      itemToStringValue={(command: CommandEntry) => command.label}
      onValueChange={(value) => {
        setQuery(value);
        onQueryChange?.(value);
      }}
    >
      {/* The input draws no outline of its own; its row carries the 2 px ring (1.5b U1). */}
      <div
        data-slot="command-search"
        className="flex items-center gap-2 rounded-t-panel border-hairline border-b ps-4 pe-2.5 outline-ring has-[[data-slot=command-input]:focus-visible]:outline-2 has-[[data-slot=command-input]:focus-visible]:-outline-offset-2 has-[[data-slot=command-input]:focus-visible]:outline-solid"
      >
        <Search aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
        <Autocomplete.Input
          data-slot="command-input"
          aria-label={label}
          aria-describedby={hintId}
          placeholder={placeholder}
          className="h-12 min-w-0 flex-1 border-0 bg-transparent text-[0.9375rem] text-foreground outline-none placeholder:text-muted-foreground pointer-coarse:text-base"
        />
        <DialogPrimitive.Close
          data-slot="command-close"
          className="hit-area grid shrink-0 place-items-center rounded-[6px]"
        >
          {/* The visible "Esc" starts the accessible name (WCAG 2.5.3, label in name). */}
          <Kbd>Esc</Kbd>
          <span className="sr-only"> {closeLabel}</span>
        </DialogPrimitive.Close>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-1.5 [scroll-padding-block:0.375rem]">
        <Autocomplete.Status className="sr-only">
          {searching ? searchingText : ""}
        </Autocomplete.Status>
        <Autocomplete.Empty>
          {searching ? null : (
            <p className="px-3 py-8 text-center text-muted-foreground text-ui">{emptyText}</p>
          )}
        </Autocomplete.Empty>
        <Autocomplete.List data-slot="command-list">
          {(group: CommandGroup) => (
            <Autocomplete.Group
              key={group.value}
              items={group.items}
              data-slot="command-group"
              data-pending={group.pending ? "" : undefined}
              className="not-last:mb-1"
            >
              <Autocomplete.GroupLabel className="eyebrow px-3 pt-2.5 pb-1.5 text-muted-foreground">
                {group.value}
              </Autocomplete.GroupLabel>
              <Autocomplete.Collection>
                {(command: CommandEntry) => (
                  <Autocomplete.Item
                    key={command.id}
                    value={command}
                    data-slot="command-item"
                    onClick={() => onRun(onSelect(command) === true)}
                    className="flex min-h-10 cursor-default select-none items-center gap-3 rounded-control px-3 text-foreground text-ui outline-none [scroll-margin-block:0.375rem] data-highlighted:bg-soft data-highlighted:text-soft-foreground pointer-coarse:min-h-11 [&_svg]:size-4 [&_svg]:shrink-0"
                  >
                    {command.icon ? <span aria-hidden="true">{command.icon}</span> : null}
                    <span className="min-w-0 flex-1 truncate">{command.label}</span>
                    {command.hint ? (
                      <span className="shrink-0 text-caption text-muted-foreground">
                        {command.hint}
                      </span>
                    ) : null}
                  </Autocomplete.Item>
                )}
              </Autocomplete.Collection>
              {group.pending && group.items.length === 0 ? (
                // Not an option: the status region announces it; this row only shows it.
                <div
                  aria-hidden="true"
                  data-slot="command-searching"
                  className="flex min-h-10 items-center gap-3 px-3 text-muted-foreground text-ui pointer-coarse:min-h-11"
                >
                  {searchingText}
                </div>
              ) : null}
            </Autocomplete.Group>
          )}
        </Autocomplete.List>
      </div>
      <div
        id={hintId}
        className="flex flex-wrap items-center gap-x-4 gap-y-1 border-hairline border-t px-4 py-2.5 text-caption text-muted-foreground"
      >
        <span className="inline-flex items-center gap-1.5">
          <Kbd>↑</Kbd>
          <Kbd>↓</Kbd>
          {hints.move}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Kbd>Enter</Kbd>
          {hints.run}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Kbd>Esc</Kbd>
          {hints.close}
        </span>
      </div>
    </Autocomplete.Root>
  );
}
