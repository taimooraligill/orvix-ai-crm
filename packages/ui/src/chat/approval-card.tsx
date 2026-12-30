import type { SlotOffer } from "@orvix-ai-crm/contracts";
import CalendarClock from "lucide-react/icons/calendar-clock";
import CircleSlash from "lucide-react/icons/circle-slash";
import House from "lucide-react/icons/house";
import TriangleAlert from "lucide-react/icons/triangle-alert";
import { type FormEvent, type ReactNode, useId, useLayoutEffect, useRef, useState } from "react";
import { Avatar } from "../components/avatar";
import { Button } from "../components/button";
import { DemoNotice } from "../components/demo-notice";
import { Field, FieldError, FieldLabel, Input } from "../components/field";
import { StatusBadge } from "../components/status";
import { cn } from "../lib/cn";
import { timeOfSlot } from "./slot-picker";
import type { BookingFlow, ChatTerms, ContactDraft } from "./types";
import type { VerifiedApproval } from "./verify";

/**
 * The approval card, the canonical write (design-system §11 "Stateful controls", ADR-0018 D3).
 * It shows only server-verified data: the slot the server offered with this token and a listing
 * from a server search result (`verifyApproval`); with no match, Approve is disabled and the card
 * says why. Only the Approve click writes. pending → busy (the 1 rem ring, "Booking…") → booked
 * (the 44 px medallion, Undo for 10 s) | declined | slot taken (three alternatives). The
 * primary action never glows: the hero keeps the landing's one glowing action.
 */

export function ProgressRing({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 16 16"
      className={cn("chat-ring size-4 shrink-0", className)}
      fill="none"
    >
      <circle cx="8" cy="8" r="6.25" stroke="currentColor" strokeOpacity="0.3" strokeWidth="2" />
      <path
        d="M8 1.75a6.25 6.25 0 0 1 6.25 6.25"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function CheckMedallion({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      data-slot="check-medallion"
      className={cn(
        "chat-medallion status-gloss grid size-11 shrink-0 place-items-center rounded-capsule bg-success text-white",
        className,
      )}
    >
      <svg aria-hidden="true" viewBox="0 0 24 24" className="size-6" fill="none">
        <path
          d="M6 12.5l4 4 8-9"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}

export interface ApprovalCardProps {
  flow: BookingFlow;
  /** From `verifyApproval` (pending, busy and slot-taken phases). */
  verified: VerifiedApproval;
  terms: ChatTerms;
  locale: string;
  /** A demo's notice before the visitor's details, read with the first of them (ADR-0023). */
  contactNotice?: string | null;
  onApprove?: (contact: ContactDraft) => void;
  onDecline?: () => void;
  onUndo?: () => void;
  onPickAlternative?: (slot: SlotOffer) => void;
  /**
   * Scroll the card into view when it opens: it appears because the visitor picked a time, maybe
   * after scrolling up to do so (1.8b gate). Not for a card that arrives in a message (U1).
   */
  reveal?: boolean;
}

const lower = (s: string, locale: string) => s.toLocaleLowerCase(locale);

export function ApprovalCard(props: ApprovalCardProps) {
  const { flow } = props;
  const card = useRef<HTMLElement>(null);
  const status = useRef<HTMLHeadingElement>(null);
  const hadFocus = useRef(false);
  const titleId = useId();

  useLayoutEffect(() => {
    if (props.reveal) card.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [props.reveal]);

  // After Approve (or Undo, or Not now) the pressed button goes away: move focus to the outcome,
  // but only if it was inside the card (focus never moves for incoming messages; U1).
  useLayoutEffect(() => {
    if (flow.phase === "pending" || flow.phase === "busy") return;
    const active = document.activeElement;
    const lost = active === null || active === document.body;
    if (hadFocus.current && (lost || card.current?.contains(active))) {
      status.current?.focus({ preventScroll: true });
    }
  }, [flow.phase]);

  return (
    <section
      ref={card}
      data-slot="approval-card"
      data-phase={flow.phase}
      aria-labelledby={titleId}
      onFocus={() => {
        hadFocus.current = true;
      }}
      onBlur={(event) => {
        const next = event.relatedTarget;
        if (next instanceof Node && !card.current?.contains(next)) hadFocus.current = false;
      }}
      className="card grid w-full gap-3 p-4"
    >
      {flow.phase === "booked" ? (
        <Booked {...props} flow={flow} titleId={titleId} statusRef={status} />
      ) : flow.phase === "undone" || flow.phase === "declined" ? (
        <Closed {...props} flow={flow} titleId={titleId} statusRef={status} />
      ) : (
        <Pending {...props} flow={flow} titleId={titleId} statusRef={status} />
      )}
    </section>
  );
}

type Part<P extends BookingFlow["phase"]> = ApprovalCardProps & {
  flow: Extract<BookingFlow, { phase: P }>;
  titleId: string;
  statusRef: React.RefObject<HTMLHeadingElement | null>;
};

function Pending({
  flow,
  verified,
  terms,
  locale,
  contactNotice,
  onApprove,
  onDecline,
  onPickAlternative,
  titleId,
  statusRef,
}: Part<"pending" | "busy" | "slot_taken">) {
  const busy = flow.phase === "busy";
  const taken = flow.phase === "slot_taken";
  const [errors, setErrors] = useState<Partial<Record<keyof ContactDraft, string>>>({});
  const { slot, listing, problem } = verified;
  const booking = lower(terms.booking, locale);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy || problem !== null || taken) return;
    const data = new FormData(event.currentTarget);
    const contact: ContactDraft =
      flow.contactMode === "read"
        ? flow.contact
        : {
            name: String(data.get("name") ?? "").trim(),
            email: String(data.get("email") ?? "").trim(),
            phone: String(data.get("phone") ?? "").trim(),
          };
    const next: typeof errors = {};
    if (contact.name === "") next.name = "Enter your name.";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.email)) next.email = "Enter a valid email.";
    setErrors(next);
    if (Object.keys(next).length > 0) {
      const first = event.currentTarget.querySelector<HTMLInputElement>(
        `[name="${Object.keys(next)[0]}"]`,
      );
      first?.focus();
      return;
    }
    onApprove?.(contact);
  };

  return (
    <form noValidate onSubmit={submit} className="grid gap-3">
      <header className="grid gap-1">
        {taken ? (
          <StatusBadge tone="warning" className="justify-self-start">
            <TriangleAlert aria-hidden="true" />
            Just taken
          </StatusBadge>
        ) : (
          <p className="eyebrow m-0 text-link">Confirm your {booking}</p>
        )}
        <h3
          id={titleId}
          ref={statusRef}
          tabIndex={-1}
          className="m-0 font-[650] text-[0.9375rem] text-foreground outline-none"
        >
          {taken
            ? "That time was just booked by someone else"
            : (slot?.service.name ?? `Book a ${booking}`)}
        </h3>
      </header>

      {taken ? (
        <div className="grid gap-2">
          <p className="m-0 text-foreground text-small">
            These are the nearest free times. Choose one to continue.
          </p>
          <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
            {flow.alternatives.map((alt) => (
              <li key={alt.slotToken}>
                <button
                  type="button"
                  data-slot="slot-chip"
                  onClick={() => onPickAlternative?.(alt)}
                  className="inline-flex h-8 items-center rounded-capsule border border-border bg-surface px-3 font-[560] text-foreground text-small tabular-nums transition-[background-color,border-color,color] duration-(--d1) ease-standard hover:border-primary-7 hover:bg-primary-2 pointer-coarse:h-11"
                >
                  <bdi>
                    {alt.label.split(" · ")[0]} · {timeOfSlot(alt, locale)}
                  </bdi>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <>
          <ul className="m-0 grid list-none gap-2.5 p-0">
            <Detail icon={<CalendarClock aria-hidden="true" />} term="When">
              {slot ? (
                <bdi className="tabular-nums">{slot.label}</bdi>
              ) : (
                <span className="text-muted-foreground">Not verified</span>
              )}
            </Detail>
            {slot ? (
              <Detail
                icon={<Avatar name={slot.resource.name} src={slot.resource.avatarUrl} size="sm" />}
                term="With"
              >
                {slot.resource.name}
                {slot.resource.roleTitle ? (
                  <span className="text-muted-foreground"> · {slot.resource.roleTitle}</span>
                ) : null}
              </Detail>
            ) : null}
            {listing ? (
              <Detail icon={<House aria-hidden="true" />} term={terms.catalogItem}>
                {listing.title}
                {listing.locationLabel ? (
                  <span className="text-muted-foreground"> · {listing.locationLabel}</span>
                ) : null}
              </Detail>
            ) : null}
          </ul>

          {flow.contactMode === "edit" ? (
            <fieldset className="m-0 grid min-w-0 gap-2.5 border-0 p-0" disabled={busy}>
              <legend className="mb-2 p-0 font-[620] text-foreground text-small">
                Your details
              </legend>
              {contactNotice ? (
                <DemoNotice id={`${titleId}-notice`}>{contactNotice}</DemoNotice>
              ) : null}
              {/*
                Two columns when the card is wide enough, one in the narrow drawer. An intrinsic
                grid, not a container query: in Chromium a button inside a `container-type`
                element scrolled the chat log on mouse press, so the click never landed (1.8a).
              */}
              <div className="grid grid-cols-[repeat(auto-fit,minmax(12rem,1fr))] gap-2.5">
                <Field invalid={errors.name !== undefined}>
                  <FieldLabel>Name</FieldLabel>
                  <Input
                    name="name"
                    autoComplete="name"
                    defaultValue={flow.contact.name}
                    aria-describedby={contactNotice ? `${titleId}-notice` : undefined}
                  />
                  <FieldError match={errors.name !== undefined}>{errors.name}</FieldError>
                </Field>
                <Field invalid={errors.email !== undefined}>
                  <FieldLabel>Email</FieldLabel>
                  <Input
                    name="email"
                    type="email"
                    autoComplete="email"
                    defaultValue={flow.contact.email}
                  />
                  <FieldError match={errors.email !== undefined}>{errors.email}</FieldError>
                </Field>
              </div>
              <Field>
                <FieldLabel>Phone (optional)</FieldLabel>
                <Input
                  name="phone"
                  type="tel"
                  autoComplete="tel"
                  defaultValue={flow.contact.phone}
                />
              </Field>
            </fieldset>
          ) : (
            <p className="m-0 text-foreground text-small">
              <span className="text-muted-foreground">Your details: </span>
              {flow.contact.name} · {flow.contact.email}
              {flow.contact.phone ? ` · ${flow.contact.phone}` : null}
            </p>
          )}

          {!taken && flow.error && problem === null ? (
            <p
              data-slot="approval-error"
              role="alert"
              className="m-0 flex items-start gap-2 rounded-control border border-border bg-surface-2 p-2.5 text-foreground text-small"
            >
              <TriangleAlert
                aria-hidden="true"
                className="mt-0.5 size-4 shrink-0 text-danger-text"
              />
              {flow.error}
            </p>
          ) : null}

          {problem ? (
            <p
              data-slot="approval-problem"
              className="m-0 flex items-start gap-2 rounded-control border border-border bg-surface-2 p-2.5 text-foreground text-small"
            >
              <TriangleAlert
                aria-hidden="true"
                className="mt-0.5 size-4 shrink-0 text-danger-text"
              />
              {problem === "slot"
                ? "We couldn't match this time to the times we offered. Choose a time from the list above."
                : `We couldn't match this ${lower(terms.catalogItem, locale)} to the results above. Ask again to see it.`}
            </p>
          ) : null}

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="submit"
              data-slot="approve"
              disabled={busy || problem !== null}
              focusableWhenDisabled={busy}
              aria-busy={busy || undefined}
            >
              {busy ? (
                <>
                  <ProgressRing />
                  Booking…
                </>
              ) : (
                `Book ${booking}`
              )}
            </Button>
            <Button type="button" variant="ghost" disabled={busy} onClick={() => onDecline?.()}>
              Not now
            </Button>
          </div>
          <p className="m-0 text-caption text-muted-foreground">
            Nothing is booked until you confirm.
          </p>
        </>
      )}
    </form>
  );
}

function Booked({ flow, terms, locale, onUndo, titleId, statusRef }: Part<"booked">) {
  const { booking } = flow;
  return (
    <>
      <div className="flex items-center gap-3">
        <CheckMedallion />
        <div className="grid gap-0.5">
          <h3
            id={titleId}
            ref={statusRef}
            tabIndex={-1}
            className="m-0 font-[650] text-[0.9375rem] text-foreground outline-none"
          >
            {terms.booking} booked
          </h3>
          <p className="m-0 text-muted-foreground text-small">
            Reference{" "}
            <span className="font-[620] text-foreground tabular-nums">{booking.refCode}</span>
          </p>
        </div>
      </div>
      <ul className="m-0 grid list-none gap-2.5 p-0">
        <Detail icon={<CalendarClock aria-hidden="true" />} term="When">
          <bdi className="tabular-nums">{booking.label}</bdi>
        </Detail>
        <Detail
          icon={<Avatar name={booking.resource.name} src={booking.resource.avatarUrl} size="sm" />}
          term="With"
        >
          {booking.resource.name}
          {booking.resource.roleTitle ? (
            <span className="text-muted-foreground"> · {booking.resource.roleTitle}</span>
          ) : null}
        </Detail>
        {booking.catalogItem ? (
          <Detail icon={<House aria-hidden="true" />} term={terms.catalogItem}>
            {booking.catalogItem.title}
          </Detail>
        ) : null}
      </ul>
      <p className="m-0 text-caption text-muted-foreground">
        To reschedule or cancel, you'll need this reference and your email, {flow.email}.
      </p>
      {flow.undoSecondsLeft !== null ? (
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="smoked" size="sm" onClick={() => onUndo?.()}>
            Undo
          </Button>
          <span className="text-caption text-muted-foreground tabular-nums">
            Available for {flow.undoSecondsLeft} s
          </span>
        </div>
      ) : null}
      <span className="sr-only">{lower(terms.booking, locale)} confirmed</span>
    </>
  );
}

function Closed({ flow, terms, locale, titleId, statusRef }: Part<"undone" | "declined">) {
  const booking = lower(terms.booking, locale);
  return (
    <div className="flex items-start gap-3">
      <span
        aria-hidden="true"
        className="grid size-9 shrink-0 place-items-center rounded-capsule bg-neutral-3 text-muted-foreground [&_svg]:size-[18px]"
      >
        <CircleSlash />
      </span>
      <div className="grid gap-0.5">
        <h3
          id={titleId}
          ref={statusRef}
          tabIndex={-1}
          className="m-0 font-[650] text-[0.9375rem] text-foreground outline-none"
        >
          {flow.phase === "undone" ? `${terms.booking} cancelled` : "No booking made."}
        </h3>
        <p className="m-0 text-muted-foreground text-small">
          {flow.phase === "undone"
            ? `Reference ${flow.booking.refCode} is cancelled, and the time is free again.`
            : `Choose another time above, or ask me to find a different ${booking}.`}
        </p>
      </div>
    </div>
  );
}

function Detail({ icon, term, children }: { icon: ReactNode; term: string; children: ReactNode }) {
  return (
    <li className="grid grid-cols-[1.75rem_minmax(0,1fr)] items-center gap-2.5">
      <span
        aria-hidden="true"
        className="grid size-7 place-items-center text-muted-foreground [&>svg]:size-[18px]"
      >
        {icon}
      </span>
      <p className="m-0 grid min-w-0 leading-tight">
        <span className="text-caption text-muted-foreground">{term}</span>
        <span className="text-foreground text-small">{children}</span>
      </p>
    </li>
  );
}
