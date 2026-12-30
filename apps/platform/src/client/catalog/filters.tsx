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
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@orvix-ai-crm/ui";
import LayoutGrid from "lucide-react/icons/layout-grid";
import Rows3 from "lucide-react/icons/rows-3";
import Search from "lucide-react/icons/search";
import SlidersHorizontal from "lucide-react/icons/sliders-horizontal";
import X from "lucide-react/icons/x";
import { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from "react";
import { cleanQuery } from "../pipeline/search";
import type { OrvixBrand } from "../shell/brand-types";
import { filterChips, noun } from "./format";
import {
  availableSorts,
  type CatalogPatch,
  type CatalogSearch,
  type CatalogSort,
  clearedPatch,
  effectiveSort,
  formatRange,
  isFiltered,
  minimumThresholds,
  type PriceInterval,
  parseRange,
  type Range,
  rangeFields,
} from "./search";
import type { CatalogFieldSpec, CatalogSpec } from "./spec";
import { parseTypedNumber } from "./validate";

/**
 * The catalog's filter row (design-system §11 "Catalog"; ADR-0020 D2, D3): every control comes
 * from the vertical's spec, and every choice is written to the URL (replacing the entry). Text and
 * number fields apply 300 ms after typing stops; an invalid range shows an inline error and isn't
 * applied. Price fields and price sorts appear only once For sale or For rent is chosen (owner
 * note 1). Phones get the same controls in a bottom sheet.
 */

const ANY = "any";
const APPLY_MS = 300;

export const SORT_LABELS: Record<CatalogSort, string> = {
  relevance: "Best match",
  price_asc: "Price: low to high",
  price_desc: "Price: high to low",
  newest: "Newest",
};

export function ViewSwitch({
  view,
  onChange,
}: {
  view: "grid" | "table";
  onChange: (view: "grid" | "table") => void;
}) {
  return (
    <Segmented<"grid" | "table">
      label="View"
      size="sm"
      value={view}
      onValueChange={onChange}
      options={[
        {
          value: "grid",
          label: (
            <span className="inline-flex items-center gap-1.5">
              <LayoutGrid aria-hidden="true" className="size-3.5" />
              Grid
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

function ChoiceSelect<T extends string>({
  label,
  value,
  options,
  onChange,
  className,
  testId,
}: {
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
  className?: string;
  testId?: string;
}) {
  const items = Object.fromEntries(options.map((o) => [o.value, o.label]));
  return (
    <Field className={className}>
      <FieldLabel className="text-small">{label}</FieldLabel>
      <Select
        value={value}
        items={items}
        onValueChange={(next) => {
          if (next !== null) onChange(next as T);
        }}
      >
        <SelectTrigger data-filter={testId ?? label}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  );
}

/** A text field that writes to the URL 300 ms after typing stops, following outside changes. */
function useDebounced(value: string | undefined, write: (next: string | undefined) => void) {
  const [text, setText] = useState(value ?? "");
  const sent = useRef(value);
  useEffect(() => {
    if (value !== sent.current) {
      sent.current = value;
      setText(value ?? "");
    }
  }, [value]);
  const flush = (next: string) => {
    const clean = cleanQuery(next);
    if (clean === sent.current) return;
    sent.current = clean;
    write(clean);
  };
  useEffect(() => {
    const clean = cleanQuery(text);
    if (clean === sent.current) return;
    const timer = window.setTimeout(() => {
      sent.current = clean;
      write(clean);
    }, APPLY_MS);
    return () => window.clearTimeout(timer);
  }, [text, write]);
  return { text, setText, flush };
}

/**
 * Where a range's error goes. In the filter row the fields hand it to the status row under the
 * filters (beside the chips and the count, a line that is always there), so an error appearing or
 * clearing never moves the page; in the phone sheet it stays under the fields, where it is seen.
 */
const ErrorSlot = createContext<((id: string, message: string | undefined) => void) | null>(null);

function numberField(text: string): number | null | "invalid" {
  if (text.trim() === "") return null;
  const value = parseTypedNumber(text);
  return value === undefined ? "invalid" : value;
}

/**
 * Min and Max text fields for a wide range (price, area). A valid range is written 300 ms after
 * typing stops; min above max, or text that isn't a number, shows an inline error and removes the
 * filter (it isn't applied).
 */
function RangeFields({
  legend,
  value,
  unit,
  prefix,
  decimal,
  onChange,
  testId,
}: {
  legend: string;
  value: string | undefined;
  unit?: string;
  prefix?: string;
  decimal: boolean;
  onChange: (next: string | undefined) => void;
  testId: string;
}) {
  const range = parseRange(value);
  const [min, setMin] = useState(range?.min?.toString() ?? "");
  const [max, setMax] = useState(range?.max?.toString() ?? "");
  const sent = useRef(value);
  const errorId = useId();
  const lift = useContext(ErrorSlot);
  useEffect(() => {
    if (value !== sent.current) {
      sent.current = value;
      const r = parseRange(value);
      setMin(r?.min?.toString() ?? "");
      setMax(r?.max?.toString() ?? "");
    }
  }, [value]);
  const lo = numberField(min);
  const hi = numberField(max);
  const error =
    lo === "invalid" || hi === "invalid"
      ? `Enter ${legend.toLowerCase()} as numbers`
      : lo !== null && hi !== null && lo > hi
        ? "Min must not be more than max"
        : lo !== null && lo < 0
          ? `${legend} can't be negative`
          : undefined;
  useEffect(() => {
    const next =
      error !== undefined || lo === "invalid" || hi === "invalid"
        ? undefined
        : formatRange({ min: lo, max: hi } as Range);
    if (next === sent.current) return;
    const timer = window.setTimeout(() => {
      sent.current = next;
      onChange(next);
    }, APPLY_MS);
    return () => window.clearTimeout(timer);
  }, [lo, hi, error, onChange]);
  useEffect(() => {
    if (!lift) return;
    lift(
      errorId,
      error ? `${legend}: ${error.charAt(0).toLowerCase()}${error.slice(1)}` : undefined,
    );
    return () => lift(errorId, undefined);
  }, [lift, errorId, error, legend]);
  const affix = (text: string, where: "start" | "end") => (
    <span
      aria-hidden="true"
      className={`pointer-events-none absolute top-1/2 -translate-y-1/2 text-muted-foreground text-small ${where === "start" ? "start-3" : "end-3"}`}
    >
      {text}
    </span>
  );
  const input = (label: "Min" | "Max", text: string, set: (v: string) => void) => (
    <Field className="min-w-0 flex-1" invalid={error !== undefined}>
      <FieldLabel className="sr-only">{`${legend}, ${label === "Min" ? "minimum" : "maximum"}`}</FieldLabel>
      <div className="relative">
        {prefix ? affix(prefix, "start") : null}
        <Input
          type="text"
          inputMode={decimal ? "decimal" : "numeric"}
          autoComplete="off"
          spellCheck={false}
          placeholder={label}
          value={text}
          data-range={`${testId}.${label.toLowerCase()}`}
          aria-describedby={error ? errorId : undefined}
          onChange={(event) => set(event.currentTarget.value)}
          className={`${prefix ? "ps-7!" : ""} ${unit ? "pe-14!" : ""} tabular-nums`}
        />
        {unit ? affix(unit, "end") : null}
      </div>
    </Field>
  );
  return (
    <fieldset className="m-0 grid min-w-0 gap-1.5 border-0 p-0">
      <legend className="mb-1.5 p-0 font-[560] text-foreground text-small">{legend}</legend>
      <div className="flex items-start gap-2">
        {input("Min", min, setMin)}
        <span aria-hidden="true" className="pt-2.5 text-muted-foreground">
          –
        </span>
        {input("Max", max, setMax)}
      </div>
      {error && !lift ? (
        <p id={errorId} className="m-0 font-[520] text-danger-text text-small">
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}

function currencySymbol(spec: CatalogSpec): string {
  return (
    new Intl.NumberFormat(spec.locale, { style: "currency", currency: spec.currency })
      .formatToParts(0)
      .find((part) => part.type === "currency")?.value ?? spec.currency
  );
}

/** One range filter: the "N+" select or Min / Max fields (ADR-0020 D3). */
function RangeFilter({
  field,
  search,
  spec,
  onSearch,
}: {
  field: CatalogFieldSpec;
  search: CatalogSearch;
  spec: CatalogSpec;
  onSearch: (patch: CatalogPatch) => void;
}) {
  const param = `f.${field.key}` as const;
  const thresholds = minimumThresholds(field);
  if (thresholds) {
    const current = parseRange(search[param]);
    const value =
      current && current.max === null && current.min !== null ? String(current.min) : ANY;
    const options = [
      { value: ANY, label: "Any" },
      ...thresholds.map((k) => ({
        value: String(k),
        label: `${new Intl.NumberFormat(spec.locale).format(k)}+`,
      })),
    ];
    // A hand-edited range that isn't a threshold still shows, as its own option.
    if (current && value === ANY) options.push({ value: "custom", label: "Custom" });
    return (
      <ChoiceSelect
        label={field.label}
        value={current && value === ANY ? "custom" : value}
        options={options}
        testId={param}
        onChange={(next) => {
          if (next === "custom") return;
          onSearch({ [param]: next === ANY ? undefined : `${next}..` });
        }}
        className="w-[min(100%,8.5rem)]"
      />
    );
  }
  return (
    <div className="w-[min(100%,16rem)]">
      <RangeFields
        legend={field.label}
        value={search[param]}
        unit={"unit" in field ? field.unit : undefined}
        decimal={field.type === "number"}
        testId={param}
        onChange={(next) => onSearch({ [param]: next })}
      />
    </div>
  );
}

export interface FilterProps {
  brand: OrvixBrand;
  spec: CatalogSpec;
  search: CatalogSearch;
  onSearch: (patch: CatalogPatch) => void;
}

/** The interval switch, price and range filters, type and sort: the row on wide screens, the sheet on phones. */
function Controls({
  spec,
  search,
  onSearch,
  stacked,
}: Omit<FilterProps, "brand"> & { stacked: boolean }) {
  const interval = search.interval ?? ANY;
  const sorts = availableSorts(search);
  const width = (w: string) => (stacked ? "w-full" : w);
  return (
    <>
      <ChoiceSelect
        label="Type"
        value={search.category ?? ANY}
        options={[
          { value: ANY, label: "Any type" },
          ...spec.categories.map((c) => ({ value: c.key, label: c.label })),
        ]}
        onChange={(next) => onSearch({ category: next === ANY ? undefined : next })}
        className={width("w-[min(100%,11rem)]")}
        testId="category"
      />
      <div className="grid gap-1.5">
        <span aria-hidden="true" className="font-[560] text-foreground text-small">
          Show
        </span>
        {/* As high as the fields beside it, so its name stands in line with theirs (1.14a). */}
        <div
          className={
            stacked
              ? "grid"
              : "flex h-[max(1.5rem,calc(2.5rem*var(--space)))] items-center pointer-coarse:min-h-11"
          }
        >
          <Segmented<string>
            label={`Show ${spec.priceIntervals.one_time}, ${spec.priceIntervals.month} or any`}
            size="sm"
            value={interval}
            onValueChange={(next) => {
              const chosen = next === ANY ? undefined : (next as PriceInterval);
              const patch: CatalogPatch = { interval: chosen };
              if (chosen === undefined) {
                patch.price = undefined;
                if (search.sort === "price_asc" || search.sort === "price_desc")
                  patch.sort = undefined;
              }
              onSearch(patch);
            }}
            options={[
              { value: ANY, label: "Any" },
              { value: "one_time", label: spec.priceIntervals.one_time },
              { value: "month", label: spec.priceIntervals.month },
            ]}
          />
        </div>
      </div>
      {spec.filterFields.includes("price") ? (
        search.interval !== undefined ? (
          <div className={width("w-[min(100%,17rem)]")}>
            <RangeFields
              legend="Price"
              value={search.price}
              prefix={currencySymbol(spec)}
              decimal={false}
              testId="price"
              onChange={(next) => onSearch({ price: next })}
            />
          </div>
        ) : (
          <p
            data-slot="price-hint"
            className={`m-0 self-end pb-2 text-muted-foreground text-small ${stacked ? "" : "max-w-[15rem]"}`}
          >
            Choose {spec.priceIntervals.one_time} or {spec.priceIntervals.month} to filter or sort
            by price.
          </p>
        )
      ) : null}
      {rangeFields(spec).map((field) => (
        <RangeFilter
          key={field.key}
          field={field}
          search={search}
          spec={spec}
          onSearch={onSearch}
        />
      ))}
      <ChoiceSelect
        label="Sort"
        value={effectiveSort(search)}
        options={sorts.map((s) => ({ value: s, label: SORT_LABELS[s] }))}
        onChange={(next) =>
          onSearch({ sort: next === "newest" && search.q === undefined ? undefined : next })
        }
        className={width("w-[min(100%,11.5rem)]")}
        testId="sort"
      />
      {isFiltered(search) && !stacked ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => onSearch(clearedPatch(search))}
        >
          Clear filters
        </Button>
      ) : null}
    </>
  );
}

export function CatalogFilters({
  brand,
  spec,
  search,
  onSearch,
  phone,
  count,
}: FilterProps & { phone: boolean; count: string }) {
  const q = useDebounced(search.q, (next) => onSearch({ q: next }));
  const [sheet, setSheet] = useState(false);
  const many = noun(brand);
  const applied = filterChips(search, spec).filter((chip) => chip.key !== "q").length;
  // Range errors from the filter row, shown in the status row below (see `ErrorSlot`).
  const [errors, setErrors] = useState<ReadonlyMap<string, string>>(new Map());
  const report = useCallback((id: string, message: string | undefined) => {
    setErrors((prev) => {
      if (prev.get(id) === message) return prev;
      const next = new Map(prev);
      if (message === undefined) next.delete(id);
      else next.set(id, message);
      return next;
    });
  }, []);
  const searchField = (
    <Field className="min-w-0 flex-[1_1_14rem]">
      <FieldLabel className="text-small">Search {many}</FieldLabel>
      <div className="relative">
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          type="search"
          value={q.text}
          maxLength={80}
          autoComplete="off"
          placeholder="Title, street or neighborhood"
          onChange={(event) => q.setText(event.currentTarget.value)}
          className="ps-9!"
        />
      </div>
    </Field>
  );
  return (
    <search aria-label={`Filter ${many}`} className="grid gap-3">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          q.flush(q.text);
        }}
        className="flex flex-wrap items-end gap-3"
      >
        {searchField}
        {phone ? (
          <Button
            type="button"
            variant="smoked"
            onClick={() => setSheet(true)}
            data-slot="filters-open"
          >
            <SlidersHorizontal aria-hidden="true" />
            {applied > 0 ? `Filters (${applied})` : "Filters"}
          </Button>
        ) : (
          <ErrorSlot.Provider value={report}>
            <Controls spec={spec} search={search} onSearch={onSearch} stacked={false} />
          </ErrorSlot.Provider>
        )}
      </form>
      <div className="flex min-h-7 flex-wrap items-center gap-x-4 gap-y-2">
        {[...errors].map(([id, message]) => (
          <p key={id} id={id} role="alert" className="m-0 font-[520] text-danger-text text-small">
            {message}
          </p>
        ))}
        <FilterChips spec={spec} search={search} onSearch={onSearch} />
        <p
          role="status"
          data-slot="catalog-count"
          className="m-0 ms-auto text-muted-foreground text-small tabular-nums"
        >
          {count}
        </p>
      </div>
      {phone ? (
        <Sheet open={sheet} onOpenChange={setSheet}>
          <SheetContent side="bottom" closeLabel="Close filters" data-slot="filters-sheet">
            <SheetHeader>
              <SheetTitle>Filters</SheetTitle>
            </SheetHeader>
            <div className="grid gap-4">
              <Controls spec={spec} search={search} onSearch={onSearch} stacked />
            </div>
            <div className="sticky bottom-0 flex flex-wrap items-center gap-2 pt-2">
              <Button type="button" className="flex-1" onClick={() => setSheet(false)}>
                Show {count || many}
              </Button>
              {isFiltered(search) ? (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => onSearch(clearedPatch(search))}
                >
                  Clear filters
                </Button>
              ) : null}
            </div>
          </SheetContent>
        </Sheet>
      ) : null}
    </search>
  );
}

/** The applied filters as removable chips (one Tab stop each, named "Remove …"). */
function FilterChips({ spec, search, onSearch }: Omit<FilterProps, "brand">) {
  const chips = filterChips(search, spec);
  if (chips.length === 0) return null;
  return (
    <ul aria-label="Applied filters" className="m-0 flex list-none flex-wrap gap-1.5 p-0">
      {chips.map((chip) => (
        <li key={chip.key}>
          <button
            type="button"
            aria-label={`Remove ${chip.label}`}
            onClick={() => {
              const patch: CatalogPatch = { [chip.key]: undefined };
              if (chip.key === "interval") {
                patch.price = undefined;
                if (search.sort === "price_asc" || search.sort === "price_desc")
                  patch.sort = undefined;
              }
              onSearch(patch);
            }}
            className="hit-area inline-flex h-7 items-center gap-1.5 rounded-capsule border border-border bg-surface-2 ps-2.5 pe-2 text-caption text-foreground transition-[border-color] duration-(--d1) ease-standard hover:border-neutral-8 pointer-coarse:min-h-11"
          >
            {chip.label}
            <X aria-hidden="true" className="size-3.5 text-muted-foreground" />
          </button>
        </li>
      ))}
    </ul>
  );
}
