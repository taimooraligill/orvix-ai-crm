import { Combobox } from "@base-ui/react/combobox";
import Check from "lucide-react/icons/check";
import Clock from "lucide-react/icons/clock";
import { useState } from "react";
import { cn } from "../lib/cn";
import { usePortalContainer } from "../lib/scope";
import { matchTimes, type TimeOption } from "../lib/time-match";
import { popupMotion } from "./popover";

/**
 * Time picker (1.11b, ADR-0021 B8; design-system §11): the USWDS pattern, a text field with a list
 * of times, on Base UI's Combobox. The value is always one of the options, never free text.
 *
 * - Typing narrows the list by hour, minutes and AM or PM; the first match is highlighted, and
 *   Enter, Tab or leaving the field takes it. Text that matches nothing goes back to the last time.
 * - Clearing the field clears the time. Esc closes the list; on a closed list it's left to the
 *   sheet around it (Base UI would clear the time).
 * - Times keep their own direction in a right-to-left page ("9:30 AM", never "AM 9:30").
 *
 * The host passes the options in the order it wants them listed, so a day can start at its opening
 * hours. Inside a `Field` the label, help and errors are wired to the input.
 */
export interface TimePickerProps {
  /** `HH:MM`, or `null` while nothing is chosen. */
  value: string | null;
  onValueChange: (value: string | null) => void;
  options: readonly TimeOption[];
  /** The input's ID (an error summary links to it). */
  id?: string;
  /** Accessible name, for a picker without its own `FieldLabel`. */
  "aria-label"?: string;
  /** Accessible name of the list. */
  listLabel?: string;
  placeholder?: string;
  /** Shown when nothing matches what was typed. */
  emptyText?: string;
  className?: string;
}

const REASON_TYPED = "input-change";

export function TimePicker({
  value,
  onValueChange,
  options,
  id,
  "aria-label": ariaLabel,
  listLabel = "Times",
  placeholder,
  emptyText = "No times match",
  className,
}: TimePickerProps) {
  const container = usePortalContainer();
  const selected = options.find((option) => option.value === value) ?? null;
  /** What was typed since the last choice; `null` while the field shows the chosen time. */
  const [query, setQuery] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const shown = query === null ? options : matchTimes(options, query);

  const choose = (next: TimeOption | null) => {
    setQuery(null);
    if ((next?.value ?? null) !== value) onValueChange(next?.value ?? null);
  };

  return (
    <Combobox.Root
      // On the root, not the input: that's what ties the field's label to it (and the input takes it).
      id={id}
      items={options}
      filteredItems={shown}
      value={selected}
      onValueChange={(next: TimeOption | null) => choose(next)}
      inputValue={query ?? selected?.label ?? ""}
      onInputValueChange={(text, details) => {
        // Only typing narrows; Base UI also writes the chosen label back through here.
        if (details.reason === REASON_TYPED) setQuery(text);
      }}
      open={open}
      onOpenChange={(next, details) => {
        setOpen(next);
        if (next) return;
        // Leaving with something typed takes the highlighted first match (as Enter does).
        const typed = query !== null && query.trim() !== "" && details.reason !== "escape-key";
        if (typed && shown[0] && details.reason !== "item-press") choose(shown[0]);
        else setQuery(null);
      }}
      autoHighlight
      itemToStringLabel={(option: TimeOption) => option.label}
      isItemEqualToValue={(a: TimeOption, b: TimeOption) => a.value === b.value}
    >
      <div data-slot="time-picker" className={cn("relative w-34", className)}>
        <Combobox.Input
          data-slot="time-picker-input"
          aria-label={ariaLabel}
          placeholder={placeholder}
          autoComplete="off"
          spellCheck={false}
          onKeyDown={(event) => {
            if (event.key === "Escape" && !open) event.preventBaseUIHandler();
          }}
          className={cn(
            // The digits keep their own order; the padding, and so the clock, stays with the page's.
            "[unicode-bidi:plaintext] align-with-page",
            "h-[max(1.5rem,calc(2.5rem*var(--space)))] w-full min-w-0 rounded-control border border-input bg-surface ps-3 pe-8 text-foreground text-ui tabular-nums pointer-coarse:min-h-11",
            "transition-[border-color,box-shadow] duration-(--d1) ease-standard placeholder:text-muted-foreground hover:border-muted-foreground",
            "data-invalid:border-danger-text data-invalid:shadow-[0_0_0_1px_var(--danger-text)]",
          )}
        />
        <Clock
          aria-hidden="true"
          className="pointer-events-none absolute end-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
        />
      </div>
      <Combobox.Portal container={container}>
        <Combobox.Positioner sideOffset={6} align="start" className="z-50 outline-none">
          <Combobox.Popup
            data-slot="time-picker-popup"
            className={cn(
              "glass min-w-(--anchor-width) max-w-(--available-width) overflow-hidden rounded-control text-foreground",
              popupMotion,
            )}
          >
            <Combobox.Empty className="text-muted-foreground text-small not-empty:max-w-56 not-empty:px-3 not-empty:py-2.5">
              {emptyText}
            </Combobox.Empty>
            <Combobox.List
              aria-label={listLabel}
              className="max-h-[min(16rem,var(--available-height))] scroll-py-1 overflow-y-auto overscroll-contain p-1 data-empty:p-0"
            >
              {(option: TimeOption) => (
                <Combobox.Item
                  key={option.value}
                  value={option}
                  data-slot="time-picker-item"
                  data-time={option.value}
                  className="grid min-h-8 cursor-default grid-cols-[1rem_1fr] items-center gap-2 rounded-[calc(var(--r-control)-4px)] ps-2 pe-3 text-ui tabular-nums outline-none data-highlighted:bg-soft data-highlighted:text-soft-foreground pointer-coarse:min-h-11"
                >
                  <Combobox.ItemIndicator className="col-start-1">
                    <Check aria-hidden="true" className="size-4" />
                  </Combobox.ItemIndicator>
                  <span className="col-start-2 whitespace-nowrap">
                    <bdi>{option.label}</bdi>
                  </span>
                </Combobox.Item>
              )}
            </Combobox.List>
          </Combobox.Popup>
        </Combobox.Positioner>
      </Combobox.Portal>
    </Combobox.Root>
  );
}
