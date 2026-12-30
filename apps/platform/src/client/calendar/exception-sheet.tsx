import type { AvailabilityException, Booking, Resource } from "@orvix-ai-crm/contracts";
import {
  Avatar,
  Button,
  Checkbox,
  DemoNotice,
  Field,
  FieldError,
  FieldLabel,
  HoldToConfirm,
  Input,
  Radio,
  RadioGroup,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
  StatusBadge,
} from "@orvix-ai-crm/ui";
import { useQueries } from "@tanstack/react-query";
import ChevronRight from "lucide-react/icons/chevron-right";
import Trash2 from "lucide-react/icons/trash-2";
import TriangleAlert from "lucide-react/icons/triangle-alert";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { ApiError } from "../api/client";
import type { OrvixBrand } from "../shell/brand-types";
import { term } from "../shell/brands";
import {
  EditorFooter,
  IconMessage,
  type LineMessage,
  MessageLine,
  SaveButton,
} from "../shell/editor-footer";
import { demoNotice } from "../shell/site";
import { codePoints } from "../shell/text-rules";
import { useEditorGuard } from "../shell/unsaved";
import { useCalendarEnv } from "./api";
import { EditorSheet, ErrorSummary, type FormIssue, SheetEmpty } from "./editor-parts";
import {
  blankException,
  checkException,
  type DatePart,
  type DateParts,
  dateOrder,
  type ExceptionDraft,
  type ExceptionKind,
  NOTE_MAX,
  type Range,
  rangeOf,
  sameParts,
  showingsIn,
  warningWindows,
  withStart,
} from "./exception";
import { clientName, exceptionWhen, kindLabel, zoneLabel, zoneLine } from "./format";
import { stretchQuery } from "./queries";
import type { CalendarSpec } from "./spec";
import { TimeField } from "./time-field";

/**
 * The exception sheet (1.11b; ADR-0021 §19, B1, B2, B5; design-system §11 "Calendar"): a form at
 * `?exception=new`, and a read-only view with Delete at `?exception=<id>`. The contract has no
 * update, so a saved exception is changed by deleting it and adding a new one.
 *
 * Time off over booked showings warns and never blocks (D7): the form lists them as text at its
 * end, with a line beside Save; once saved, the sheet follows the new ID and links to them.
 */

export interface ExceptionPreview {
  draft?: Partial<ExceptionDraft>;
  /** Checks run, as after Save. */
  check?: boolean;
  failure?: boolean;
  /** The delete's in-place confirm. */
  confirmDelete?: boolean;
  /** It was here a moment ago, and was deleted elsewhere. */
  gone?: AvailabilityException;
}

export interface ShownWeek {
  from: string;
  to: string;
  bookings: readonly Booking[];
  exceptions: readonly AvailabilityException[];
}

export interface ExceptionSheetProps {
  brand: OrvixBrand;
  spec: CalendarSpec;
  zone: string;
  /** `new`, or an exception's ID. */
  id: string;
  open: boolean;
  phone: boolean;
  /** The agents the page knows, or `null` while they load. */
  resources: readonly Resource[] | null;
  /** The week the page shows, once it has loaded: where a saved exception is looked up. */
  week: ShownWeek | null;
  /** How a new one starts (B2): the button's kind, the chosen agent if any, and a day. */
  start: { kind: ExceptionKind; agentKey: string | undefined; date: string };
  /** Showings waiting to be cancelled don't count as booked. */
  hidden: (id: string) => boolean;
  onClose: () => void;
  onSaved: (exception: AvailabilityException, agent: Resource) => void;
  onDelete: (exception: AvailabilityException, agent: Resource) => void;
  onOpenBooking: (id: string) => void;
  focusAfterClose: () => HTMLElement | null;
  preview?: ExceptionPreview;
}

const WARNING_DELAY_MS = 300;
const FAILED = "It wasn't saved. Try again in a moment.";
const OFFLINE = "It wasn't saved: check your connection and try again.";
const SAVE_LABELS = ["Add time off", "Add extra hours"] as const;

const sameDraft = (a: ExceptionDraft, b: ExceptionDraft): boolean =>
  a.kind === b.kind &&
  a.resourceId === b.resourceId &&
  sameParts(a.start, b.start) &&
  sameParts(a.end, b.end) &&
  a.startTime === b.startTime &&
  a.endTime === b.endTime &&
  a.allDay === b.allDay &&
  a.note === b.note;

export default function ExceptionSheet(props: ExceptionSheetProps) {
  const { brand, spec, zone, id, open, phone, resources, week, start, onClose, preview } = props;
  const env = useCalendarEnv();
  const now = env.now();
  const isNew = id === "new";
  const lower = (noun: string) => noun.toLocaleLowerCase(brand.locale);
  const agentNoun = lower(term(brand, "resource", 1));
  const showing = (n: number) =>
    lower(n === 1 ? term(brand, "booking", 1) : term(brand, "booking"));

  // ── A new one: the form ──
  const startAgent = resources?.find((r) => r.key === start.agentKey)?.id ?? null;
  const [base, setBase] = useState(() => blankException(start.kind, startAgent, start.date));
  const [draft, setDraft] = useState<ExceptionDraft>(() => ({ ...base, ...preview?.draft }));
  useEffect(() => {
    // A direct link knows the agent once the agents have loaded.
    if (startAgent === null || base.resourceId !== null) return;
    setBase((b) => ({ ...b, resourceId: startAgent }));
    setDraft((d) => (d.resourceId === null ? { ...d, resourceId: startAgent } : d));
  }, [startAgent, base.resourceId]);
  const dirty = isNew && !sameDraft(draft, base);
  const [issues, setIssues] = useState<FormIssue[]>([]);
  const [failure, setFailure] = useState<string | null>(preview?.failure ? FAILED : null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const summary = useRef<HTMLDivElement>(null);
  const guard = useEditorGuard({ dirty, param: "exception" });
  const article = /^[aeiou]/i.test(agentNoun) ? "an" : "a";
  const context = { clock: spec, zone, now, who: `${article} ${agentNoun}` };

  // biome-ignore lint/correctness/useExhaustiveDependencies: state pages only, once.
  useEffect(() => {
    if (!preview?.check) return;
    const result = checkException(draft, context);
    if (!result.ok) setIssues(result.issues);
  }, [preview?.check]);

  const change = (next: Partial<ExceptionDraft>, clears: (field: string) => boolean) => {
    setDraft((d) => ({ ...d, ...next }));
    setIssues((list) => list.filter((issue) => !clears(issue.field)));
    setFailure(null);
  };

  // ── A saved one: found in the shown week, or what this sheet just saved or last showed ──
  const known = useRef<AvailabilityException | null>(preview?.gone ?? null);
  const found = isNew ? undefined : week?.exceptions.find((e) => e.id === id);
  if (found) known.current = found;
  const last = known.current?.id === id ? known.current : null;
  const saved = found ?? (week === null ? last : null);
  const gone = !isNew && !saved && last !== null && !deleting ? last : null;
  const view = saved ?? (deleting ? last : null);
  const agentOf = (exception: AvailabilityException) =>
    resources?.find((r) => r.id === exception.resourceId);

  // ── The showings booked in the time off (D7, B5) ──
  const formRange = isNew && draft.kind === "blackout" ? rangeOf(draft, zone) : null;
  const viewRange =
    view?.kind === "blackout" ? { start: Date.parse(view.start), end: Date.parse(view.end) } : null;
  const settled = useSettledRange(formRange, preview ? 0 : WARNING_DELAY_MS);
  const range = isNew ? settled : viewRange;
  const booked = useBooked({
    spec,
    zone,
    week,
    range,
    agentId: (isNew ? draft.resourceId : view?.resourceId) ?? null,
    hidden: props.hidden,
  });
  const n = booked.showings.length;
  const sum = `${n} ${showing(n)} ${n === 1 ? "is" : "are"} booked in this time.`;

  const save = async () => {
    setFailure(null);
    const result = checkException(draft, context);
    if (!result.ok) {
      setIssues(result.issues);
      requestAnimationFrame(() => summary.current?.focus());
      return;
    }
    setIssues([]);
    setSaving(true);
    try {
      const exception = await env.api.addException(result.body);
      known.current = exception;
      setSaving(false);
      const agent = agentOf(exception);
      // The page follows the new ID now, before the form re-renders as its view: stop guarding.
      guard.release();
      if (agent) props.onSaved(exception, agent);
    } catch (error) {
      setSaving(false);
      setFailure(error instanceof ApiError && error.code === "NETWORK" ? OFFLINE : FAILED);
    }
  };

  const issueFor = (test: (field: string) => boolean) => issues.find((i) => test(i.field));
  const prompt = guard.prompt;
  const agent = view ? agentOf(view) : undefined;
  const list = (link: boolean) => (
    <Booked
      brand={brand}
      showings={booked.showings}
      text={`${sum} ${n === 1 ? "It stays booked; cancel or move it" : "They stay booked; cancel or move them"} separately.`}
      onOpen={link ? props.onOpenBooking : undefined}
    />
  );

  let shown: string;
  let heading: ReactNode;
  let description: ReactNode;
  let badges: ReactNode;
  let footer: ReactNode;
  let body: ReactNode;
  if (isNew) {
    shown = "form";
    heading = draft.kind === "blackout" ? "Add time off" : "Add extra hours";
    description =
      draft.kind === "blackout"
        ? `Times when ${article} ${agentNoun} can't be booked.`
        : `Times when ${article} ${agentNoun} can be booked outside the weekly hours.`;
    const message: LineMessage | null = failure
      ? { tone: "alert", text: <IconMessage>{failure}</IconMessage> }
      : n > 0
        ? { tone: "status", text: <IconMessage>{sum}</IconMessage> }
        : null;
    footer = (
      <EditorFooter
        line={
          <MessageLine
            hint={zoneLine(spec.locale, zone, now)}
            message={message}
            reserve={[
              <IconMessage key="offline">{OFFLINE}</IconMessage>,
              <IconMessage key="sum">{`20 ${showing(2)} are booked in this time.`}</IconMessage>,
            ]}
          />
        }
      >
        <SaveButton
          labels={SAVE_LABELS}
          label={SAVE_LABELS[draft.kind === "blackout" ? 0 : 1]}
          loading={saving}
          onClick={() => void save()}
        />
        <Button variant="ghost" onClick={() => (prompt ? prompt.keep() : onClose())}>
          Cancel
        </Button>
      </EditorFooter>
    );
    const notice = demoNotice(brand, "record");
    body = (
      <>
        {issues.length > 0 ? <ErrorSummary ref={summary} issues={issues} /> : null}
        <RadioGroup
          aria-label="What to add"
          value={draft.kind}
          onValueChange={(kind) =>
            change({ kind: kind as ExceptionKind }, (f) => f.endsWith("-time"))
          }
          className="flex flex-wrap gap-x-5 gap-y-1"
        >
          {(["blackout", "extra"] as const).map((kind) => (
            // biome-ignore lint/a11y/noLabelWithoutControl: Base UI's radio is the label's control.
            <label key={kind} className="flex items-center gap-2 text-ui pointer-coarse:min-h-11">
              <Radio value={kind} /> {kindLabel(kind)}
            </label>
          ))}
        </RadioGroup>
        <AgentField
          brand={brand}
          resources={resources}
          value={draft.resourceId}
          placeholder={`Choose ${article} ${agentNoun}`}
          problem={issueFor((f) => f === "agent")?.message}
          onChange={(resourceId) => change({ resourceId }, (f) => f === "agent")}
        />
        {draft.kind === "blackout" ? (
          // biome-ignore lint/a11y/noLabelWithoutControl: Base UI's checkbox is the label's control.
          <label className="flex items-center gap-2.5 text-ui pointer-coarse:min-h-11">
            <Checkbox
              checked={draft.allDay}
              onCheckedChange={(allDay) => change({ allDay }, (f) => f.endsWith("-time"))}
            />
            All day
          </label>
        ) : null}
        {(["start", "end"] as const).map((which) => (
          <Moment
            key={which}
            which={which}
            spec={spec}
            parts={draft[which]}
            time={draft[`${which}Time`]}
            timed={!(draft.allDay && draft.kind === "blackout")}
            dateIssue={issueFor((f) => f.startsWith(`${which}-`) && !f.endsWith("-time"))}
            timeProblem={issueFor((f) => f === `${which}-time`)?.message}
            onDate={(parts) =>
              change(which === "start" ? withStart(draft, parts) : { end: parts }, (f) =>
                /^(?:start|end)-/.test(f),
              )
            }
            onTime={(value) =>
              change({ [`${which}Time`]: value }, (f) => f === `${which}-time` || f === "end-time")
            }
          />
        ))}
        <div className="grid gap-2">
          {notice ? <DemoNotice id="note-notice">{notice}</DemoNotice> : null}
          <Field invalid={issueFor((f) => f === "note") !== undefined}>
            <FieldLabel className="flex items-center gap-2">
              Note (optional)
              <span
                aria-hidden="true"
                className={`ms-auto font-normal tabular-nums ${codePoints(draft.note) > NOTE_MAX ? "text-danger-text" : "text-muted-foreground"}`}
              >
                {codePoints(draft.note).toLocaleString(spec.locale)} /{" "}
                {NOTE_MAX.toLocaleString(spec.locale)}
              </span>
            </FieldLabel>
            <Input
              id="field-note"
              autoComplete="off"
              value={draft.note}
              onChange={(event) => change({ note: event.currentTarget.value }, (f) => f === "note")}
              aria-describedby={notice ? "note-notice" : undefined}
            />
            {issueFor((f) => f === "note") ? (
              <FieldError match>{issueFor((f) => f === "note")?.message}</FieldError>
            ) : null}
          </Field>
        </div>
        {/* Last, so a late answer has nothing below it to move (B5). */}
        {n > 0 ? (
          list(false)
        ) : booked.checking ? (
          <p className="m-0 text-muted-foreground text-small">Checking for booked {showing(2)}…</p>
        ) : booked.failed ? (
          <p className="m-0 text-muted-foreground text-small">
            Couldn't check for booked {showing(2)}. You can still save.
          </p>
        ) : null}
      </>
    );
  } else if (view && agent) {
    const label = kindLabel(view.kind);
    const ended = Date.parse(view.end) <= now;
    const begun = Date.parse(view.start) <= now;
    shown = "view";
    heading = `${label} for ${agent.name}`;
    description = exceptionWhen(spec, zone, view, now);
    badges = ended ? (
      <StatusBadge tone="neutral">Ended</StatusBadge>
    ) : begun ? (
      <StatusBadge tone="neutral">In progress</StatusBadge>
    ) : null;
    footer = (
      <div
        data-toast-footer=""
        className="flex items-center gap-2 border-hairline border-t bg-surface px-5 py-3"
      >
        <Button variant="smoked" onClick={onClose}>
          Close
        </Button>
      </div>
    );
    body = (
      <>
        <dl className="m-0 grid grid-cols-[auto_1fr] items-center gap-x-5 gap-y-3 text-ui">
          <dt className="text-muted-foreground text-small">{term(brand, "resource", 1)}</dt>
          <dd className="m-0 flex items-center gap-2 text-foreground">
            <Avatar name={agent.name} locale={brand.locale} size="sm" />
            {agent.name}
          </dd>
          <dt className="text-muted-foreground text-small">Note</dt>
          <dd dir="auto" className="align-with-page m-0 break-words text-foreground">
            {view.note ?? <span className="text-muted-foreground">None</span>}
          </dd>
          <dt className="text-muted-foreground text-small">Time zone</dt>
          <dd className="m-0 text-foreground">{zoneLabel(spec.locale, zone, now)}</dd>
        </dl>
        {ended ? (
          <p className="m-0 text-muted-foreground text-small">
            {view.kind === "blackout"
              ? "This time off has ended, so it can't be deleted."
              : "These extra hours have ended, so they can't be deleted."}
          </p>
        ) : (
          <section
            aria-labelledby="delete-exception"
            className="grid gap-2 border-hairline border-t pt-5"
          >
            <h3
              id="delete-exception"
              className="m-0 flex items-center gap-2 font-[620] text-foreground text-ui"
            >
              <Trash2 aria-hidden="true" className="size-4 text-danger-text" />
              Delete {lower(label)}
            </h3>
            <p className="m-0 text-muted-foreground text-small">
              To change {view.kind === "blackout" ? "it" : "them"}, delete{" "}
              {view.kind === "blackout" ? "it and add a new one" : "them and add new ones"}. You can
              undo for a few seconds.
            </p>
            <HoldToConfirm
              label={`Delete ${lower(label)}`}
              question={`Delete ${lower(label)}?`}
              cancelLabel={`Keep ${lower(label)}`}
              hint="Hold to delete now, or press once to confirm."
              previewConfirm={preview?.confirmDelete}
              onConfirm={() => {
                setDeleting(true);
                props.onDelete(view, agent);
              }}
            />
          </section>
        )}
        {n > 0 ? list(true) : null}
      </>
    );
  } else {
    const loading = gone === null && (week === null || resources === null);
    shown = gone ? "gone" : loading ? "loading" : "missing";
    heading = gone ? kindLabel(gone.kind) : "Time off or extra hours";
    description = gone
      ? exceptionWhen(spec, zone, gone, now)
      : `One change to ${article} ${agentNoun}'s hours.`;
    footer = (
      <div
        data-toast-footer=""
        className="flex items-center gap-2 border-hairline border-t bg-surface px-5 py-3"
      >
        <Button variant="smoked" onClick={onClose}>
          Close
        </Button>
      </div>
    );
    body = gone ? (
      <SheetEmpty takesFocus title={goneText(gone.kind)}>
        {gone.kind === "blackout" ? "It was" : "They were"} deleted elsewhere.
      </SheetEmpty>
    ) : loading ? (
      <div aria-hidden="true" className="grid gap-4">
        <Skeleton className="h-5 w-56" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
      </div>
    ) : (
      <SheetEmpty title="We couldn't find this in the week shown">
        It may have been deleted, or the link is for another week.
      </SheetEmpty>
    );
  }

  return (
    <EditorSheet
      slot="exception-sheet"
      open={open}
      phone={phone}
      closeLabel="Close"
      shown={shown}
      prompt={prompt}
      onClose={onClose}
      closing={deleting}
      focusAfterClose={props.focusAfterClose}
      heading={heading}
      description={description}
      badges={badges}
      footer={footer}
      announce={gone ? `${goneText(gone.kind)}.` : undefined}
    >
      {body}
    </EditorSheet>
  );
}

const goneText = (kind: ExceptionKind): string =>
  kind === "blackout" ? "This time off no longer exists" : "These extra hours no longer exist";

/** The form's range once it has stayed the same for a moment; `null` at once when it isn't valid. */
function useSettledRange(range: Range | null, delayMs: number): Range | null {
  const key = range === null ? null : `${range.start}|${range.end}`;
  const [settled, setSettled] = useState<string | null>(delayMs === 0 ? key : null);
  useEffect(() => {
    if (key === null || delayMs === 0) {
      setSettled(key);
      return;
    }
    const timer = window.setTimeout(() => setSettled(key), delayMs);
    return () => window.clearTimeout(timer);
  }, [key, delayMs]);
  return key !== null && settled === key ? range : null;
}

/** The agent's booked showings in a range: the shown week's, plus whatever lies outside it. */
function useBooked({
  spec,
  zone,
  week,
  range,
  agentId,
  hidden,
}: {
  spec: CalendarSpec;
  zone: string;
  week: ShownWeek | null;
  range: Range | null;
  agentId: string | null;
  hidden: (id: string) => boolean;
}): { showings: Booking[]; checking: boolean; failed: boolean } {
  const env = useCalendarEnv();
  const now = env.now();
  const windows =
    range === null || agentId === null ? [] : warningWindows(range, now, spec.horizonDays, zone);
  const inWeek = ([from, to]: [string, string]) =>
    week !== null && from >= week.from && to <= week.to;
  const answers = useQueries({
    queries: windows.filter((w) => !inWeek(w)).map(([from, to]) => stretchQuery(env, from, to)),
  });
  if (range === null || agentId === null) return { showings: [], checking: false, failed: false };
  const rows = [
    ...(windows.some(inWeek) ? (week?.bookings ?? []) : []),
    ...answers.flatMap((answer) => answer.data?.bookings ?? []),
  ];
  return {
    showings: showingsIn(rows, agentId, range, now, hidden),
    checking: answers.some((answer) => answer.isPending),
    failed: answers.some((answer) => answer.isError),
  };
}

/** The showings a time off covers: text while it's unsaved, links once it's saved (B5). */
function Booked({
  brand,
  showings,
  text,
  onOpen,
}: {
  brand: OrvixBrand;
  showings: readonly Booking[];
  text: string;
  onOpen?: (id: string) => void;
}) {
  const clientNoun = term(brand, "lead", 1);
  const row = (booking: Booking) => (
    <>
      <span className="font-[560] text-foreground tabular-nums">
        <bdi>{booking.label}</bdi>
      </span>
      <span dir="auto" className="align-with-page truncate text-muted-foreground">
        {clientName(booking, clientNoun, brand.locale)}
        {booking.catalogItem ? ` · ${booking.catalogItem.title}` : ""}
      </span>
    </>
  );
  return (
    <section
      aria-label={`Booked ${term(brand, "booking").toLocaleLowerCase(brand.locale)}`}
      data-slot="booked-showings"
      className="grid gap-2 rounded-control border border-warning bg-surface-2 p-3 text-small"
    >
      <p className="m-0 flex items-start gap-2 text-foreground">
        <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        <span>{text}</span>
      </p>
      <ul className="m-0 grid list-none gap-1 p-0">
        {showings.map((booking) => (
          <li key={booking.id}>
            {onOpen ? (
              <button
                type="button"
                data-open-from-exception={booking.id}
                onClick={() => onOpen(booking.id)}
                className="flex min-h-11 w-full items-center gap-2 rounded-[8px] px-2 py-1 text-start hover:bg-neutral-3"
              >
                <span className="grid min-w-0 flex-1">{row(booking)}</span>
                <ChevronRight
                  aria-hidden="true"
                  className="size-4 shrink-0 text-muted-foreground rtl:-scale-x-100"
                />
              </button>
            ) : (
              <span className="grid px-2 py-1">{row(booking)}</span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function AgentField({
  brand,
  resources,
  value,
  placeholder,
  problem,
  onChange,
}: {
  brand: OrvixBrand;
  resources: readonly Resource[] | null;
  value: string | null;
  placeholder: string;
  problem: string | undefined;
  onChange: (id: string) => void;
}) {
  const agents = resources ?? [];
  return (
    <Field invalid={problem !== undefined}>
      <FieldLabel>{term(brand, "resource", 1)}</FieldLabel>
      <Select
        value={value}
        items={Object.fromEntries(agents.map((a) => [a.id, a.name]))}
        onValueChange={(next) => {
          if (typeof next === "string") onChange(next);
        }}
      >
        <SelectTrigger id="field-agent" className="sm:max-w-72">
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent>
          {agents.map((agent) => (
            <SelectItem key={agent.id} value={agent.id} label={agent.name}>
              <span className="flex min-w-0 items-center gap-2">
                <Avatar name={agent.name} locale={brand.locale} size="sm" className="size-5" />
                <span className="truncate">{agent.name}</span>
              </span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {problem ? <FieldError match>{problem}</FieldError> : null}
    </Field>
  );
}

const PART_LABELS: Record<DatePart, string> = { day: "Day", month: "Month", year: "Year" };

/** A start or an end: GOV.UK's three date fields in the locale's order, then the time. */
function Moment({
  which,
  spec,
  parts,
  time,
  timed,
  dateIssue,
  timeProblem,
  onDate,
  onTime,
}: {
  which: "start" | "end";
  spec: CalendarSpec;
  parts: DateParts;
  time: string | null;
  timed: boolean;
  dateIssue: FormIssue | undefined;
  timeProblem: string | undefined;
  onDate: (parts: DateParts) => void;
  onTime: (time: string | null) => void;
}) {
  const word = which === "start" ? "Start" : "End";
  return (
    <div className="flex flex-wrap items-start gap-x-5 gap-y-3">
      <fieldset className="m-0 min-w-0 border-0 p-0">
        <legend className="mb-1.5 p-0 font-[560] text-foreground text-ui">{word} date</legend>
        <div className="grid grid-cols-[3.75rem_3.75rem_5rem] gap-x-2 gap-y-1">
          {dateOrder(spec.locale).map((part, i) => {
            const wrong = dateIssue?.field === `${which}-${part}`;
            return (
              // The parts share one grid, so the problem runs under all three.
              <Field key={part} className="contents" invalid={wrong}>
                <FieldLabel
                  className="row-start-1 font-normal text-muted-foreground text-small"
                  style={{ gridColumnStart: i + 1 }}
                >
                  {PART_LABELS[part]}
                </FieldLabel>
                <Input
                  id={`field-${which}-${part}`}
                  inputMode="numeric"
                  autoComplete="off"
                  spellCheck={false}
                  value={parts[part]}
                  onChange={(event) => onDate({ ...parts, [part]: event.currentTarget.value })}
                  className="row-start-2 tabular-nums"
                  style={{ gridColumnStart: i + 1 }}
                />
                {wrong ? (
                  <FieldError match className="col-span-full row-start-3">
                    {dateIssue.message}
                  </FieldError>
                ) : null}
              </Field>
            );
          })}
        </div>
      </fieldset>
      {timed ? (
        <Field invalid={timeProblem !== undefined} className="gap-1.5">
          <FieldLabel>{word} time</FieldLabel>
          {/* Level with the date's fields, which have a label of their own above them. */}
          <span aria-hidden="true" className="-mb-0.5 h-[1lh] text-small max-sm:hidden" />
          <TimeField
            id={`field-${which}-time`}
            spec={spec}
            value={time}
            onChange={onTime}
            placeholder="Time"
          />
          {timeProblem ? (
            <FieldError match className="max-w-44">
              {timeProblem}
            </FieldError>
          ) : null}
        </Field>
      ) : null}
    </div>
  );
}
