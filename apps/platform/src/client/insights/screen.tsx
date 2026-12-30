import type {
  EvalRunSummary,
  EvalRunsResponse,
  InsightsPeriod,
  InsightsSummary,
  InsightsWindow,
  ToolName,
} from "@orvix-ai-crm/contracts";
import { INSIGHTS_MIN_COUNT } from "@orvix-ai-crm/contracts/values";
import { Button, Card, cn, Segmented, Skeleton, StatusBadge } from "@orvix-ai-crm/ui";
import { useQuery } from "@tanstack/react-query";
import CircleAlert from "lucide-react/icons/circle-alert";
import { type ReactNode, useId, useMemo } from "react";
import { zoneLabel } from "../calendar/format";
import type { OrvixBrand } from "../shell/brand-types";
import { term } from "../shell/brands";
import { AssistantOrb } from "../shell/panels";
import { useInsightsApi } from "./api";
import { type Series, TimeChart } from "./chart";
import {
  COUNT_STEPS,
  datesOf,
  dayPoints,
  MS_STEPS,
  type Numbers,
  numbersOf,
  plural,
  runPoints,
  WINDOW_DAYS,
} from "./format";
import { summaryQuery, testRunsQuery } from "./queries";

/**
 * The Insights page (1.12; ADR-0022, design-system §14): one sentence, whose numbers these are, then
 * "Is it useful?", "Is it fast?", "Is it right?", with the technical names last. Two requests load,
 * fail and retry apart. Loading and failing keep the loaded page's structure, so nothing jumps, and
 * the notes are short enough to stay on their lines when the assistant opens beside them.
 */

type Phase = "loading" | "failed" | "ready";

export interface InsightsScreenProps {
  brand: OrvixBrand;
  window: InsightsWindow;
  onWindow: (window: InsightsWindow) => void;
  /** Opens the assistant (the empty page's one action). */
  onTalk: () => void;
  header: (actions: ReactNode) => ReactNode;
}

export function InsightsScreen({ brand, window, onWindow, onTalk, header }: InsightsScreenProps) {
  const api = useInsightsApi();
  const summary = useQuery(summaryQuery(api, window));
  const runs = useQuery(testRunsQuery(api));
  const data = summary.data;
  const numbers = useMemo(() => numbersOf(brand.locale), [brand.locale]);
  const tests = {
    brand,
    numbers,
    runs: runs.data,
    phase: phaseOf(runs),
    onRetry: () => void runs.refetch(),
  };

  let body: ReactNode;
  if (data && isQuiet(data.current)) {
    body = (
      <>
        <Nothing brand={brand} data={data} numbers={numbers} onTalk={onTalk} onWindow={onWindow} />
        <Section title="Is it right?" lead={TESTS_LEAD}>
          <Tests {...tests} />
        </Section>
      </>
    );
  } else {
    body = (
      <Loaded
        brand={brand}
        numbers={numbers}
        data={data}
        phase={phaseOf(summary)}
        window={window}
        onRetry={() => void summary.refetch()}
        latestRun={runs.data?.live[0]}
        runsPhase={phaseOf(runs)}
        tests={<Tests {...tests} />}
      />
    );
  }

  return (
    <div data-insights="" className="grid grid-cols-1 gap-6">
      {header(
        <Segmented
          label="Days shown"
          size="sm"
          value={window}
          onValueChange={onWindow}
          options={[
            { value: "7d", label: "7 days" },
            { value: "30d", label: "30 days" },
          ]}
        />,
      )}
      <div
        aria-busy={summary.isFetching && summary.isPlaceholderData}
        className={cn(
          // One column of the page's width, never its content's: loading it was 10 px too wide at 320 px.
          "grid grid-cols-1 gap-8 transition-opacity duration-(--d2) ease-standard",
          summary.isPlaceholderData && "opacity-50",
        )}
      >
        {body}
      </div>
    </div>
  );
}

const phaseOf = (query: { data?: unknown; isError: boolean }): Phase =>
  query.data !== undefined ? "ready" : query.isError ? "failed" : "loading";

const bookingsOf = (period: InsightsPeriod) => period.bookings.byAssistant + period.bookings.picked;
const repliesOf = ({ replies }: InsightsPeriod) =>
  replies.finished + replies.stopped + replies.failed;
/** Nothing at all in the window (a conversation from before midnight can still book after it). */
const isQuiet = (period: InsightsPeriod) =>
  period.conversations + bookingsOf(period) + repliesOf(period) === 0;

const TESTS_LEAD =
  "Tests ask the live assistant the same questions again and again. Replay checks use recorded answers.";

// ── The parts ──

function Section({ title, lead, children }: { title: string; lead: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="grid grid-cols-1 gap-3">
      <div className="grid gap-0.5">
        <h2 id={id} className="m-0 font-[640] text-[1.125rem] text-foreground">
          {title}
        </h2>
        <p className="m-0 max-w-[29rem] text-muted-foreground text-small">{lead}</p>
      </div>
      {children}
    </section>
  );
}

/** Two cards of one height, until a table opens in one: the other keeps its own then. */
const Pair = ({ children }: { children: ReactNode }) => (
  <div className="grid grid-cols-1 gap-4 has-[details[open]]:items-start md:grid-cols-2">
    {children}
  </div>
);

/** Holds a line's height open; a plain space would collapse with it. */
const BLANK = "\u00a0";

/** A value, or its place while it loads, or `missing` when it couldn't: always one line. */
function Held({
  phase,
  width,
  missing = "–",
  children,
}: {
  phase: Phase;
  width: string;
  missing?: string;
  children: ReactNode;
}) {
  if (phase === "ready") return children;
  if (phase === "failed") return missing;
  return (
    <span className="relative inline-block max-w-full" style={{ inlineSize: width }}>
      {BLANK}
      {/* The Skeleton's look on a span: this stands inside paragraphs, where a div may not. */}
      <span
        aria-hidden="true"
        className="skeleton absolute inset-x-0 inset-y-[0.15em] rounded-control"
      />
    </span>
  );
}

/** Text over an unseen copy of itself at its longest, so its arrival moves nothing (1.14a). */
function Roomy({ room, children }: { room: ReactNode; children: ReactNode }) {
  return (
    <span className="grid grid-cols-1 [&>*]:col-start-1 [&>*]:row-start-1">
      <span aria-hidden="true" className="invisible">
        {room}
      </span>
      <span>{children}</span>
    </span>
  );
}

/** A number under its name, with short lines below it. */
function Stat({
  label,
  value,
  phase,
  notes,
  failed,
  compact = false,
}: {
  label: string;
  value: ReactNode;
  phase: Phase;
  /** Stands in the notes' place when the numbers couldn't be loaded. */
  failed?: ReactNode;
  /** Two short lines instead of four on a phone, with the value at the end of the line. */
  compact?: boolean;
  /**
   * `room` is the longest line in this place in either card: both keep its height, loading too.
   * Side by side they keep two lines, so the assistant or the rail can take width and move nothing.
   */
  notes: readonly { key: string; content: ReactNode; room?: ReactNode }[];
}) {
  return (
    <div
      data-slot="stat"
      className={cn(
        "grid min-w-0 content-start gap-1",
        compact &&
          "max-sm:grid-cols-[1fr_auto] max-sm:items-baseline max-sm:gap-y-0 max-sm:[&>:nth-child(even)]:justify-self-end",
      )}
    >
      <h3 className="m-0 font-[600] text-foreground text-ui">{label}</h3>
      <p className="m-0 font-[640] text-foreground text-kpi">
        <Held phase={phase} width="3.5rem">
          {value}
        </Held>
      </p>
      {phase === "failed" && failed ? (
        <div className="grid min-h-[3.25rem]">{failed}</div>
      ) : (
        notes.map((note, i) => (
          <p
            key={note.key}
            className={cn(
              "m-0 grid items-start text-muted-foreground text-small [&>*]:col-start-1 [&>*]:row-start-1",
              note.room && "md:min-h-[2lh]",
            )}
          >
            {note.room ? (
              <span aria-hidden="true" className="invisible">
                {note.room}
              </span>
            ) : null}
            <span className="grid min-h-6 min-w-0 items-center">
              {/* Never wider than its text will be: beside a label it would make that one wrap. */}
              <Held
                phase={phase}
                width={i === 0 ? "7rem" : compact ? "6rem" : "9rem"}
                missing={BLANK}
              >
                {note.content}
              </Held>
            </span>
          </p>
        ))
      )}
    </div>
  );
}

function Loaded({
  brand,
  numbers,
  data,
  phase,
  window,
  onRetry,
  latestRun,
  runsPhase,
  tests,
}: {
  brand: OrvixBrand;
  numbers: Numbers;
  data: InsightsSummary | undefined;
  phase: Phase;
  window: InsightsWindow;
  onRetry: () => void;
  latestRun: EvalRunSummary | undefined;
  runsPhase: Phase;
  tests: ReactNode;
}) {
  const dates = useMemo(() => datesOf(brand.locale), [brand.locale]);
  const points = useMemo(
    () => (data ? dayPoints(data.days, brand.locale) : []),
    [data, brand.locale],
  );
  const booking = (n: number) => term(brand, "booking", n);
  // Labels come from the data's own window; the control's only names what couldn't be loaded.
  const length = WINDOW_DAYS[data?.window ?? window];
  const [before, current] = [data?.previous ?? null, data?.current];
  const every = length > 7 ? ([7, 14] as const) : ([1, 2] as const);
  const since = data?.countingSince ? `Counting since ${dates.shortDay(data.countingSince)}` : "";
  const talks = (n: number) => `${numbers.count(n)} ${plural(n, "conversation", "conversations")}`;
  const day = (i: number) => data?.days[i];
  // Counting begins once, so days without it only stand at the start.
  const uncounted = data?.days.filter((d) => d.conversations === null).length ?? 0;
  const chart = { points, every, state: phase, uncounted };
  const seconds = (ms: number | null | undefined, write = numbers.seconds) =>
    ms === null || ms === undefined ? "Too few" : write(ms);
  const total = current ? bookingsOf(current) : 0;

  const replies: Series[] = [
    {
      name: "Typical reply",
      color: 1,
      values: data?.days.map((d) => d.replyMs.p50) ?? [],
      read: (i) => seconds(day(i)?.replyMs.p50, numbers.secondsShort),
    },
    {
      name: "Slowest 1 in 20",
      color: 2,
      values: data?.days.map((d) => d.replyMs.p95) ?? [],
      read: (i) => seconds(day(i)?.replyMs.p95, numbers.secondsShort),
    },
  ];
  const daily = (key: "conversations" | "bookings", name: string) => ({
    title: `${name} each day`,
    hint: "Each day",
    kind: "columns" as const,
    steps: COUNT_STEPS,
    axis: numbers.count,
    series: [{ name, color: 1 as const, values: data?.days.map((d) => d[key]) ?? [] }],
    table: {
      head: ["Day", name],
      rows: (data?.days ?? []).map((d, i) => {
        const n = d[key];
        return [points[i]?.name ?? "", n === null ? "Not counted yet" : numbers.count(n)];
      }),
    },
  });
  const told = (i: number, key: "conversations" | "bookings", write: (n: number) => string) => {
    const n = day(i)?.[key] ?? null;
    return `${points[i]?.name}: ${n === null ? "not counted yet" : write(n)}`;
  };
  const name = term(brand, "booking");
  const nameStart = name.charAt(0).toLocaleUpperCase(brand.locale) + name.slice(1);
  const recorded = (
    <span className="flex items-center gap-2 text-balance">
      <StatusBadge tone="replay">Replay</StatusBadge>
      {numbers.count(current?.replayConversations ?? 10)} from recordings, not counted
    </span>
  );
  const booked = (n: number) => `${numbers.count(n)} ${lower(booking(n), brand)}`;
  const sentence = (began: number, shown: number, replyMs: number | null) => (
    <>
      <p className="text-pretty">
        In the last {length} days{" "}
        {began === 0 ? (
          "no new conversation began"
        ) : (
          <>
            the assistant had <strong>{talks(began)}</strong>
          </>
        )}
        , and{" "}
        {shown === 0 ? (
          <>
            <strong>no {lower(booking(1), brand)} was booked</strong>
            {began === 0 ? "" : began === 1 ? " from it" : " from them"}
          </>
        ) : (
          <>
            {began === 0 ? "earlier ones" : began === 1 ? "it" : "they"} led to{" "}
            <strong>{booked(shown)}</strong>
          </>
        )}
        .
      </p>
      <p>
        {replyMs === null ? (
          "Too few replies so far to say how fast."
        ) : (
          <>
            A typical reply took <strong>{numbers.secondsLong(replyMs)}</strong>.
          </>
        )}
      </p>
    </>
  );
  const measured = (n: number) =>
    `Measured on ${numbers.count(n)} finished ${plural(n, "reply", "replies")}.`;
  const leftOut = (stopped: number, failed: number) =>
    `Left out: ${numbers.count(stopped)} stopped by the visitor, ${numbers.count(failed)} failed.`;

  return (
    <>
      <div className="grid gap-2">
        {/* The sentence stands on an unseen one with three-digit numbers, so loading, loaded and
            failed are the same height at every width and text size (1.14a). */}
        <div className="grid max-w-[29rem] grid-cols-1 text-foreground text-lede leading-[1.5] [&>*]:col-start-1 [&>*]:row-start-1 [&_p]:m-0">
          <div aria-hidden="true" className="invisible">
            {sentence(888, 888, 8800)}
          </div>
          {phase === "failed" ? (
            <Failed what={`the last ${length} days`} onRetry={onRetry} />
          ) : (
            <div aria-live="polite">
              {current ? (
                sentence(current.conversations, total, current.replyMs.p50)
              ) : (
                <Skeleton className="h-full" />
              )}
            </div>
          )}
        </div>
        <p className="m-0 max-w-[29rem] text-muted-foreground text-small">
          {data?.scope === "business"
            ? "Your customers' conversations with the assistant, added together. These totals hold no names and no messages."
            : `Everyone's conversations with this demo's assistant, added together. The sample ${lower(term(brand, "lead"), brand)} aren't counted, and these totals hold no names and no messages.`}
        </p>
      </div>

      <Section
        title="Is it useful?"
        lead={`A ${lower(booking(1), brand)} counts when it came out of a conversation: booked by the assistant, or picked from the times it offered.`}
      >
        <Pair>
          <Card>
            <Stat
              label="Conversations"
              phase={phase}
              value={current ? numbers.count(current.conversations) : null}
              notes={[
                {
                  key: "before",
                  content: before
                    ? `${numbers.count(before.conversations)} in the ${length} days before`
                    : since,
                },
                {
                  key: "replay",
                  content: recorded,
                  room: recorded,
                },
              ]}
            />
            <TimeChart
              {...chart}
              {...daily("conversations", "Conversations")}
              say={(i) => told(i, "conversations", talks)}
              none={
                current?.conversations === 0 ? "No conversation began in these days." : undefined
              }
            />
          </Card>
          <Card>
            <Stat
              label={`${nameStart} booked`}
              phase={phase}
              value={numbers.count(total)}
              notes={[
                {
                  key: "before",
                  content: before
                    ? `${numbers.count(bookingsOf(before))} in the ${length} days before`
                    : since,
                },
                {
                  key: "how",
                  content: `${numbers.count(current?.bookings.byAssistant ?? 0)} by the assistant, ${numbers.count(current?.bookings.picked ?? 0)} picked`,
                  room: recorded,
                },
              ]}
            />
            <TimeChart
              {...chart}
              {...daily("bookings", nameStart)}
              say={(i) => told(i, "bookings", booked)}
              none={
                total === 0 ? `No ${lower(booking(1), brand)} was booked in these days.` : undefined
              }
            />
          </Card>
        </Pair>
      </Section>

      <Section
        title="Is it fast?"
        lead={`From sending a message to the end of the answer, searches included. “Before” is the ${length} days before.`}
      >
        <Card>
          <div className="grid gap-x-4 gap-y-4 sm:grid-cols-3">
            {(
              [
                ["Typical reply", "Half were faster", "replyMs", "p50"],
                ["Slowest 1 in 20", "1 in 20 took longer", "replyMs", "p95"],
                ["First words", "Start of the answer", "firstWordsMs", "p50"],
              ] as const
            ).map(([label, means, what, which]) => {
              const now = current?.[what][which] ?? null;
              const was = before?.[what][which] ?? null;
              const need = INSIGHTS_MIN_COUNT[which === "p50" ? "typical" : "slowest"];
              return (
                <Stat
                  key={label}
                  compact
                  label={label}
                  phase={phase}
                  value={now === null ? "Too few" : numbers.seconds(now)}
                  notes={[
                    { key: "means", content: now === null ? `Needs ${need} replies` : means },
                    {
                      key: "before",
                      content:
                        was === null ? "No number before" : `Before: ${numbers.seconds(was)}`,
                    },
                  ]}
                />
              );
            })}
          </div>
          <TimeChart
            {...chart}
            title="Reply time each day"
            hint="Each day"
            kind="lines"
            steps={MS_STEPS}
            axis={numbers.secondsAxis}
            series={replies}
            say={(i) => {
              const d = day(i);
              if (!d) return "";
              const count = `${numbers.count(d.replies)} ${plural(d.replies, "reply", "replies")}`;
              if (d.replyMs.p50 === null) return `${points[i]?.name}: ${count}, too few to say`;
              return `${points[i]?.name}: typical reply ${numbers.secondsLong(d.replyMs.p50)}, slowest 1 in 20 ${
                d.replyMs.p95 === null
                  ? `not shown, ${count} are too few`
                  : numbers.secondsLong(d.replyMs.p95)
              }`;
            }}
            none={
              data?.days.every((d) => d.replyMs.p50 === null)
                ? "No single day had enough replies to draw."
                : undefined
            }
            table={{
              head: ["Day", "Replies", "Typical", "Slowest 1 in 20"],
              rows: (data?.days ?? []).map((d, i) => [
                points[i]?.name ?? "",
                numbers.count(d.replies),
                seconds(d.replyMs.p50),
                seconds(d.replyMs.p95),
              ]),
            }}
          />
          <p className="m-0 border-border border-t pt-3 text-muted-foreground text-small">
            <Roomy room={measured(888)}>
              <Held phase={phase} width="14rem" missing={BLANK}>
                {current ? measured(current.replies.finished) : null}
              </Held>
            </Roomy>
            <Roomy room={leftOut(8, 8)}>
              <Held phase={phase} width="16rem" missing={BLANK}>
                {current ? leftOut(current.replies.stopped, current.replies.failed) : null}
              </Held>
            </Roomy>
          </p>
        </Card>
      </Section>

      <Section title="Is it right?" lead={TESTS_LEAD}>
        <Pair>
          {tests}
          <Actions brand={brand} numbers={numbers} data={data} phase={phase} />
        </Pair>
      </Section>

      <Section title="Technical details" lead="For the people who run it.">
        <Pair>
          <Models numbers={numbers} data={data} phase={phase} />
          <Behind
            brand={brand}
            numbers={numbers}
            data={data}
            phase={phase}
            latestRun={latestRun}
            runsPhase={runsPhase}
          />
        </Pair>
      </Section>
    </>
  );
}

const lower = (text: string, brand: OrvixBrand) => text.toLocaleLowerCase(brand.locale);

function Failed({ what, onRetry }: { what: string; onRetry: () => void }) {
  return (
    <div
      role="alert"
      className="flex max-w-[29rem] flex-wrap content-center items-center gap-x-4 gap-y-1"
    >
      <p className="m-0 flex items-center gap-2 text-foreground text-ui">
        <CircleAlert aria-hidden="true" className="size-4 shrink-0 text-danger-text" />
        Couldn't load {what}.
      </p>
      <Button variant="smoked" size="sm" onClick={onRetry}>
        Try again
      </Button>
    </div>
  );
}

/** Tests: the latest full live run, each run on its own scale, and one labelled line for Replay. */
function Tests({
  brand,
  numbers,
  runs,
  phase,
  onRetry,
}: {
  brand: OrvixBrand;
  numbers: Numbers;
  runs: EvalRunsResponse | undefined;
  phase: Phase;
  onRetry: () => void;
}) {
  const live = useMemo(() => [...(runs?.live ?? [])].slice(0, SHOWN_RUNS).reverse(), [runs]);
  const points = useMemo(
    () => (runs ? runPoints(live, brand.locale, runs.timeZone) : []),
    [live, brand.locale, runs],
  );
  const latest = live.at(-1);
  const replay = runs?.replay[0];
  const of = (n: number, run: EvalRunSummary) =>
    `${numbers.count(n)} of ${numbers.count(run.cases)}`;
  const every = (run: EvalRunSummary) =>
    run.k === 1
      ? "Each asked once"
      : `${numbers.count(run.passedEvery)} passed all ${numbers.count(run.k)} tries`;
  return (
    <Card>
      <Stat
        label="Tests passed"
        phase={phase}
        failed={<Failed what="the tests" onRetry={onRetry} />}
        value={latest ? of(latest.passedFirst, latest) : "None yet"}
        notes={[
          {
            key: "when",
            content: latest ? `Last run: ${points.at(-1)?.name}` : "No full run so far",
          },
          { key: "every", content: latest ? every(latest) : "" },
        ]}
      />
      <TimeChart
        title="Tests passed in each run"
        hint={live.length > 1 ? `The last ${numbers.count(live.length)} runs` : "Each run"}
        kind="columns"
        points={points}
        series={[
          {
            name: "Passed",
            color: 1,
            values: live.map((run) => (run.passedFirst / run.cases) * 100),
          },
        ]}
        steps={[]}
        full={100}
        axis={(v) => numbers.percent(v / 100)}
        every={live.length > 8 ? [3, 6] : [1, 2]}
        say={(i) => {
          const run = live[i];
          return run ? `${points[i]?.name}: ${of(run.passedFirst, run)} passed` : "";
        }}
        none={latest ? undefined : "The first full test run will show here."}
        state={phase}
        table={{
          head: ["Run", "Passed", "Every try"],
          rows: live.map((run, i) => [
            points[i]?.name ?? "",
            of(run.passedFirst, run),
            run.k === 1 ? "–" : of(run.passedEvery, run),
          ]),
        }}
      />
      <p className="m-0 flex min-h-6 items-center gap-2 text-muted-foreground text-small">
        <StatusBadge tone="replay">Replay</StatusBadge>
        <Held phase={phase} width="7rem">
          {replay ? `${of(replay.passedFirst, replay)} passed` : "Not checked yet"}
        </Held>
      </p>
    </Card>
  );
}
const SHOWN_RUNS = 12;

function actionName(brand: OrvixBrand, tool: ToolName): string {
  const bookings = lower(term(brand, "booking"), brand);
  switch (tool) {
    case "search_catalog":
      return `Searching ${lower(term(brand, "catalogItem"), brand)}`;
    case "search_knowledge_base":
      return "Searching knowledge";
    case "check_availability":
      return "Finding free times";
    case "book_appointment":
      return `Booking ${bookings}`;
    case "reschedule_booking":
      return `Moving ${bookings}`;
    default:
      return `Cancelling ${bookings}`;
  }
}

const TOOLS: readonly ToolName[] = [
  "search_catalog",
  "search_knowledge_base",
  "check_availability",
  "book_appointment",
  "reschedule_booking",
  "cancel_booking",
];

/** Every action with its count; only what failed is marked. All six rows stand from the start. */
function Actions({
  brand,
  numbers,
  data,
  phase,
}: {
  brand: OrvixBrand;
  numbers: Numbers;
  data: InsightsSummary | undefined;
  phase: Phase;
}) {
  const rows = TOOLS.map((tool) => ({
    tool,
    ...(data?.actions.find((a) => a.tool === tool) ?? { worked: 0, failed: 0, declined: 0 }),
  }));
  const sum = (key: "worked" | "failed" | "declined") => rows.reduce((n, row) => n + row[key], 0);
  const [worked, declined] = [sum("worked"), sum("declined")];
  const ran = worked + sum("failed");
  return (
    <Card>
      <Stat
        label="Actions that worked"
        phase={phase}
        value={ran === 0 ? "None yet" : `${numbers.count(worked)} of ${numbers.count(ran)}`}
        notes={[
          { key: "what", content: "What it did while answering" },
          {
            key: "declined",
            content: `${numbers.count(declined)} ${plural(declined, "offer", "offers")} declined, not counted`,
          },
        ]}
      />
      <ul aria-label="Actions" className="m-0 grid list-none divide-y divide-hairline p-0">
        {rows.map(({ tool, worked: ok, failed }) => (
          <li key={tool} className="flex min-h-10 items-center justify-between gap-3 text-ui">
            {/* A failure gets a line of its own, inside the row's height, so no width can break it. */}
            <span className="grid leading-tight">
              {actionName(brand, tool)}
              {failed > 0 ? (
                <span className="flex items-center gap-1 text-danger-text text-small">
                  <CircleAlert aria-hidden="true" className="size-3.5 shrink-0" />
                  {numbers.count(failed)} failed
                </span>
              ) : null}
            </span>
            <span className="tabular-nums">
              <Held phase={phase} width="1.5rem">
                <span className={cn(ok + failed === 0 && "text-muted-foreground")}>
                  {numbers.count(ok + failed)}
                </span>
              </Held>
            </span>
          </li>
        ))}
      </ul>
      <p className="m-0 mt-auto max-w-[13rem] text-muted-foreground text-small">
        An answer like “that time is taken” counts as worked.
      </p>
    </Card>
  );
}

function Models({
  numbers,
  data,
  phase,
}: {
  numbers: Numbers;
  data: InsightsSummary | undefined;
  phase: Phase;
}) {
  const models = [...(data?.models ?? [])].sort((a, b) => b.replies - a.replies);
  const total = models.reduce((n, m) => n + m.replies, 0);
  return (
    <Card>
      <h3 className="m-0 font-[600] text-foreground text-ui">Which model answered</h3>
      {phase === "ready" && models.length > 0 ? (
        <ul aria-label="Finished replies by model" className="m-0 grid list-none gap-3 p-0">
          {models.map((m) => (
            <li key={`${m.provider} ${m.model}`} className="grid gap-1 text-ui">
              <span className="flex items-baseline justify-between gap-3">
                <span>{m.provider}</span>
                <span className="tabular-nums">
                  {numbers.count(m.replies)}
                  <span className="text-muted-foreground">
                    {" "}
                    · {numbers.percent(m.replies / total)}
                  </span>
                </span>
              </span>
              <span className="break-words text-muted-foreground text-small">{m.model}</span>
              <span
                aria-hidden="true"
                className="h-2 overflow-hidden rounded-[4px] bg-neutral-4 forced-color-adjust-none"
              >
                <span
                  className="block h-full rounded-e-[4px] bg-data-1"
                  style={{ inlineSize: `${(m.replies / total) * 100}%` }}
                />
              </span>
            </li>
          ))}
        </ul>
      ) : phase === "ready" ? (
        <p className="m-0 min-h-24 text-muted-foreground text-small">
          No finished reply in these days.
        </p>
      ) : (
        <div className="relative grid gap-3">
          {["a", "b", "c", "d"].map((key) => (
            // The same three lines as a loaded row, so the card doesn't change its height.
            <div key={key} className="relative grid gap-1 text-ui">
              <span>{BLANK}</span>
              <span className="text-small">{BLANK}</span>
              <span className="h-2" />
              {phase === "loading" ? <Skeleton className="absolute inset-0" /> : null}
            </div>
          ))}
          {phase === "failed" ? (
            <p className="absolute inset-0 m-0 grid place-items-center text-muted-foreground text-small">
              Not loaded
            </p>
          ) : null}
        </div>
      )}
    </Card>
  );
}

function Behind({
  brand,
  numbers,
  data,
  phase,
  latestRun,
  runsPhase,
}: {
  brand: OrvixBrand;
  numbers: Numbers;
  data: InsightsSummary | undefined;
  phase: Phase;
  latestRun: EvalRunSummary | undefined;
  runsPhase: Phase;
}) {
  const c = data?.current;
  const cell = (n: number | null | undefined) => (
    <Held phase={phase} width="2.5rem">
      {n === null || n === undefined ? "–" : numbers.count(n)}
    </Held>
  );
  return (
    <Card>
      <h3 className="m-0 font-[600] text-foreground text-ui">Behind the numbers</h3>
      <table className="w-full border-collapse text-ui">
        <thead>
          <tr className="border-border border-b text-muted-foreground text-small">
            <th scope="col" className="py-1.5 text-start font-[600]">
              <span className="sr-only">Measure</span>
            </th>
            <th scope="col" className="py-1.5 ps-2 text-end font-[600]">
              p50
            </th>
            <th scope="col" className="py-1.5 ps-2 text-end font-[600]">
              p95
            </th>
          </tr>
        </thead>
        <tbody>
          {(
            [
              ["Reply", "milliseconds", c?.replyMs],
              ["First token", "milliseconds", c?.firstWordsMs],
              ["Tokens", "per chat", c?.tokensPerConversation],
            ] as const
          ).map(([label, unit, value]) => (
            <tr key={label} className="border-hairline border-b">
              <th scope="row" className="py-1.5 text-start font-[400] leading-tight">
                {label} <span className="block text-muted-foreground text-small">{unit}</span>
              </th>
              <td className="py-2 ps-2 text-end tabular-nums">{cell(value?.p50)}</td>
              <td className="py-2 ps-2 text-end tabular-nums">{cell(value?.p95)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <dl className="m-0 grid gap-2 text-ui [&_dd]:m-0 [&_dt]:text-muted-foreground [&_dt]:text-small">
        <div>
          <dt>Days are counted in</dt>
          <dd>
            <Held phase={phase} width="9rem">
              {data ? zoneLabel(brand.locale, data.timeZone, Date.parse(data.generatedAt)) : null}
            </Held>
          </dd>
        </div>
        <div>
          <dt>Code version last tested</dt>
          <dd className="font-mono text-small">
            <Held phase={runsPhase} width="4rem">
              {latestRun?.gitSha.slice(0, 7) ?? "–"}
            </Held>
          </dd>
        </div>
      </dl>
    </Card>
  );
}

/** The empty page and a quiet window: one sentence, one action (ADR-0022 §20). */
function Nothing({
  brand,
  data,
  numbers,
  onTalk,
  onWindow,
}: {
  brand: OrvixBrand;
  data: InsightsSummary;
  numbers: Numbers;
  onTalk: () => void;
  onWindow: (window: InsightsWindow) => void;
}) {
  const dates = datesOf(brand.locale);
  const never = data.countingSince === null;
  const last = data.lastConversationOn;
  // The 30 days hold it when it's no more than 29 days before today.
  const within = last !== null && Date.parse(data.to) - Date.parse(last) < 30 * 86_400_000;
  const longer = data.window === "7d" && within;
  const booking = lower(term(brand, "booking"), brand);
  return (
    <Card className="justify-items-center px-6 py-14 text-center">
      <AssistantOrb className="size-14" />
      <div className="grid max-w-[46ch] gap-2">
        <h2 className="m-0 font-[640] text-[1.25rem] text-foreground">
          {never
            ? "No conversations yet"
            : `No conversations in the last ${WINDOW_DAYS[data.window]} days`}
        </h2>
        <p className="m-0 text-pretty text-muted-foreground text-ui">
          {never
            ? `Ask the assistant something and this page starts counting: conversations, ${booking}, and how fast it answers.`
            : last === null
              ? "The last one was more than 60 days ago."
              : `The last one was on ${dates.day(last)}.`}
        </p>
      </div>
      {longer ? (
        <Button onClick={() => onWindow("30d")}>Show 30 days</Button>
      ) : (
        <Button onClick={onTalk}>Talk to the assistant</Button>
      )}
      {data.current.replayConversations > 0 ? (
        <p className="m-0 flex flex-wrap items-center justify-center gap-2 text-muted-foreground text-small">
          <StatusBadge tone="replay">Replay</StatusBadge>
          {numbers.count(data.current.replayConversations)} answered from recordings, not counted
        </p>
      ) : null}
    </Card>
  );
}
