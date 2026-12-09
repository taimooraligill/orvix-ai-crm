import CalendarCheck from "lucide-react/icons/calendar-check";
import type { LandingListing, LandingMessage, LandingScenario, LandingShowcase } from "./types";

/**
 * The hero's sample conversations (ADR-0017 "Revision 1.7"; ADR-0018 D5): the opening of three
 * seed conversations, replayed and labelled "Replay", chosen with the sliding glass switcher above
 * the frame. Every scenario sits in the same grid cell and only the chosen one is visible. Since
 * 1.8b they live inside the chat frame's log (fixed height, scrolling inside), which the visitor's
 * own conversation replaces after the first send.
 */
export function SampleConversations({
  showcase,
  chosen,
}: {
  showcase: LandingShowcase;
  chosen: string;
}) {
  const listings = new Map(showcase.listings.map((l) => [l.key, l]));
  return (
    <>
      <p className="m-0 text-center text-caption text-muted-foreground">
        A replay of a sample conversation with the {showcase.name} assistant. Every answer cites its
        sources.
      </p>
      <div className="grid">
        {showcase.scenarios.map((scenario, i) => (
          <Conversation
            key={scenario.label}
            scenario={scenario}
            listings={listings}
            hidden={String(i) !== chosen}
            eager={i === 0}
          />
        ))}
      </div>
    </>
  );
}

function Conversation({
  scenario,
  listings,
  hidden,
  eager,
}: {
  scenario: LandingScenario;
  listings: ReadonlyMap<string, LandingListing>;
  hidden: boolean;
  eager: boolean;
}) {
  return (
    <ol
      aria-label={scenario.label}
      aria-hidden={hidden || undefined}
      inert={hidden || undefined}
      className={`col-start-1 row-start-1 m-0 grid list-none content-start gap-3 p-0 transition-opacity duration-(--d2) ease-standard ${hidden ? "invisible opacity-0" : "opacity-100"}`}
    >
      {scenario.messages.map((message, i) => (
        <Message
          // Messages are a fixed replay; their order never changes.
          // biome-ignore lint/suspicious/noArrayIndexKey: static replay transcript
          key={i}
          message={message}
          citations={scenario.citations}
          listing={message.listing ? listings.get(message.listing) : undefined}
          eager={eager}
        />
      ))}
    </ol>
  );
}

function Message({
  message,
  citations,
  listing,
  eager,
}: {
  message: LandingMessage;
  citations: readonly string[];
  listing: LandingListing | undefined;
  eager: boolean;
}) {
  const user = message.role === "user";
  const cited = message.parts.flatMap((p) => ("cite" in p ? [p.cite] : []));
  return (
    <li className={`grid gap-2 ${user ? "justify-items-end" : "justify-items-start"}`}>
      <span className="sr-only">{user ? "Visitor:" : "Assistant:"}</span>
      <div
        className={
          user
            ? "max-w-[85%] rounded-surface rounded-ee-md bg-primary px-3.5 py-2.5 text-primary-foreground text-ui"
            : "max-w-[92%] rounded-surface rounded-es-md border border-border bg-surface-2 px-3.5 py-2.5 text-foreground text-ui"
        }
      >
        <p className="m-0">
          {message.parts.map((part, i) =>
            "cite" in part ? (
              <span
                // biome-ignore lint/suspicious/noArrayIndexKey: static replay text
                key={i}
                className="ms-0.5 inline-grid h-[1.15rem] min-w-[1.15rem] place-items-center rounded-capsule bg-soft px-1 align-[0.1em] font-[650] text-[0.6875rem] text-soft-foreground leading-none"
              >
                <span className="sr-only">source </span>
                {part.cite}
              </span>
            ) : (
              // biome-ignore lint/suspicious/noArrayIndexKey: static replay text
              <span key={i}>{part.text}</span>
            ),
          )}
        </p>
        {cited.length > 0 ? (
          <p className="m-0 mt-1.5 text-caption text-muted-foreground">
            Sources:{" "}
            {[...new Set(cited)].map((n, i) => (
              <span key={n}>
                {i > 0 ? " · " : null}
                {n} {citations[n - 1]}
              </span>
            ))}
          </p>
        ) : null}
      </div>
      {listing ? <ListingCard listing={listing} eager={eager} compact /> : null}
      {message.booking ? (
        <div className="flex max-w-[92%] items-center gap-3 rounded-surface border border-border bg-surface px-3.5 py-2.5 shadow-card">
          <span
            aria-hidden="true"
            className="grid size-9 shrink-0 place-items-center rounded-capsule bg-success text-white [&_svg]:size-[18px]"
          >
            <CalendarCheck />
          </span>
          <span className="grid gap-0.5 text-small">
            <span className="font-[650] text-foreground">
              {message.booking.service} booked ·{" "}
              <span className="whitespace-nowrap">{message.booking.timeLabel}</span>
            </span>
            <span className="text-muted-foreground">
              With {message.booking.resource} ·{" "}
              <span className="whitespace-nowrap">Reference {message.booking.reference}</span>
            </span>
          </span>
        </div>
      ) : null}
    </li>
  );
}

/** A listing with its self-hosted walkthrough still (AVIF, then WebP; intrinsic size set). */
export function ListingCard({
  listing,
  eager = false,
  compact = false,
}: {
  listing: LandingListing;
  eager?: boolean;
  compact?: boolean;
}) {
  return (
    <article
      className={`card grid overflow-hidden ${compact ? "w-full max-w-[92%] grid-cols-[7.5rem_minmax(0,1fr)] sm:grid-cols-[9rem_minmax(0,1fr)]" : ""}`}
    >
      <picture className={compact ? "h-full" : ""}>
        <source srcSet={listing.still.avif} type="image/avif" />
        <img
          src={listing.still.webp}
          alt={listing.still.alt}
          width={1920}
          height={1080}
          // Eager in the hero, lazy below the fold. No `fetchpriority="high"`: the hero <h1> is the
          // LCP element at every gate viewport (1.7 checker), so the still mustn't compete with the
          // preloaded fonts.
          loading={eager ? "eager" : "lazy"}
          decoding="async"
          className={`block w-full bg-neutral-3 object-cover ${compact ? "h-full min-h-24" : "aspect-video"}`}
        />
      </picture>
      <div className={`grid content-start gap-1 ${compact ? "p-3" : "p-4"}`}>
        <h3 className="m-0 line-clamp-2 font-[650] text-foreground text-ui">{listing.title}</h3>
        <p className="m-0 font-[650] text-foreground text-small tabular-nums">
          {listing.priceLabel}
        </p>
        <p className="m-0 text-caption text-muted-foreground">
          {(compact ? listing.factLabels.slice(0, 3) : listing.factLabels).join(" · ")}
        </p>
      </div>
    </article>
  );
}
