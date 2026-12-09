import type { Booking, LeadCard, LeadDetail } from "@orvix-ai-crm/contracts";
import {
  Avatar,
  Button,
  MoveMenu,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
  Skeleton,
  StatusBadge,
  TranscriptLog,
} from "@orvix-ai-crm/ui";
import { useQuery } from "@tanstack/react-query";
import CalendarClock from "lucide-react/icons/calendar-clock";
import CircleAlert from "lucide-react/icons/circle-alert";
import type { ReactNode } from "react";
import { useEffect, useRef } from "react";
import { ApiError } from "../api/client";
import type { OrvixBrand } from "../shell/brand-types";
import { term } from "../shell/brands";
import { usePipelineEnv } from "./api";
import { cardOfDetail } from "./cache";
import {
  absoluteTime,
  budgetLabel,
  leadName,
  leadNoun,
  qualificationValue,
  relativeTime,
  sourceLabel,
  stageLabel,
  URGENCY_LABELS,
} from "./format";
import { stageOptions } from "./lead-card";
import { leadDetailQuery, transcriptQuery } from "./queries";
import type { LeadStage } from "./search";
import { transcriptEntries } from "./transcript";

/**
 * The client drawer (ADR-0019 §8; design-system §11 "Pipeline"): a modal sheet from the inline end
 * (a bottom sheet on phones) with a solid body, opened by `?lead=<id>`. Loaded on intent. Focus goes
 * to the title; closing returns it to the card or row that opened it, found again at close time in
 * case the client moved column meanwhile. The drawer also keeps focus on its title itself (1.9b):
 * one already open when it mounts (a deep link, a client opened from another page) gets no Base UI
 * initial focus, and a client that wasn't prefetched swaps its loading title for the real one,
 * which drops focus onto the bare popup.
 */

export interface LeadDrawerProps {
  brand: OrvixBrand;
  id: string;
  open: boolean;
  phone: boolean;
  onClose: () => void;
  onMove: (card: LeadCard, to: LeadStage) => void;
}

export default function LeadDrawer({ brand, id, open, phone, onClose, onMove }: LeadDrawerProps) {
  const env = usePipelineEnv();
  const title = useRef<HTMLHeadingElement>(null);
  const detail = useQuery({ ...leadDetailQuery(env, id), enabled: open });
  const noun = term(brand, "lead", 1);
  const lead = detail.data;
  // Which body is shown: each renders its own title, so a swap replaces the focused heading.
  const shown = lead ? "loaded" : detail.isError ? "missing" : "loading";
  // biome-ignore lint/correctness/useExhaustiveDependencies: `shown` re-applies focus when the title element is replaced.
  useEffect(() => {
    if (!open) return;
    const guardUntil = performance.now() + 1500;
    const ensure = (): boolean => {
      const heading = title.current;
      const popup = heading?.closest<HTMLElement>('[data-slot="lead-drawer"]');
      if (!heading || !popup) return false;
      // Base UI may have focused the bare popup; only a control inside it means someone acted.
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
    // The loading title's replacement drops focus, and the focus trap then picks the popup itself:
    // for a moment after opening, send that back to the title.
    const onFocusIn = (event: FocusEvent) => {
      const target = event.target as HTMLElement | null;
      if (performance.now() < guardUntil && target?.getAttribute("data-slot") === "lead-drawer") {
        requestAnimationFrame(() => void ensure());
      }
    };
    document.addEventListener("focusin", onFocusIn, true);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("focusin", onFocusIn, true);
    };
  }, [open, shown]);
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <SheetContent
        side={phone ? "bottom" : "end"}
        closeLabel="Close details"
        initialFocus={title}
        finalFocus={() =>
          document.querySelector<HTMLElement>(`[data-open-for="${CSS.escape(id)}"]`) ??
          document.querySelector<HTMLElement>("main h1") ??
          true
        }
        data-slot="lead-drawer"
        className={
          phone
            ? "h-[90dvh] gap-0 bg-surface p-0"
            : "w-[min(30rem,calc(100vw-1.5rem))] gap-0 bg-surface p-0"
        }
      >
        {lead ? (
          <Loaded
            brand={brand}
            lead={lead}
            titleRef={title}
            onMove={(to) => onMove(cardOfDetail(lead, env.now()), to)}
          />
        ) : detail.isError ? (
          <Missing
            brand={brand}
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

function Facts({ rows }: { rows: readonly [string, ReactNode][] }) {
  return (
    <dl className="m-0 grid grid-cols-[minmax(7.5rem,auto)_1fr] gap-x-4 gap-y-2 text-ui">
      {rows.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-muted-foreground text-small">{label}</dt>
          <dd className="m-0 min-w-0 break-words text-foreground">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

const notStated = <span className="text-muted-foreground">Not stated</span>;

function Loaded({
  brand,
  lead,
  titleRef,
  onMove,
}: {
  brand: OrvixBrand;
  lead: LeadDetail;
  titleRef: React.RefObject<HTMLHeadingElement | null>;
  onMove: (to: LeadStage) => void;
}) {
  const env = usePipelineEnv();
  const now = env.now();
  const name = leadName(brand, lead);
  const stage = stageLabel(brand, lead.stage);
  const noun = term(brand, "lead", 1);
  const budget = budgetLabel(brand, lead);
  return (
    <>
      <Header
        titleRef={titleRef}
        title={name}
        description={`${noun} · ${sourceLabel(lead.source)}`}
      >
        <div className="flex flex-wrap items-center gap-2">
          <MoveMenu
            variant="button"
            label={`Move ${name}, now in ${stage}`}
            groupLabel="Move to"
            value={lead.stage}
            options={stageOptions(brand)}
            onMove={(to) => onMove(to as LeadStage)}
            triggerProps={{ "data-move-for": lead.id }}
          />
          <StatusBadge tone="demo">Demo</StatusBadge>
        </div>
        <p className="m-0 text-caption text-muted-foreground">
          Added{" "}
          <time dateTime={lead.createdAt} title={absoluteTime(brand.locale, lead.createdAt)}>
            {relativeTime(brand.locale, lead.createdAt, now)}
          </time>{" "}
          · updated{" "}
          <time dateTime={lead.updatedAt} title={absoluteTime(brand.locale, lead.updatedAt)}>
            {relativeTime(brand.locale, lead.updatedAt, now)}
          </time>
        </p>
      </Header>
      <div className="grid">
        <Section title="Summary">
          <Facts
            rows={[
              ["Looking for", lead.intent ?? notStated],
              ["Urgency", lead.urgency ? URGENCY_LABELS[lead.urgency] : notStated],
              ["Score", lead.score === null ? notStated : <Score key="score" score={lead.score} />],
              ["Budget", budget ?? notStated],
            ]}
          />
        </Section>
        <Section title="Contact">
          <Facts
            rows={[
              ["Email", lead.email ?? notStated],
              ["Phone", lead.phone ?? notStated],
            ]}
          />
        </Section>
        <Section title="Qualification">
          {brand.qualification && brand.qualification.length > 0 ? (
            <Facts
              rows={brand.qualification.map((field) => [
                field.label,
                qualificationValue(brand.locale, field, lead.qualification[field.key]) ?? notStated,
              ])}
            />
          ) : (
            <p className="m-0 text-muted-foreground text-small">No qualification fields.</p>
          )}
        </Section>
        <Section title={term(brand, "booking")}>
          <Bookings brand={brand} bookings={lead.bookings} now={now} />
        </Section>
        <Section title="Conversation">
          <Conversation brand={brand} lead={lead} />
        </Section>
      </div>
    </>
  );
}

function Score({ score }: { score: number }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <span className="tabular-nums">{score} of 100</span>
      <span aria-hidden="true" className="h-1.5 w-20 overflow-hidden rounded-capsule bg-neutral-4">
        <span
          className="block h-full rounded-capsule bg-link"
          style={{ inlineSize: `${score}%` }}
        />
      </span>
    </span>
  );
}

function Bookings({
  brand,
  bookings,
  now,
}: {
  brand: OrvixBrand;
  bookings: readonly Booking[];
  now: number;
}) {
  if (bookings.length === 0) {
    return (
      <p className="m-0 text-muted-foreground text-small">
        No {term(brand, "booking").toLocaleLowerCase(brand.locale)} yet.
      </p>
    );
  }
  const upcoming = bookings.filter((b) => b.status === "confirmed" && Date.parse(b.start) > now);
  const rest = bookings
    .filter((b) => !upcoming.includes(b))
    .sort((a, b) => b.start.localeCompare(a.start));
  return (
    <ul className="m-0 grid list-none gap-2 p-0">
      {[...upcoming, ...rest].map((booking) => {
        const past = Date.parse(booking.start) <= now;
        return (
          <li
            key={booking.id}
            data-slot="lead-booking"
            className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 rounded-control border border-border p-3"
          >
            <Avatar name={booking.resource.name} size="sm" locale={brand.locale} />
            <div className="grid min-w-0 gap-1">
              <p className="m-0 inline-flex items-start gap-1.5 font-[600] text-foreground text-ui">
                <CalendarClock aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-link" />
                {booking.label}
              </p>
              <p className="m-0 text-muted-foreground text-small">
                {booking.service.name} with {booking.resource.name}
                {booking.catalogItem ? ` · ${booking.catalogItem.title}` : ""}
              </p>
              <p className="m-0 flex flex-wrap items-center gap-2 text-caption text-muted-foreground">
                <span>Reference {booking.refCode}</span>
                {booking.status === "cancelled" ? (
                  <StatusBadge tone="neutral">Cancelled</StatusBadge>
                ) : past ? (
                  <StatusBadge tone="neutral">Past</StatusBadge>
                ) : (
                  <StatusBadge tone="success">Upcoming</StatusBadge>
                )}
              </p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function Conversation({ brand, lead }: { brand: OrvixBrand; lead: LeadDetail }) {
  const env = usePipelineEnv();
  const id = lead.conversationId;
  const transcript = useQuery({ ...transcriptQuery(env, id ?? ""), enabled: id !== null });
  if (id === null) {
    return (
      <p data-slot="no-conversation" className="m-0 text-muted-foreground text-small">
        No conversation on file. {sourceLabel(lead.source)}.
      </p>
    );
  }
  if (transcript.isError) {
    return (
      <p role="alert" className="m-0 inline-flex items-center gap-1.5 text-danger-text text-small">
        <CircleAlert aria-hidden="true" className="size-4" />
        We couldn't load this conversation.
        <Button variant="link" size="sm" onClick={() => void transcript.refetch()}>
          Try again
        </Button>
      </p>
    );
  }
  if (!transcript.data) {
    return (
      <div aria-hidden="true" className="grid gap-2">
        <Skeleton className="h-10 w-3/4 justify-self-end rounded-surface" />
        <Skeleton className="h-16 w-5/6 rounded-surface" />
        <Skeleton className="h-10 w-2/3 justify-self-end rounded-surface" />
      </div>
    );
  }
  return (
    <div className="grid gap-3">
      {transcript.data.mode === "replay" ? (
        <p className="m-0 flex flex-wrap items-center gap-2 text-caption text-muted-foreground">
          <StatusBadge tone="replay">Replay</StatusBadge>A recorded conversation, not live output.
        </p>
      ) : null}
      <TranscriptLog
        entries={transcriptEntries(brand, transcript.data)}
        speakers={{ user: term(brand, "lead", 1), assistant: "Assistant" }}
        catalogItemLabel={term(brand, "catalogItem", 1)}
      />
    </div>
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
        title={<span className="sr-only">Loading {noun.toLowerCase()} details</span>}
        description={
          <span aria-hidden="true" className="skeleton inline-block h-3.5 w-40 rounded-control" />
        }
      >
        <Skeleton aria-hidden="true" className="h-8 w-36 rounded-capsule" />
      </Header>
      <div aria-hidden="true" className="grid gap-4 p-5">
        {["a", "b", "c"].map((k) => (
          <div key={k} className="grid gap-2">
            <Skeleton className="h-3.5 w-24" />
            <Skeleton className="h-3 w-full" />
            <Skeleton className="h-3 w-5/6" />
            <Skeleton className="h-3 w-2/3" />
          </div>
        ))}
      </div>
    </>
  );
}

function Missing({
  brand,
  notFound,
  titleRef,
  onRetry,
  onClose,
}: {
  brand: OrvixBrand;
  notFound: boolean;
  titleRef: React.RefObject<HTMLHeadingElement | null>;
  onRetry: () => void;
  onClose: () => void;
}) {
  const noun = leadNoun(brand, 1);
  return (
    <>
      <Header
        titleRef={titleRef}
        title={notFound ? `We couldn't find this ${noun}` : `We couldn't load this ${noun}`}
        description={
          notFound
            ? "They may have been removed, or the link is out of date."
            : "Something went wrong on our side. Try again in a moment."
        }
      />
      <div className="flex flex-wrap gap-2 p-5">
        {notFound ? null : (
          <Button variant="smoked" size="sm" onClick={onRetry}>
            Try again
          </Button>
        )}
        <Button variant="ghost" size="sm" onClick={onClose}>
          Back to the pipeline
        </Button>
      </div>
    </>
  );
}
