import {
  LEAD_SORTS,
  LEAD_SOURCES,
  LEAD_STAGES,
  LEAD_URGENCIES,
} from "@orvix-ai-crm/contracts/values";
import {
  Button,
  Field,
  FieldLabel,
  Input,
  Segmented,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@orvix-ai-crm/ui";
import Columns3 from "lucide-react/icons/columns-3";
import Rows3 from "lucide-react/icons/rows-3";
import Search from "lucide-react/icons/search";
import { useEffect, useRef, useState } from "react";
import type { OrvixBrand } from "../shell/brand-types";
import { leadNoun, SOURCE_OPTION_LABELS, stageLabel, URGENCY_OPTION_LABELS } from "./format";
import { CLEARED, cleanQuery, isFiltered, type PipelinePatch, type PipelineSearch } from "./search";
import { SORT_LABELS } from "./table-view";

/**
 * The filter row and the view switcher (design-system §11 "Pipeline"). Every choice is written to
 * the URL (replacing the entry, no scroll reset), so reloads, Back and shared links keep it. The
 * search field waits 250 ms after typing stops.
 */

const ANY = "any";

export function ViewSwitch({
  view,
  onChange,
}: {
  view: "board" | "table";
  onChange: (view: "board" | "table") => void;
}) {
  return (
    <Segmented<"board" | "table">
      label="View"
      size="sm"
      value={view}
      onValueChange={onChange}
      options={[
        {
          value: "board",
          label: (
            <span className="inline-flex items-center gap-1.5">
              <Columns3 aria-hidden="true" className="size-3.5" />
              Board
            </span>
          ),
        },
        {
          value: "table",
          label: (
            <span className="inline-flex items-center gap-1.5">
              <Rows3 aria-hidden="true" className="size-3.5" />
              Table
            </span>
          ),
        },
      ]}
    />
  );
}

function FilterSelect<T extends string>({
  label,
  value,
  options,
  anyLabel,
  onChange,
  className,
}: {
  label: string;
  value: T | undefined;
  options: readonly { value: T; label: string }[];
  anyLabel?: string;
  onChange: (value: T | undefined) => void;
  className?: string;
}) {
  const items: Record<string, string> = {
    ...(anyLabel ? { [ANY]: anyLabel } : {}),
    ...Object.fromEntries(options.map((o) => [o.value, o.label])),
  };
  return (
    <Field className={className}>
      <FieldLabel className="text-small">{label}</FieldLabel>
      <Select
        value={value ?? ANY}
        items={items}
        onValueChange={(next) => onChange(next === ANY || next === null ? undefined : (next as T))}
      >
        <SelectTrigger data-filter={label}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {Object.entries(items).map(([key, text]) => (
            <SelectItem key={key} value={key}>
              {text}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  );
}

export function FilterBar({
  brand,
  search,
  onSearch,
}: {
  brand: OrvixBrand;
  search: PipelineSearch;
  onSearch: (patch: PipelinePatch) => void;
}) {
  const table = search.view === "table";
  const [text, setText] = useState(search.q ?? "");
  // The last query this field wrote to the URL: any other change (Clear filters, Back) is followed.
  const sent = useRef(search.q);
  useEffect(() => {
    if (search.q !== sent.current) {
      sent.current = search.q;
      setText(search.q ?? "");
    }
  }, [search.q]);
  useEffect(() => {
    const next = cleanQuery(text);
    if (next === sent.current) return;
    const timer = window.setTimeout(() => {
      sent.current = next;
      onSearch({ q: next });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [text, onSearch]);

  const noun = leadNoun(brand);
  return (
    <search aria-label={`Filter ${noun}`}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const next = cleanQuery(text);
          sent.current = next;
          onSearch({ q: next });
        }}
        className="flex flex-wrap items-end gap-3"
      >
        <Field className="min-w-0 flex-[1_1_14rem]">
          <FieldLabel className="text-small">Search {noun}</FieldLabel>
          <div className="relative">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              type="search"
              value={text}
              maxLength={80}
              autoComplete="off"
              placeholder="Name, email or what they want"
              onChange={(event) => setText(event.currentTarget.value)}
              className="ps-9!"
            />
          </div>
        </Field>
        <FilterSelect
          label="Urgency"
          value={search.urgency}
          anyLabel="Any urgency"
          options={LEAD_URGENCIES.map((u) => ({ value: u, label: URGENCY_OPTION_LABELS[u] }))}
          onChange={(urgency) => onSearch({ urgency })}
          className="w-[min(100%,10.5rem)]"
        />
        <FilterSelect
          label="Source"
          value={search.source}
          anyLabel="Any source"
          options={LEAD_SOURCES.map((s) => ({ value: s, label: SOURCE_OPTION_LABELS[s] }))}
          onChange={(source) => onSearch({ source })}
          className="w-[min(100%,10.5rem)]"
        />
        {table ? (
          <>
            <FilterSelect
              label="Stage"
              value={search.stage}
              anyLabel="Every stage"
              options={LEAD_STAGES.map((s) => ({ value: s, label: stageLabel(brand, s) }))}
              onChange={(stage) => onSearch({ stage })}
              className="w-[min(100%,11rem)]"
            />
            <FilterSelect
              label="Sort"
              value={search.sort ?? "recent"}
              options={LEAD_SORTS.map((s) => ({ value: s, label: SORT_LABELS[s] }))}
              onChange={(sort) => onSearch({ sort: sort === "recent" ? undefined : sort })}
              className="w-[min(100%,10.5rem)]"
            />
          </>
        ) : null}
        {isFiltered(search) ? (
          <Button type="button" variant="ghost" size="sm" onClick={() => onSearch(CLEARED)}>
            Clear filters
          </Button>
        ) : null}
      </form>
    </search>
  );
}
