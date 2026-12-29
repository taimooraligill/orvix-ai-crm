import { cn, Skeleton } from "@orvix-ai-crm/ui";
import ChevronDown from "lucide-react/icons/chevron-down";
import { type CSSProperties, type PointerEvent, useId, useRef, useState } from "react";
import { linePath, type Point, stepFor } from "./format";

/**
 * The page's charts (design-system §14; ADR-0022 §17): our own HTML and SVG. The geometry is in
 * percentages and the text is HTML in rem, so Text size changes the letters and never stretches a
 * drawing, and nothing is measured. One fixed line above the plot says the value; the pointer and a
 * tap choose the day on the plot itself, and a native range input under it serves the keyboard and
 * screen readers (`aria-valuetext`), in the reading direction. The input never takes the pointer, so
 * its own idea of where a value sits can't disagree with the columns, and nothing here is a
 * `container-type` box around a control (1.8a: the press scrolled, and the click never landed).
 */

export interface Series {
  name: string;
  /** Which of the two data colours. */
  color: 1 | 2;
  /** `null`: nothing to say (a gap, never a zero). */
  values: readonly (number | null)[];
  /** The value in the line above the plot, when there are two series. */
  read?: (index: number) => string;
}

export interface TimeChartProps {
  /** What's drawn, for screen readers: "Conversations each day". */
  title: string;
  /** Above the plot while no day is chosen. */
  hint: string;
  points: readonly Point[];
  series: readonly Series[];
  kind: "columns" | "lines";
  steps: readonly number[];
  axis: (value: number) => string;
  /** A fixed top, with a light track behind each column: how much there could have been. */
  full?: number;
  /** One day in words. */
  say: (index: number) => string;
  /** A tick for every nth point, counted from the last; and where there's little room. */
  every?: readonly [wide: number, narrow: number];
  table: { head: readonly string[]; rows: readonly (readonly string[])[] };
  /** How many points at the start weren't counted yet: shaded, so none looks like a zero. */
  uncounted?: number;
  /** Said in the plot's place when there's nothing to draw. */
  none?: string | undefined;
  state?: "ready" | "loading" | "failed";
}

const COLOR = { 1: "bg-data-1", 2: "bg-data-2" } as const;
const TODAY =
  "bg-[repeating-linear-gradient(135deg,var(--data-1)_0_3px,color-mix(in_srgb,var(--data-1)_45%,var(--surface))_3px_6px)]";

export function TimeChart(props: TimeChartProps) {
  const { title, points, series, kind, full, say, state = "ready" } = props;
  const [chosen, setChosen] = useState<number | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const n = points.length;
  const at = chosen !== null && chosen < n ? chosen : null;
  const drawn = state === "ready" && props.none === undefined && n > 0;
  const peak = Math.max(0, ...series.flatMap((s) => s.values.map((v) => v ?? 0)));
  const step = full === undefined ? stepFor(peak, props.steps) : full / 2;
  const top = full ?? step * 3;
  const lines = full === undefined ? [0, step, step * 2, top] : [0, step, top];
  const y = (value: number) => `${(value / top) * 100}%`;
  const [wide, narrow] = props.every ?? [1, 1];

  const choose = (e: PointerEvent<HTMLElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const rtl = getComputedStyle(e.currentTarget).direction === "rtl";
    const from = rtl ? box.right - e.clientX : e.clientX - box.left;
    setChosen(Math.min(n - 1, Math.max(0, Math.floor((from / box.width) * n))));
  };

  /** Ends a choice the pointer made, unless the keyboard or a press holds it. */
  const forget = () => {
    if (document.activeElement !== input.current) setChosen(null);
  };

  return (
    <figure
      aria-labelledby={titleId}
      data-slot="time-chart"
      className="m-0 grid min-w-0 content-start gap-2"
    >
      <figcaption id={titleId} className="sr-only">
        {title}
      </figcaption>
      <div className="grid gap-1 text-muted-foreground text-small">
        <p
          data-slot="chart-readout"
          className={cn("m-0 truncate", at !== null && "text-foreground")}
        >
          {at === null ? props.hint : series.length > 1 ? points[at]?.name : say(at)}
        </p>
        {series.length > 1 ? (
          <ul
            data-slot="chart-legend"
            className="m-0 flex list-none gap-x-4 gap-y-1 overflow-hidden whitespace-nowrap p-0"
          >
            {series.map((s) => (
              <li key={s.name} className="flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className={cn("h-0.5 w-3 rounded-full forced-color-adjust-none", COLOR[s.color])}
                />
                {s.name}
                {at === null || !s.read ? null : (
                  <span className="font-[600] text-foreground tabular-nums">{s.read(at)}</span>
                )}
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      {drawn ? null : (
        <div data-slot="chart-none" className="grid h-[11.25rem] place-items-center">
          {state === "loading" ? (
            <Skeleton className="size-full" />
          ) : (
            <p className="m-0 max-w-[26ch] text-balance text-center text-muted-foreground text-small">
              {state === "failed" ? "Not loaded" : props.none}
            </p>
          )}
        </div>
      )}
      {drawn ? (
        <div className="grid h-[11.25rem] grid-cols-[auto_minmax(0,1fr)] grid-rows-[minmax(0,1fr)_auto] gap-x-2 gap-y-1.5 pt-2 pb-1">
          <div
            aria-hidden="true"
            className="relative text-caption text-muted-foreground tabular-nums"
          >
            {/* The widest label gives the column its width; each one is placed on its line. */}
            {lines.map((value) => (
              <span key={value} className="invisible block h-0">
                {props.axis(value)}
              </span>
            ))}
            {lines.map((value) => (
              <span
                key={value}
                className="absolute end-0 translate-y-1/2 leading-none"
                style={{ insetBlockEnd: y(value) }}
              >
                {props.axis(value)}
              </span>
            ))}
          </div>
          {/* biome-ignore lint/a11y/noStaticElementInteractions: the range input inside is the keyboard's way in; this only answers the pointer. */}
          <div
            data-slot="chart-plot"
            className="relative cursor-crosshair touch-pan-y select-none rounded-[4px] outline-ring outline-offset-4 has-[:focus-visible]:outline-2"
            onPointerMove={choose}
            onPointerLeave={(e) => {
              if (e.pointerType === "mouse") forget();
            }}
            // A finger that turned out to be scrolling the page chose nothing.
            onPointerCancel={forget}
            // The press would hand the focus to the page, and with it end the choice.
            onMouseDown={(e) => e.preventDefault()}
            // With the focus on the input the choice stays until something else is pressed.
            onPointerUp={(e) => {
              if (e.button !== 0) return;
              input.current?.focus({ preventScroll: true });
              choose(e);
            }}
          >
            <Plot
              kind={kind}
              points={points}
              series={series}
              lines={lines}
              y={y}
              at={at}
              top={top}
              track={full !== undefined}
              uncounted={props.uncounted ?? 0}
            />
            <input
              ref={input}
              type="range"
              min={0}
              max={n - 1}
              step={1}
              value={at ?? n - 1}
              aria-label={title}
              aria-valuetext={say(at ?? n - 1)}
              className="pointer-events-none absolute inset-0 m-0 size-full opacity-0"
              onChange={(e) => setChosen(Number(e.currentTarget.value))}
              onFocus={() => setChosen((was) => was ?? n - 1)}
              onBlur={() => setChosen(null)}
            />
          </div>
          <span />
          <div
            aria-hidden="true"
            className="@container relative h-[2.5em] text-caption text-muted-foreground leading-tight"
          >
            {points.map((point, i) => {
              const back = n - 1 - i;
              if (back % wide !== 0 && back % narrow !== 0) return null;
              return (
                <span
                  key={point.key}
                  data-slot="chart-tick"
                  className={cn(
                    "absolute top-0 grid -translate-x-1/2 justify-items-center whitespace-nowrap rtl:translate-x-1/2",
                    back % narrow !== 0 && "invisible @min-[14.5rem]:visible",
                    back % wide !== 0 && "@min-[14.5rem]:invisible",
                  )}
                  style={{ insetInlineStart: `${((i + 0.5) / n) * 100}%` }}
                >
                  <span>{point.tick[0]}</span>
                  <span>{point.tick[1]}</span>
                </span>
              );
            })}
          </div>
        </div>
      ) : null}
      <Numbers {...props.table} of={title} available={state === "ready" && n > 0} />
    </figure>
  );
}

function Plot({
  kind,
  points,
  series,
  lines,
  y,
  at,
  top,
  track,
  uncounted,
}: {
  kind: "columns" | "lines";
  points: readonly Point[];
  series: readonly Series[];
  lines: readonly number[];
  y: (value: number) => string;
  at: number | null;
  top: number;
  track: boolean;
  uncounted: number;
}) {
  const n = points.length;
  const slot = (i: number): CSSProperties => ({
    insetInlineStart: `${(i / n) * 100}%`,
    inlineSize: `${100 / n}%`,
  });
  const column =
    "absolute bottom-0 inset-x-[max(1px,14%,calc(50%-0.75rem))] rounded-t-[4px] forced-color-adjust-none";
  return (
    <div aria-hidden="true" className="absolute inset-0">
      {uncounted === 0 ? null : (
        <span
          data-slot="chart-uncounted"
          className="absolute inset-y-0 start-0 grid place-items-center border-input border-e border-dashed bg-neutral-2 text-center text-caption text-muted-foreground leading-tight"
          style={{ inlineSize: `${(uncounted / n) * 100}%` }}
        >
          {uncounted / n < 0.4 ? null : "Not counted yet"}
        </span>
      )}
      {at === null ? null : <span className="absolute inset-y-0 bg-neutral-3" style={slot(at)} />}
      {lines.map((value) => (
        <span
          key={value}
          className={cn(
            "absolute inset-x-0 border-b",
            value === 0 ? "border-input" : "border-border",
          )}
          style={{ insetBlockEnd: y(value) }}
        />
      ))}
      {kind === "columns"
        ? series[0]?.values.map((value, i) => (
            <span key={points[i]?.key} className="absolute inset-y-0" style={slot(i)}>
              {track ? <span className={cn(column, "h-full bg-neutral-4")} /> : null}
              {value ? (
                <span
                  data-slot="chart-column"
                  className={cn(column, points[i]?.open ? TODAY : "bg-data-1")}
                  style={{ blockSize: y(value) }}
                />
              ) : null}
            </span>
          ))
        : null}
      {kind === "lines" ? (
        <>
          <svg
            aria-hidden="true"
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="absolute inset-0 size-full overflow-visible rtl:-scale-x-100"
          >
            {series.map((s) => (
              <path
                key={s.name}
                data-slot="chart-line"
                d={linePath(s.values, top)}
                fill="none"
                className={s.color === 1 ? "stroke-data-1" : "stroke-data-2"}
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
              />
            ))}
          </svg>
          {series.map((s) =>
            s.values.map((value, i) => {
              if (value === null) return null;
              // A line of many days shows a dot only where it would show nothing, and on the last day.
              const alone =
                (s.values[i - 1] ?? null) === null && (s.values[i + 1] ?? null) === null;
              if (n > 12 && !alone && i !== at && i !== n - 1) return null;
              const open = points[i]?.open;
              return (
                <span
                  key={`${s.name} ${points[i]?.key}`}
                  data-slot="chart-dot"
                  className={cn(
                    "absolute -ms-1 -mb-1 size-2 rounded-full shadow-[0_0_0_2px_var(--surface)] forced-color-adjust-none",
                    open ? "border-2 bg-surface" : COLOR[s.color],
                    open && (s.color === 1 ? "border-data-1" : "border-data-2"),
                  )}
                  style={{ insetInlineStart: `${((i + 0.5) / n) * 100}%`, insetBlockEnd: y(value) }}
                />
              );
            }),
          )}
        </>
      ) : null}
    </div>
  );
}

/** Every chart's numbers as text (design-system §14), in the landing's disclosure style. */
function Numbers({
  of,
  head,
  rows,
  available,
}: {
  of: string;
  head: readonly string[];
  rows: readonly (readonly string[])[];
  available: boolean;
}) {
  return (
    <details className={cn("group", !available && "invisible")} data-slot="chart-numbers">
      <summary className="hit-area flex w-fit cursor-pointer list-none items-center gap-1.5 rounded-[6px] text-muted-foreground text-small marker:hidden hover:text-foreground [&::-webkit-details-marker]:hidden">
        <span>
          Show the numbers<span className="sr-only">: {of}</span>
        </span>
        <ChevronDown
          aria-hidden="true"
          className="size-4 shrink-0 transition-transform duration-(--d2) ease-standard group-open:rotate-180"
        />
      </summary>
      <table className="mt-2 w-full border-collapse text-small">
        <thead>
          <tr className="border-border border-b text-muted-foreground">
            {head.map((label, i) => (
              <th
                key={label}
                scope="col"
                className={cn(
                  "py-1.5 align-bottom font-[600]",
                  i === 0 ? "text-start" : "ps-3 text-end",
                )}
              >
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row[0]} className="border-hairline border-b last:border-b-0">
              {row.map((cell, i) =>
                i === 0 ? (
                  <th key={head[i]} scope="row" className="py-1.5 text-start font-[400]">
                    {cell}
                  </th>
                ) : (
                  <td key={head[i]} className="py-1.5 ps-3 text-end tabular-nums">
                    {cell}
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}
