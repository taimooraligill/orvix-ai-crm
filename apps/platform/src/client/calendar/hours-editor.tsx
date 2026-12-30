import type { Resource, WeeklyHours } from "@orvix-ai-crm/contracts";
import type { WeekdayKey } from "@orvix-ai-crm/core";
import {
  Avatar,
  Button,
  Checkbox,
  cn,
  Field,
  FieldError,
  FieldLabel,
  IconButton,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Skeleton,
  StatusBadge,
  Switch,
} from "@orvix-ai-crm/ui";
import { useQueryClient } from "@tanstack/react-query";
import CopyIcon from "lucide-react/icons/copy";
import Plus from "lucide-react/icons/plus";
import Trash2 from "lucide-react/icons/trash-2";
import { useEffect, useRef, useState } from "react";
import { ApiError } from "../api/client";
import type { OrvixBrand } from "../shell/brand-types";
import { term } from "../shell/brands";
import {
  EditorFooter,
  IconMessage,
  type LineMessage,
  MessageLine,
  ReloadMessage,
  SaveButton,
} from "../shell/editor-footer";
import { useEditorGuard } from "../shell/unsaved";
import { useCalendarEnv } from "./api";
import { EditorSheet, ErrorSummary, SheetEmpty, SwapNotice } from "./editor-parts";
import { clockText, zoneLine } from "./format";
import {
  checkHours,
  copyDay,
  type DayDraft,
  draftOfHours,
  emptyRange,
  type HoursDraft,
  type HoursIssue,
  hoursChangedSince,
  hoursDirty,
  hoursOf,
  MAX_RANGES,
  type RangeDraft,
  weekdayLong,
  weekdayOrder,
} from "./hours";
import { refreshAfterAvailability, writeAgent } from "./queries";
import type { CalendarSpec } from "./spec";
import { TimeField } from "./time-field";

/**
 * The hours editor (1.11b; ADR-0021 §18, B4, B8–B10; design-system §11 "Calendar"): a modal sheet
 * at `?hours=<agentKey>`, loaded on intent. Seven days from the locale's first one, each open or
 * closed, with up to 4 time ranges and "Copy to other days…". Checks on Save with an error summary;
 * nothing is sent without a change, and a stored time off the step grid stays until it's changed.
 *
 * It says "These hours changed since you opened them" only when they really did (compared, never
 * from the event), and never takes the new ones by itself: rows would move without input. It stays
 * open after Save, so what the save does to the page's layout lands when it closes.
 */

export interface HoursPreview {
  /** The form with these days changed. */
  draft?: (draft: HoursDraft) => HoursDraft;
  /** Checks run, as after Save. */
  check?: boolean;
  prompt?: boolean;
  /** The hours it "opened with", so the current ones read as changed elsewhere. */
  openedWith?: (hours: WeeklyHours) => WeeklyHours;
  failure?: boolean;
  /** Just saved as the guest's own copy. */
  saved?: boolean;
}

export interface HoursEditorProps {
  brand: OrvixBrand;
  spec: CalendarSpec;
  zone: string;
  /** The agent's key (`?hours=`). */
  agentKey: string;
  /** The agents the page knows, or `null` while they load. */
  resources: readonly Resource[] | null;
  open: boolean;
  phone: boolean;
  onClose: () => void;
  onSaved: (agent: Resource, wasInherited: boolean) => void;
  /** The person asked for the latest hours: the page may lay itself out again (B9). */
  onReload: () => void;
  focusAfterClose: () => HTMLElement | null;
  preview?: HoursPreview;
}

type Base = Pick<Resource, "weeklyHours" | "origin">;

const INHERITED = [
  "These hours come from the shared demo. Saving creates your own copy; other visitors keep seeing the original.",
  "Saved as your own copy. Other visitors keep seeing the original.",
];
const FAILED = "Your changes weren't saved. Try again in a moment.";
const OFFLINE = "Your changes weren't saved: check your connection and try again.";
const LABELS = ["Save as my copy", "Save"] as const;

export default function HoursEditor(props: HoursEditorProps) {
  const { brand, spec, zone, agentKey, resources, open, phone, onClose, preview } = props;
  const env = useCalendarEnv();
  const client = useQueryClient();
  const agent = resources?.find((r) => r.key === agentKey);
  const lower = (noun: string) => noun.toLocaleLowerCase(brand.locale);
  const agentNoun = lower(term(brand, "resource", 1));

  // The form: what it was opened with (or last saved), and the draft.
  const [base, setBase] = useState<Base | null>(null);
  const [draft, setDraft] = useState<HoursDraft | null>(null);
  /** The editor opened on inherited hours: the notice's place stays, whatever it says now. */
  const [wasInherited, setWasInherited] = useState(false);
  useEffect(() => {
    if (!agent || base !== null) return;
    const opened = preview?.openedWith?.(agent.weeklyHours) ?? agent.weeklyHours;
    setBase({ weeklyHours: opened, origin: agent.origin });
    const fresh = draftOfHours(opened);
    setDraft(preview?.draft?.(fresh) ?? fresh);
    setWasInherited(preview?.saved ?? agent.origin === "inherited");
  }, [agent, base, preview]);

  const [issues, setIssues] = useState<HoursIssue[]>([]);
  const [failure, setFailure] = useState<string | null>(preview?.failure ? FAILED : null);
  const [status, setStatus] = useState("");
  const [saving, setSaving] = useState(false);
  /** Reloads so far: each puts focus back on the title (the Reload link is gone). */
  const [reloads, setReloads] = useState(0);
  const summary = useRef<HTMLDivElement>(null);
  const dirty = draft !== null && base !== null && hoursDirty(draft, base.weeklyHours);
  const changed = !saving && base !== null && agent !== undefined && hoursChangedSince(base, agent);
  const guard = useEditorGuard({ dirty, param: "hours" });
  const prompt =
    guard.prompt ?? (preview?.prompt ? { keep: () => undefined, discard: () => undefined } : null);

  const order = weekdayOrder(spec.firstDay);
  // State pages: the checks as after Save, once the form is there.
  const ready = draft !== null;
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, when the draft first exists.
  useEffect(() => {
    if (preview?.check && draft) setIssues(checkHours(draft, spec, order));
  }, [preview?.check, ready]);

  const change = (day: WeekdayKey, next: DayDraft) => {
    setDraft((d) => (d ? { ...d, [day]: next } : d));
    // A fixed day stops complaining; the others keep their messages until Save checks again.
    setIssues((list) => list.filter((issue) => issue.day !== day));
    setStatus("");
    setFailure(null);
  };

  const save = async () => {
    if (!draft || !base || !agent) return;
    setFailure(null);
    const found = checkHours(draft, spec, order);
    setIssues(found);
    if (found.length > 0) {
      requestAnimationFrame(() => summary.current?.focus());
      return;
    }
    if (!dirty) {
      setStatus("No changes to save");
      return;
    }
    setSaving(true);
    try {
      const saved = await env.api.setHours(agent.id, { weeklyHours: hoursOf(draft) });
      // The page's copy first: compared with it, the editor's own save is never "changed elsewhere".
      writeAgent(client, saved);
      setBase({ weeklyHours: saved.weeklyHours, origin: saved.origin });
      setDraft(draftOfHours(saved.weeklyHours));
      setSaving(false);
      setStatus("");
      void refreshAfterAvailability(client);
      props.onSaved(saved, base.origin === "inherited");
    } catch (error) {
      setSaving(false);
      setFailure(error instanceof ApiError && error.code === "NETWORK" ? OFFLINE : FAILED);
    }
  };

  const reload = () => {
    if (!agent) return;
    setBase({ weeklyHours: agent.weeklyHours, origin: agent.origin });
    setDraft(draftOfHours(agent.weeklyHours));
    setWasInherited(agent.origin === "inherited");
    setIssues([]);
    setFailure(null);
    setStatus("These are the latest hours.");
    setReloads((n) => n + 1);
    props.onReload();
  };

  const own = preview?.saved === true || base?.origin === "own";
  const changedText = (interactive: boolean) => (
    <span className="flex flex-wrap items-center gap-x-3">
      <span>These hours changed since you opened them.</span>
      <Button
        variant="link"
        size="sm"
        className="px-0"
        tabIndex={interactive ? undefined : -1}
        onClick={interactive ? reload : undefined}
      >
        Reload
      </Button>
    </span>
  );
  // Both at once, in the room the line has anyway: a failure never hides the change, or the next Save
  // would replace someone's hours unseen (1.14a).
  const bothText = (onReload?: () => void) => (
    <ReloadMessage onReload={onReload}>
      <IconMessage>Not saved, and these hours changed since you opened them.</IconMessage>
    </ReloadMessage>
  );
  const message: LineMessage | null = failure
    ? {
        tone: "alert",
        text: changed ? bothText(reload) : <IconMessage>{failure}</IconMessage>,
      }
    : changed
      ? { tone: "status", text: changedText(true) }
      : status
        ? { tone: "status", text: status }
        : null;

  return (
    <EditorSheet
      slot="hours-editor"
      open={open}
      phone={phone}
      closeLabel="Close hours"
      shown={draft ? `form ${reloads}` : resources ? "missing" : "loading"}
      prompt={prompt}
      onClose={onClose}
      focusAfterClose={props.focusAfterClose}
      heading={
        agent ? (
          <span className="flex items-center gap-2.5">
            <Avatar name={agent.name} locale={brand.locale} size="sm" />
            <span className="min-w-0">Hours for {agent.name}</span>
          </span>
        ) : (
          `Hours for this ${agentNoun}`
        )
      }
      description="The weekly pattern. Time off and extra hours change single days."
      footer={
        draft ? (
          <EditorFooter
            line={
              <MessageLine
                hint={zoneLine(spec.locale, zone, env.now())}
                message={message}
                reserve={[
                  changedText(false),
                  <IconMessage key="offline">{OFFLINE}</IconMessage>,
                  bothText(),
                ]}
              />
            }
          >
            <SaveButton
              labels={LABELS}
              label={own ? LABELS[1] : LABELS[0]}
              loading={saving}
              onClick={() => void save()}
            />
            <Button variant="ghost" onClick={() => (prompt ? prompt.keep() : onClose())}>
              Cancel
            </Button>
          </EditorFooter>
        ) : null
      }
      // The row stays after "Save as my copy", so the late answer moves nothing under it.
      badges={
        wasInherited || !own ? (
          own ? (
            <StatusBadge tone="neutral">Your copy</StatusBadge>
          ) : (
            <StatusBadge tone="demo">From demo</StatusBadge>
          )
        ) : null
      }
    >
      {draft ? (
        <>
          {wasInherited ? <SwapNotice texts={INHERITED} shown={own ? 1 : 0} /> : null}
          {issues.length > 0 ? (
            <ErrorSummary
              ref={summary}
              issues={issues.map((issue) => ({
                field: issue.field,
                message: `${weekdayLong(spec.locale, issue.day)}: ${lowerFirst(issue.message)}`,
              }))}
            />
          ) : null}
          <div className="grid">
            {order.map((day) => (
              <DayRow
                key={day}
                day={day}
                order={order}
                spec={spec}
                draft={draft[day]}
                issues={issues.filter((issue) => issue.day === day)}
                onChange={(next) => change(day, next)}
                onCopy={(days) => {
                  setDraft((d) => (d ? copyDay(d, day, days) : d));
                  setIssues((list) => list.filter((issue) => !days.includes(issue.day)));
                  setFailure(null);
                  setStatus(
                    `Copied ${weekdayLong(spec.locale, day)} to ${days.length} ${days.length === 1 ? "day" : "days"}.`,
                  );
                }}
              />
            ))}
          </div>
        </>
      ) : resources ? (
        <SheetEmpty title={`We couldn't find this ${agentNoun}`}>
          The link may be wrong. Close this panel to see everyone's hours.
        </SheetEmpty>
      ) : (
        <div aria-hidden="true" className="grid gap-5">
          {["a", "b", "c", "d", "e"].map((k) => (
            <div key={k} className="grid gap-2">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-10 w-full rounded-control" />
            </div>
          ))}
        </div>
      )}
    </EditorSheet>
  );
}

const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

function DayRow({
  day,
  order,
  spec,
  draft,
  issues,
  onChange,
  onCopy,
}: {
  day: WeekdayKey;
  order: readonly WeekdayKey[];
  spec: CalendarSpec;
  draft: DayDraft;
  issues: readonly HoursIssue[];
  onChange: (next: DayDraft) => void;
  onCopy: (days: WeekdayKey[]) => void;
}) {
  const name = weekdayLong(spec.locale, day);
  const full = draft.ranges.length >= MAX_RANGES;
  const row = useRef<HTMLFieldSetElement>(null);
  const focus = (selector: string) =>
    requestAnimationFrame(() => row.current?.querySelector<HTMLElement>(selector)?.focus());
  const setRange = (at: number, patch: Partial<RangeDraft>) =>
    onChange({ ...draft, ranges: draft.ranges.map((r, i) => (i === at ? { ...r, ...patch } : r)) });
  return (
    <fieldset
      ref={row}
      data-hours-day={day}
      className="m-0 grid min-w-0 gap-2.5 border-0 border-hairline border-t px-0 py-3.5 first:border-t-0 first:pt-0"
    >
      <legend className="sr-only">{name}</legend>
      <div className="flex min-h-8 items-center justify-between gap-3">
        <span aria-hidden="true" className="font-[620] text-foreground text-ui">
          {name}
        </span>
        <span className="flex items-center gap-3">
          {draft.open ? null : <span className="text-muted-foreground text-small">Closed</span>}
          {/* biome-ignore lint/a11y/noLabelWithoutControl: Base UI's switch is the label's control. */}
          <label className="flex items-center gap-2 text-ui pointer-coarse:min-h-11">
            <Switch
              checked={draft.open}
              onCheckedChange={(open) => {
                onChange({
                  open,
                  // Its times come back when it's switched on again; a new day starts with one range.
                  ranges: open && draft.ranges.length === 0 ? [emptyRange()] : draft.ranges,
                });
                if (open) focus('[data-slot="time-picker-input"]');
              }}
            />
            Open
          </label>
        </span>
      </div>
      {draft.open ? (
        <>
          <ul className="m-0 grid list-none gap-2 p-0">
            {draft.ranges.map((range, i) => (
              <RangeRow
                key={range.id}
                name={name}
                field={`hours-${day}-${i}`}
                spec={spec}
                range={range}
                number={draft.ranges.length > 1 ? i + 1 : null}
                issues={issues.filter((issue) => issue.field.startsWith(`hours-${day}-${i}-`))}
                onChange={(patch) => setRange(i, patch)}
                onRemove={
                  draft.ranges.length > 1
                    ? () => {
                        onChange({ ...draft, ranges: draft.ranges.filter((_, at) => at !== i) });
                        focus("[data-add-range]");
                      }
                    : undefined
                }
              />
            ))}
          </ul>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <Button
              variant="ghost"
              size="sm"
              data-add-range=""
              aria-disabled={full || undefined}
              className="-ms-3 aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
              onClick={() => {
                if (full) return;
                const added = emptyRange();
                onChange({ ...draft, ranges: [...draft.ranges, added] });
                focus(`li:nth-child(${draft.ranges.length + 1}) [data-slot="time-picker-input"]`);
              }}
            >
              <Plus aria-hidden="true" />
              Add a time range
            </Button>
            <CopyDays day={day} name={name} order={order} spec={spec} onCopy={onCopy} />
            {full ? (
              <span className="text-muted-foreground text-small">
                Up to {MAX_RANGES} time ranges a day.
              </span>
            ) : null}
          </div>
        </>
      ) : null}
    </fieldset>
  );
}

function RangeRow({
  name,
  field,
  spec,
  range,
  number,
  issues,
  onChange,
  onRemove,
}: {
  name: string;
  field: string;
  spec: CalendarSpec;
  range: RangeDraft;
  number: number | null;
  issues: readonly HoursIssue[];
  onChange: (patch: Partial<RangeDraft>) => void;
  onRemove?: () => void;
}) {
  const which = number === null ? "" : `, range ${number}`;
  const label =
    range.from !== null && range.to !== null
      ? `Remove ${clockText(spec, range.from)} to ${clockText(spec, range.to)}`
      : "Remove this time range";
  const picker = (end: "from" | "to") => {
    const problem = issues.find((issue) => issue.field === `${field}-${end}`)?.message;
    return (
      // The field's parts sit in the row's own grid, so its error can use the whole width.
      <Field className="contents" invalid={problem !== undefined}>
        <FieldLabel className="sr-only">
          {`${name} ${end === "from" ? "start" : "end"} time${which}`}
        </FieldLabel>
        <TimeField
          id={`field-${field}-${end}`}
          spec={spec}
          value={range[end]}
          onChange={(value) => onChange({ [end]: value })}
          placeholder={end === "from" ? "Start" : "End"}
          className={cn("row-start-1 w-full", end === "from" ? "col-start-1" : "col-start-3")}
        />
        {problem ? (
          <FieldError match className="col-span-full">
            {problem}
          </FieldError>
        ) : null}
      </Field>
    );
  };
  return (
    <li className="grid grid-cols-[minmax(0,9rem)_auto_minmax(0,9rem)_1fr] items-center gap-x-2 gap-y-1.5 max-sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_auto]">
      {picker("from")}
      <span aria-hidden="true" className="col-start-2 row-start-1 text-muted-foreground">
        –
      </span>
      {picker("to")}
      {/* Its place is kept while there's one range, so the times don't change width. */}
      <span className="col-start-4 row-start-1 size-9 pointer-coarse:size-11">
        {onRemove ? (
          <IconButton label={label} onClick={onRemove}>
            <Trash2 aria-hidden="true" />
          </IconButton>
        ) : null}
      </span>
    </li>
  );
}

/** "Copy to other days…": a checkbox per day, then Copy (B8; a menu would close on Enter). */
function CopyDays({
  day,
  name,
  order,
  spec,
  onCopy,
}: {
  day: WeekdayKey;
  name: string;
  order: readonly WeekdayKey[];
  spec: CalendarSpec;
  onCopy: (days: WeekdayKey[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState<WeekdayKey[]>([]);
  const [none, setNone] = useState(false);
  const first = useRef<HTMLElement>(null);
  const others = order.filter((key) => key !== day);
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) {
          setChosen([]);
          setNone(false);
        }
      }}
    >
      <PopoverTrigger render={<Button variant="ghost" size="sm" />}>
        <CopyIcon aria-hidden="true" />
        Copy to other days…
      </PopoverTrigger>
      <PopoverContent
        align="start"
        aria-label={`Copy ${name} to other days`}
        initialFocus={first}
        data-slot="copy-days"
        className="w-64 gap-3"
      >
        <fieldset className="m-0 grid min-w-0 gap-0.5 border-0 p-0">
          <legend className="mb-1.5 p-0 font-[620] text-[0.9375rem] text-foreground">
            Copy {name} to
          </legend>
          {others.map((key, i) => (
            // biome-ignore lint/a11y/noLabelWithoutControl: Base UI's checkbox is the label's control.
            <label
              key={key}
              className="flex min-h-8 items-center gap-2.5 text-ui pointer-coarse:min-h-11"
            >
              <Checkbox
                ref={i === 0 ? first : undefined}
                checked={chosen.includes(key)}
                onCheckedChange={(on) => {
                  setNone(false);
                  setChosen((list) => (on ? [...list, key] : list.filter((k) => k !== key)));
                }}
              />
              {weekdayLong(spec.locale, key)}
            </label>
          ))}
        </fieldset>
        <p role="alert" className={cn("m-0 text-danger-text text-small", !none && "sr-only")}>
          {none ? "Choose at least one day" : ""}
        </p>
        <div className="flex gap-2">
          <Button
            size="sm"
            onClick={() => {
              if (chosen.length === 0) {
                setNone(true);
                return;
              }
              onCopy(others.filter((key) => chosen.includes(key)));
              setOpen(false);
            }}
          >
            Copy
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
