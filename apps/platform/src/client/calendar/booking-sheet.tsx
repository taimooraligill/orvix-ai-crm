import type {
  Booking,
  CalendarHoliday,
  Problem,
  Resource,
  SlotOffer,
} from "@orvix-ai-crm/contracts";
import { addDays, localDateOf, weekdayOf, zonedTimeToEpochMs } from "@orvix-ai-crm/core";
import {
  Avatar,
  Button,
  cn,
  HoldToConfirm,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
  Skeleton,
  SlotPicker,
  StatusBadge,
  useToast,
} from "@orvix-ai-crm/ui";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import ChevronLeft from "lucide-react/icons/chevron-left";
import ChevronRight from "lucide-react/icons/chevron-right";
import CircleAlert from "lucide-react/icons/circle-alert";
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ApiError } from "../api/client";
import { localWrites } from "../realtime/local-writes";
import type { OrvixBrand } from "../shell/brand-types";
import { term } from "../shell/brands";
import { useCalendarEnv } from "./api";
import { channelLabel, clientName, dayHeading, dayShort, monthOf, viewerLine } from "./format";
import { bookingQuery, calendarKeys, dayQuery, refreshAfterWrite } from "./queries";
import type { CalendarSpec } from "./spec";

/**
 * The booking sheet (ADR-0021 §13, D5, D6; design-system §11 "Calendar"): a modal sheet from the
 * inline end (a bottom sheet on phones) opened by `?booking=<id>`, loaded on intent. The client
 * drawer's rules: the title focused when it opens, never beside a panel, one history entry. It
 * carries the toast attributes (U4), so toasts never cover its footer.
 *
 * - **Details:** the service and status, the reference, the server's label (office time) and the
 *   viewer's own time when their zone differs (D8), the agent, the client and the property (each
 *   opens through the workspace), how it was booked. Past, started and cancelled showings are read
 *   only (k).
 * - **Change time (D6):** a 7-day strip; one day's free times at a time (`availability.list` with
 *   the booking's own service and agent and `excludeBookingId`, U3) as the chat's slot chips; a
 *   confirm step with the server's label; no Undo; nothing retried on its own. An answer takes the
 *   confirm step's place (owner, 1.11a round 2), so nothing in the sheet moves when it lands: taken,
 *   out of date, changed or gone replace the step (focus moves to the notice); any other failure
 *   keeps it, with the notice under its buttons.
 * - **Cancel (D5):** hold-to-confirm in its own section; the page sends it later, with Undo.
 */

export interface SheetPreview {
  mode?: "view" | "days" | "times" | "confirm";
  /** The day picked in "Change time" (`YYYY-MM-DD`). */
  day?: string;
  /** The time picked (an index into that day's times). */
  slot?: number;
  /** A reschedule answer shown as if it had just come back ("taken-none": no alternatives). */
  error?: "taken" | "taken-none" | "expired" | "stale" | "failed";
  /** The cancel section's in-place confirm open. */
  cancelConfirm?: boolean;
}

export interface BookingSheetProps {
  brand: OrvixBrand;
  spec: CalendarSpec;
  id: string;
  open: boolean;
  phone: boolean;
  /** The agents of the shown week (for the strip's closed days). */
  resources: readonly Resource[];
  /** Holidays the page knows of (the strip marks them closed). */
  holidays: readonly CalendarHoliday[];
  /** Where focus goes when the sheet closes after a cancel (the next showing), if anywhere. */
  focusAfterClose?: () => HTMLElement | null;
  onClose: () => void;
  onCancel: (booking: Booking) => void;
  onOpenClient: (id: string) => void;
  onOpenProperty: (id: string) => void;
  preview?: SheetPreview;
}

const HOUR = 3_600_000;

export default function BookingSheet({
  brand,
  spec,
  id,
  open,
  phone,
  resources,
  holidays,
  focusAfterClose,
  onClose,
  onCancel,
  onOpenClient,
  onOpenProperty,
  preview,
}: BookingSheetProps) {
  const env = useCalendarEnv();
  const client = useQueryClient();
  const title = useRef<HTMLHeadingElement>(null);
  const detail = useQuery({ ...bookingQuery(env, client, id), enabled: open });
  const booking = detail.data;
  const noun = term(brand, "booking", 1);
  const shown = booking ? "loaded" : detail.isError ? "missing" : "loading";
  useTitleFocus(title, open, shown);
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <SheetContent
        side={phone ? "bottom" : "end"}
        closeLabel={`Close ${noun.toLocaleLowerCase(brand.locale)}`}
        initialFocus={title}
        finalFocus={() =>
          focusAfterClose?.() ??
          document.querySelector<HTMLElement>(`[data-open-booking="${CSS.escape(id)}"]`) ??
          document.querySelector<HTMLElement>("[data-week-heading]") ??
          document.querySelector<HTMLElement>("main h1") ??
          true
        }
        data-slot="booking-sheet"
        data-toast-avoid=""
        data-booking-id={id}
        className={
          phone
            ? "h-[90dvh] gap-0 bg-surface p-0"
            : "w-[min(30rem,calc(100vw-1.5rem))] gap-0 bg-surface p-0"
        }
      >
        {booking ? (
          <Loaded
            key={booking.id}
            brand={brand}
            spec={spec}
            booking={booking}
            resources={resources}
            holidays={holidays}
            titleRef={title}
            onClose={onClose}
            onCancel={onCancel}
            onOpenClient={onOpenClient}
            onOpenProperty={onOpenProperty}
            preview={preview}
          />
        ) : detail.isError ? (
          <Missing
            noun={noun}
            locale={brand.locale}
            notFound={detail.error instanceof ApiError && detail.error.code === "NOT_FOUND"}
            titleRef={title}
            onRetry={() => void detail.refetch()}
            onClose={onClose}
          />
        ) : (
          <Loading noun={noun} titleRef={title} />
        )}
      </SheetContent>
    </Sheet>
  );
}

/** Keeps focus on the title when the sheet opens and through its loading swap (the 1.9b rule). */
function useTitleFocus(
  title: React.RefObject<HTMLHeadingElement | null>,
  open: boolean,
  shown: string,
) {
  // biome-ignore lint/correctness/useExhaustiveDependencies: `shown` re-applies focus when the title element is replaced.
  useEffect(() => {
    if (!open) return;
    const guardUntil = performance.now() + 1500;
    const ensure = (): boolean => {
      const heading = title.current;
      const popup = heading?.closest<HTMLElement>('[data-slot="booking-sheet"]');
      if (!heading || !popup) return false;
      const active = document.activeElement;
      const onControl =
        active !== null && active !== popup && active !== heading && popup.contains(active);
      if (!onControl && active !== heading) heading.focus({ preventScroll: true });
      return true;
    };
    let frames = 0;
    let frame = 0;
    const attempt = () => {
      if (!ensure() && frames++ < 60) frame = requestAnimationFrame(attempt);
    };
    frame = requestAnimationFrame(attempt);
    const onFocusIn = (event: FocusEvent) => {
      const target = event.target as HTMLElement | null;
      if (performance.now() < guardUntil && target?.getAttribute("data-slot") === "booking-sheet") {
        requestAnimationFrame(() => void ensure());
      }
    };
    document.addEventListener("focusin", onFocusIn, true);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("focusin", onFocusIn, true);
    };
  }, [open, shown]);
}

function Header({
  titleRef,
  title,
  description,
  children,
}: {
  titleRef: React.RefObject<HTMLHeadingElement | null>;
  title: ReactNode;
  description: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className="grid gap-2 border-hairline border-b ps-5 pe-14 pt-5 pb-4">
      <SheetTitle ref={titleRef} tabIndex={-1} className="outline-none">
        {title}
      </SheetTitle>
      <SheetDescription className="m-0">{description}</SheetDescription>
      {children}
    </header>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="grid gap-2.5 border-hairline border-b px-5 py-4 last:border-b-0">
      <h3 className="m-0 font-[620] text-foreground text-small">{title}</h3>
      {children}
    </section>
  );
}

function Footer({ children }: { children: ReactNode }) {
  return (
    <div
      data-toast-footer=""
      className="flex flex-wrap items-center gap-2 border-hairline border-t bg-surface px-5 py-3"
    >
      {children}
    </div>
  );
}

const linkButton =
  "hit-area inline-flex min-h-6 items-center rounded-[4px] font-[560] text-link text-small underline-offset-4 hover:underline pointer-coarse:min-h-11";

type Mode = "view" | "days" | "times" | "confirm";

function Loaded({
  brand,
  spec,
  booking,
  resources,
  holidays,
  titleRef,
  onClose,
  onCancel,
  onOpenClient,
  onOpenProperty,
  preview,
}: {
  brand: OrvixBrand;
  spec: CalendarSpec;
  booking: Booking;
  resources: readonly Resource[];
  holidays: readonly CalendarHoliday[];
  titleRef: React.RefObject<HTMLHeadingElement | null>;
  onClose: () => void;
  onCancel: (booking: Booking) => void;
  onOpenClient: (id: string) => void;
  onOpenProperty: (id: string) => void;
  preview?: SheetPreview;
}) {
  const env = useCalendarEnv();
  const now = env.now();
  const noun = term(brand, "booking", 1);
  const lowerNoun = noun.toLocaleLowerCase(brand.locale);
  const clientNoun = term(brand, "lead", 1);
  const client = clientName(booking, clientNoun, brand.locale);
  const cancelled = booking.status === "cancelled";
  const started = Date.parse(booking.start) <= now;
  const actionable = !cancelled && !started;
  const [mode, setMode] = useState<Mode>(preview?.mode ?? "view");
  // Back to the details (Back, or after a move): the reschedule panel's focused control is gone,
  // so Base UI would fall back to the bare popup; the title takes focus instead (the 1.9b rule).
  const lastMode = useRef(mode);
  useEffect(() => {
    const was = lastMode.current;
    lastMode.current = mode;
    if (mode !== "view" || was === "view") return;
    const frame = requestAnimationFrame(() =>
      requestAnimationFrame(() => titleRef.current?.focus({ preventScroll: true })),
    );
    return () => cancelAnimationFrame(frame);
  }, [mode, titleRef]);
  const viewer = viewerLine(spec, booking.timeZone, env.viewerZone(), Date.parse(booking.start));
  const status = cancelled ? (
    <StatusBadge tone="neutral">Cancelled</StatusBadge>
  ) : started ? (
    <StatusBadge tone="neutral">Passed</StatusBadge>
  ) : (
    <StatusBadge tone="success">Confirmed</StatusBadge>
  );
  return (
    <>
      <Header
        titleRef={titleRef}
        title={`${booking.service.name} with ${client}`}
        description={
          <span className="flex flex-wrap items-center gap-2">
            {status}
            <StatusBadge tone="demo">Demo</StatusBadge>
            <span className="text-muted-foreground text-small">Reference {booking.refCode}</span>
          </span>
        }
      />
      <div className="min-h-0 flex-1 overflow-y-auto">
        {mode === "view" ? (
          <>
            <Section title="When">
              <p className="m-0 text-foreground text-ui">{booking.label}</p>
              {viewer ? <p className="m-0 text-muted-foreground text-small">{viewer}</p> : null}
              {cancelled ? (
                <p className="m-0 text-muted-foreground text-small">
                  This {lowerNoun} was cancelled.
                </p>
              ) : started ? (
                <p className="m-0 text-muted-foreground text-small">This {lowerNoun} has passed.</p>
              ) : null}
            </Section>
            <Section title={term(brand, "resource", 1)}>
              <p className="m-0 flex items-center gap-2.5">
                <Avatar name={booking.resource.name} locale={brand.locale} size="md" />
                <span className="grid">
                  <span className="font-[560] text-foreground text-ui">
                    {booking.resource.name}
                  </span>
                  {booking.resource.roleTitle ? (
                    <span className="text-muted-foreground text-small">
                      {booking.resource.roleTitle}
                    </span>
                  ) : null}
                </span>
              </p>
            </Section>
            <Section title={clientNoun}>
              <p className="m-0 flex flex-wrap items-center justify-between gap-2">
                <span className="text-foreground text-ui">{client}</span>
                {booking.lead ? (
                  <button
                    type="button"
                    className={linkButton}
                    onClick={() => booking.lead && onOpenClient(booking.lead.id)}
                  >
                    View {clientNoun.toLocaleLowerCase(brand.locale)}
                  </button>
                ) : null}
              </p>
            </Section>
            {booking.catalogItem ? (
              <Section title={term(brand, "catalogItem", 1)}>
                <p className="m-0 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-foreground text-ui">{booking.catalogItem.title}</span>
                  <button
                    type="button"
                    className={linkButton}
                    onClick={() => booking.catalogItem && onOpenProperty(booking.catalogItem.id)}
                  >
                    View {term(brand, "catalogItem", 1).toLocaleLowerCase(brand.locale)}
                  </button>
                </p>
              </Section>
            ) : null}
            <Section title="Details">
              <p className="m-0 text-foreground text-small">
                {booking.service.name} · {booking.service.durationMin} min
              </p>
              <p className="m-0 text-muted-foreground text-small">
                {channelLabel(booking.channel)}
              </p>
            </Section>
            {actionable ? (
              <Section title={`Cancel ${lowerNoun}`}>
                <p className="m-0 text-muted-foreground text-small">
                  The time becomes free to book again. You can undo for a few seconds.
                </p>
                <HoldToConfirm
                  label={`Cancel ${lowerNoun}`}
                  question={`Cancel the ${lowerNoun} for ${client}?`}
                  cancelLabel={`Keep ${lowerNoun}`}
                  releaseLabel="Release to cancel"
                  hint="Hold to cancel now, or press once to confirm."
                  previewConfirm={preview?.cancelConfirm}
                  onConfirm={() => onCancel(booking)}
                />
              </Section>
            ) : null}
          </>
        ) : (
          <Reschedule
            brand={brand}
            spec={spec}
            booking={booking}
            resources={resources}
            holidays={holidays}
            mode={mode}
            setMode={setMode}
            preview={preview}
          />
        )}
      </div>
      <Footer>
        {mode === "view" ? (
          <>
            {actionable ? <Button onClick={() => setMode("days")}>Change time</Button> : null}
            <Button variant={actionable ? "ghost" : "smoked"} onClick={onClose}>
              Close
            </Button>
          </>
        ) : (
          <Button variant="ghost" onClick={() => setMode("view")}>
            <ChevronLeft aria-hidden="true" className="size-4 rtl:-scale-x-100" />
            Back to details
          </Button>
        )}
      </Footer>
    </>
  );
}

type Notice =
  /** `start`: the time that was taken, left out of the day's times when no alternatives came. */
  | { kind: "taken"; alternatives: SlotOffer[]; start: string }
  | { kind: "expired" }
  | { kind: "stale" }
  | { kind: "failed" }
  | { kind: "gone" };

function Reschedule({
  brand,
  spec,
  booking,
  resources,
  holidays,
  mode,
  setMode,
  preview,
}: {
  brand: OrvixBrand;
  spec: CalendarSpec;
  booking: Booking;
  resources: readonly Resource[];
  holidays: readonly CalendarHoliday[];
  mode: Mode;
  setMode: (mode: Mode) => void;
  preview?: SheetPreview;
}) {
  const env = useCalendarEnv();
  const client = useQueryClient();
  const toast = useToast();
  const now = env.now();
  const zone = booking.timeZone;
  const today = localDateOf(now, zone);
  const lowerNoun = term(brand, "booking", 1).toLocaleLowerCase(brand.locale);
  const who = clientName(booking, term(brand, "lead", 1), brand.locale);
  const [stripStart, setStripStart] = useState(today);
  const [day, setDay] = useState<string | null>(preview?.day ?? null);
  const [picked, setPicked] = useState<SlotOffer | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  // An answer that replaces the confirm step takes focus from its (gone) Move button. Base UI moves
  // focus to the bare popup when the focused control goes, a frame or so later, so the notice takes
  // it back for a moment, as the title does after a move (the 1.9b rule).
  const noticeRef = useRef<HTMLDivElement>(null);
  const focusNotice = useRef(false);
  useEffect(() => {
    if (notice === null || !focusNotice.current) return;
    focusNotice.current = false;
    const take = () => {
      const target = noticeRef.current;
      if (target?.isConnected && document.activeElement !== target) target.focus();
    };
    take();
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(take);
    });
    const until = performance.now() + 1000;
    const onFocusIn = (event: FocusEvent) => {
      const target = event.target as HTMLElement | null;
      if (performance.now() < until && target?.getAttribute("data-slot") === "booking-sheet") {
        requestAnimationFrame(take);
      }
    };
    document.addEventListener("focusin", onFocusIn, true);
    const stop = window.setTimeout(
      () => document.removeEventListener("focusin", onFocusIn, true),
      1000,
    );
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(stop);
      document.removeEventListener("focusin", onFocusIn, true);
    };
  }, [notice]);
  const agent = resources.find((r) => r.id === booking.resource.id);
  const times = useQuery({ ...dayQuery(env, booking, day ?? today), enabled: day !== null });
  // The showing's own time isn't a choice; the times next to it are (U3). A time just refused as
  // taken isn't offered again.
  const taken = notice?.kind === "taken" ? notice : null;
  const slots = (times.data?.slots ?? []).filter(
    (slot) => slot.start !== booking.start && slot.start !== taken?.start,
  );
  const alternatives = taken !== null && taken.alternatives.length > 0;

  // State pages: the time picked and the answer shown, once the day's times are in, before the
  // first paint of them (as the live answer lands in one frame).
  const applied = useRef(false);
  useLayoutEffect(() => {
    if (!preview || applied.current || times.data === undefined) return;
    applied.current = true;
    if (preview.slot !== undefined) setPicked(slots[preview.slot] ?? null);
    if (preview.error === "taken" || preview.error === "taken-none") {
      setNotice({
        kind: "taken",
        alternatives: preview.error === "taken" ? slots.slice(1, 4) : [],
        start: slots[0]?.start ?? "",
      });
    } else if (preview.error) setNotice({ kind: preview.error });
  }, [preview, times.data, slots]);

  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, []);

  const earliest = now + spec.leadTimeHours * HOUR;
  const last = addDays(today, spec.horizonDays);
  const reason = (date: string): string | null => {
    const end = zonedTimeToEpochMs(addDays(date, 1), "00:00", zone);
    if (end <= earliest) return "Too soon";
    if (date > last) return "Not open yet";
    if (holidays.some((h) => h.date === date)) return "Closed";
    if (agent && agent.weeklyHours[weekdayOf(date)].length === 0) return "Closed";
    return null;
  };

  const pickDay = (date: string) => {
    setDay(date);
    setPicked(null);
    setNotice(null);
    setMode("times");
  };
  const pickSlot = (slot: SlotOffer) => {
    setPicked(slot);
    setNotice(null);
    setMode("confirm");
  };

  const move = async () => {
    if (!picked) return;
    setBusy(true);
    const done = localWrites.begin("tab");
    try {
      const moved = await env.api.reschedule(booking.id, {
        slotToken: picked.slotToken,
        version: booking.version,
      });
      done([moved.id, moved.lead?.id ?? ""]);
      client.setQueryData(calendarKeys.booking(moved.id), moved);
      await refreshAfterWrite(client, moved);
      toast.add({
        title: `Moved the ${lowerNoun} for ${who}`,
        description: moved.label,
        type: "success",
      });
      setMode("view");
    } catch (error) {
      done([]);
      const code = error instanceof ApiError ? error.code : "NETWORK";
      const problem =
        error instanceof ApiError ? (error.problem as Problem | undefined) : undefined;
      // Each answer takes the confirm step's place (nothing above it moves): taken and out of date
      // bring the times back, changed and gone offer Reload; any other failure keeps the step.
      if (code === "SLOT_TAKEN") {
        const offered =
          problem && "alternatives" in problem && Array.isArray(problem.alternatives)
            ? (problem.alternatives as SlotOffer[])
            : [];
        focusNotice.current = true;
        setNotice({ kind: "taken", alternatives: offered, start: picked.start });
        setPicked(null);
        setMode("times");
        void times.refetch();
      } else if (code === "SLOT_TOKEN_EXPIRED" || code === "SLOT_TOKEN_INVALID") {
        focusNotice.current = true;
        setNotice({ kind: "expired" });
        setPicked(null);
        setMode("times");
        void times.refetch();
      } else if (code === "STALE_VERSION") {
        focusNotice.current = true;
        setNotice({ kind: "stale" });
      } else if (code === "NOT_FOUND") {
        focusNotice.current = true;
        setNotice({ kind: "gone" });
      } else {
        setNotice({ kind: "failed" });
      }
    } finally {
      setBusy(false);
    }
  };

  const reload = async () => {
    await client.invalidateQueries({ queryKey: calendarKeys.booking(booking.id) });
    await client.invalidateQueries({ queryKey: calendarKeys.all });
    setNotice(null);
    setMode("view");
  };

  const stripDays = Array.from({ length: 7 }, (_, i) => addDays(stripStart, i));
  return (
    <section className="grid gap-4 px-5 py-4" aria-labelledby="reschedule-heading">
      <div className="grid gap-1">
        <h3
          id="reschedule-heading"
          ref={heading}
          tabIndex={-1}
          className="m-0 font-[620] text-foreground text-small outline-none"
        >
          Change the time
        </h3>
        <p className="m-0 text-muted-foreground text-small">
          Pick a day, then a time. {booking.resource.name} · {booking.service.name},{" "}
          {booking.service.durationMin} min. Times in the office's time zone.
        </p>
      </div>
      <div className="grid gap-2">
        <div className="flex items-center justify-between gap-2">
          <Button
            variant="ghost"
            size="sm"
            className="aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
            aria-disabled={stripStart <= today || undefined}
            onClick={() => {
              if (stripStart > today) setStripStart(addDays(stripStart, -7));
            }}
          >
            <ChevronLeft aria-hidden="true" className="size-4 rtl:-scale-x-100" />
            Earlier days
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
            aria-disabled={addDays(stripStart, 7) > last || undefined}
            onClick={() => {
              if (addDays(stripStart, 7) <= last) setStripStart(addDays(stripStart, 7));
            }}
          >
            Later days
            <ChevronRight aria-hidden="true" className="size-4 rtl:-scale-x-100" />
          </Button>
        </div>
        <ul className="m-0 grid list-none grid-cols-7 gap-1 p-0" aria-label="Days">
          {stripDays.map((date) => {
            const why = reason(date);
            const { weekday, day: n } = dayShort(spec.locale, date);
            return (
              <li key={date}>
                <button
                  type="button"
                  aria-pressed={day === date}
                  aria-disabled={why !== null || undefined}
                  data-day-pick={date}
                  onClick={() => {
                    if (why === null) pickDay(date);
                  }}
                  className={cn(
                    "grid min-h-11 w-full content-center justify-items-center gap-0.5 rounded-[10px] border px-0.5 py-1.5 text-caption",
                    day === date
                      ? "border-ring bg-soft text-soft-foreground"
                      : "border-border bg-surface hover:border-neutral-8",
                    why !== null &&
                      "cursor-not-allowed border-dashed bg-surface-2 text-muted-foreground",
                  )}
                >
                  {/* The name is the visible text plus the month (WCAG 2.5.3): "Thu, December 10, Closed". */}
                  <span>{weekday}</span>
                  <span className="sr-only">, {monthOf(spec.locale, date)}</span>
                  <span className="font-[620] text-small tabular-nums">{n}</span>
                  <span className="h-[1lh] truncate text-[0.625rem] leading-tight">
                    {why ? <span className="sr-only">, </span> : null}
                    {why ?? ""}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
      {notice !== null && notice.kind !== "failed" ? (
        <NoticeLine
          ref={noticeRef}
          notice={notice}
          lowerNoun={lowerNoun}
          onReload={() => void reload()}
        />
      ) : null}
      {taken !== null && alternatives ? (
        <SlotPicker
          slots={taken.alternatives}
          locale={spec.locale}
          selected={picked?.slotToken ?? null}
          onPick={pickSlot}
          label="The nearest free times"
        />
      ) : null}
      {day !== null && mode === "times" && !alternatives ? (
        times.isPending ? (
          <div className="grid grid-cols-3 gap-2" aria-hidden="true">
            {["s0", "s1", "s2", "s3", "s4", "s5"].map((i) => (
              <Skeleton key={i} className="h-11" />
            ))}
          </div>
        ) : times.isError ? (
          <p className="m-0 flex items-center gap-2 text-danger-text text-small">
            <CircleAlert aria-hidden="true" className="size-4" />
            Couldn't load the times.{" "}
            <button type="button" className={linkButton} onClick={() => void times.refetch()}>
              Try again
            </button>
          </p>
        ) : slots.length === 0 ? (
          <p className="m-0 text-muted-foreground text-small">
            No free times on {dayHeading(spec.locale, day)}. Pick another day.
          </p>
        ) : (
          <SlotPicker
            slots={slots}
            locale={spec.locale}
            selected={picked?.slotToken ?? null}
            onPick={pickSlot}
            label={`Free times on ${dayHeading(spec.locale, day)}`}
          />
        )
      ) : null}
      {mode === "confirm" && picked && (notice === null || notice.kind === "failed") ? (
        <div
          data-slot="confirm-move"
          className="grid gap-3 rounded-[12px] border border-border bg-surface-2 p-4"
        >
          <p className="m-0 font-[560] text-foreground text-ui">
            Move to <bdi>{picked.label}</bdi>?
          </p>
          <p className="m-0 text-muted-foreground text-small">
            {booking.resource.name} keeps the {lowerNoun}; the old time becomes free.
          </p>
          {/* Back, then the action, as the cancel's in-place confirm (Keep, then Cancel): Move
              showing comes last, so its spinner coming and going moves nothing (owner, round 2). */}
          <div className="flex flex-wrap gap-2">
            <Button variant="ghost" onClick={() => setMode("times")}>
              Back
            </Button>
            <Button loading={busy} onClick={() => void move()} data-slot="move-showing">
              Move {lowerNoun}
            </Button>
          </div>
          {/* Under the buttons, so nothing moves; Move showing is the retry. */}
          {notice?.kind === "failed" ? <NoticeLine notice={notice} lowerNoun={lowerNoun} /> : null}
        </div>
      ) : null}
    </section>
  );
}

/**
 * A reschedule answer. One that replaces the confirm step is focused (it is what happened; a
 * focused element is read out); the failure under the step's buttons is a polite status instead,
 * as focus stays on Move showing.
 */
function NoticeLine({
  ref,
  notice,
  lowerNoun,
  onReload,
}: {
  ref?: React.Ref<HTMLDivElement>;
  notice: Notice;
  lowerNoun: string;
  onReload?: () => void;
}) {
  const text =
    notice.kind === "taken"
      ? notice.alternatives.length > 0
        ? "That time was just taken. These are the nearest free times."
        : "That time was just taken. Pick another time."
      : notice.kind === "expired"
        ? "The times shown were out of date. These are the times free now."
        : notice.kind === "stale"
          ? `This ${lowerNoun} changed since you opened it.`
          : notice.kind === "gone"
            ? `This ${lowerNoun} no longer exists.`
            : `Couldn't move the ${lowerNoun}. Try again in a moment.`;
  return (
    <div
      ref={ref}
      data-slot="reschedule-notice"
      role={notice.kind === "failed" ? "status" : undefined}
      tabIndex={notice.kind === "failed" ? undefined : -1}
      className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-[10px] border border-border bg-surface-2 px-3 py-2 text-small outline-none"
    >
      <CircleAlert aria-hidden="true" className="size-4 shrink-0 text-danger-text" />
      <span className="min-w-0 flex-1 text-foreground">{text}</span>
      {(notice.kind === "stale" || notice.kind === "gone") && onReload ? (
        <button type="button" className={linkButton} onClick={onReload}>
          Reload
        </button>
      ) : null}
    </div>
  );
}

function Missing({
  noun,
  locale,
  notFound,
  titleRef,
  onRetry,
  onClose,
}: {
  noun: string;
  locale: string;
  notFound: boolean;
  titleRef: React.RefObject<HTMLHeadingElement | null>;
  onRetry: () => void;
  onClose: () => void;
}) {
  const lower = noun.toLocaleLowerCase(locale);
  return (
    <>
      <Header
        titleRef={titleRef}
        title={notFound ? `${noun} not found` : `Couldn't load this ${lower}`}
        description={
          notFound
            ? `This ${lower} may have been removed, or the link is wrong.`
            : "Check your connection and try again."
        }
      />
      <div className="flex-1" />
      <Footer>
        {notFound ? null : <Button onClick={onRetry}>Try again</Button>}
        <Button variant="smoked" onClick={onClose}>
          Close
        </Button>
      </Footer>
    </>
  );
}

function Loading({
  noun,
  titleRef,
}: {
  noun: string;
  titleRef: React.RefObject<HTMLHeadingElement | null>;
}) {
  return (
    <>
      <Header
        titleRef={titleRef}
        title={<span className="sr-only">Loading {noun}</span>}
        description={<Skeleton className="h-4 w-48" />}
      >
        <Skeleton aria-hidden="true" className="h-6 w-64" />
      </Header>
      <div className="grid gap-4 px-5 py-4" aria-hidden="true">
        <Skeleton className="h-4 w-56" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
      </div>
    </>
  );
}
