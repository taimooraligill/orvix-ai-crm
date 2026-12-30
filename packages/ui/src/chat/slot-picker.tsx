import type { SlotOffer } from "@orvix-ai-crm/contracts";
import { Avatar } from "../components/avatar";
import { cn } from "../lib/cn";

/**
 * The slot picker (design-system §11, ADR-0018 D3): up to 6 server offers grouped by day. Day
 * headings and times use `Intl` in the slot's own zone and the brand's locale; the server's full
 * label stays the source of truth on the approval card. The agent is shown once when every offer
 * is theirs, otherwise on each time. Choosing a time opens the approval card at once.
 */

export function groupSlotsByDay(
  slots: readonly SlotOffer[],
  locale: string,
): { key: string; label: string; slots: SlotOffer[] }[] {
  const groups = new Map<string, { key: string; label: string; slots: SlotOffer[] }>();
  for (const slot of slots) {
    const zone = { timeZone: slot.timeZone };
    const key = new Intl.DateTimeFormat("en-CA", { ...zone, dateStyle: "short" }).format(
      Date.parse(slot.start),
    );
    let group = groups.get(key);
    if (group === undefined) {
      const label = new Intl.DateTimeFormat(locale, {
        ...zone,
        weekday: "long",
        month: "short",
        day: "numeric",
      }).format(Date.parse(slot.start));
      group = { key, label, slots: [] };
      groups.set(key, group);
    }
    group.slots.push(slot);
  }
  return [...groups.values()];
}

export function timeOfSlot(slot: SlotOffer, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    timeZone: slot.timeZone,
    hour: "numeric",
    minute: "2-digit",
  }).format(Date.parse(slot.start));
}

export interface SlotPickerProps {
  slots: readonly SlotOffer[];
  locale: string;
  /** The token currently chosen (its approval card is open). */
  selected?: string | null;
  disabled?: boolean;
  onPick?: (slot: SlotOffer) => void;
  /** Accessible name, e.g. "Available showing times". */
  label: string;
}

export function SlotPicker({ slots, locale, selected, disabled, onPick, label }: SlotPickerProps) {
  const groups = groupSlotsByDay(slots, locale);
  const resources = new Map(slots.map((s) => [s.resource.id, s.resource]));
  const single = resources.size === 1 ? [...resources.values()][0] : undefined;
  return (
    <section data-slot="slot-picker" aria-label={label} className="card grid w-full gap-3 p-3">
      {single ? (
        <div className="flex items-center gap-2.5">
          <Avatar name={single.name} src={single.avatarUrl} locale={locale} size="sm" />
          <p className="m-0 grid text-small leading-tight">
            <span className="font-[620] text-foreground">{single.name}</span>
            {single.roleTitle ? (
              <span className="text-caption text-muted-foreground">{single.roleTitle}</span>
            ) : null}
          </p>
        </div>
      ) : null}
      {groups.map((group) => (
        <fieldset key={group.key} className="m-0 grid min-w-0 gap-1.5 border-0 p-0">
          <legend className="mb-1.5 p-0 font-[620] text-foreground text-small">
            <bdi>{group.label}</bdi>
          </legend>
          <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
            {group.slots.map((slot) => {
              const chosen = slot.slotToken === selected;
              return (
                <li key={slot.slotToken}>
                  <button
                    type="button"
                    data-slot="slot-chip"
                    aria-pressed={chosen}
                    disabled={disabled}
                    onClick={() => onPick?.(slot)}
                    className={cn(
                      "inline-flex h-8 items-center gap-1.5 rounded-capsule border px-3 font-[560] text-small tabular-nums transition-[background-color,border-color,color] duration-(--d1) ease-standard pointer-coarse:h-11",
                      chosen
                        ? "border-transparent bg-primary text-primary-foreground"
                        : "border-border bg-surface text-foreground hover:border-primary-7 hover:bg-primary-2",
                      "disabled:cursor-not-allowed disabled:opacity-60",
                    )}
                  >
                    <bdi>{timeOfSlot(slot, locale)}</bdi>
                    {single ? null : (
                      <span className="text-caption opacity-80">
                        · {slot.resource.name.split(" ")[0]}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </fieldset>
      ))}
    </section>
  );
}
