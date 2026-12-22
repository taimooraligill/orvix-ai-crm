import { ListingCover, PhotoCredit } from "../components/listing-cover";
import type { PropertyCardView } from "./types";

/**
 * Listing cards in the chat (design-system §11): a scroll-snap row where the next card peeks. The
 * cover is a `<picture>` from `variants` (AVIF, then WebP) with its intrinsic size. A missing or
 * withdrawn photo (PLAN 1.8 note from 1.4b) swaps in a brand-tinted placeholder of the same size
 * that shows the alt text; the credit stays (Unsplash and Coverr terms require attribution).
 */

export function PropertyCards({
  cards,
  label,
}: {
  cards: readonly PropertyCardView[];
  /** Accessible name of the row, e.g. "3 properties". */
  label: string;
}) {
  return (
    <section aria-label={label} className="grid min-w-0">
      <ul
        // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrollable region must be keyboard-reachable (axe scrollable-region-focusable)
        tabIndex={0}
        className="chat-cards m-0 flex list-none gap-2.5 overflow-x-auto p-0.5 pb-2"
      >
        {cards.map((card) => (
          <li key={card.id} className="w-[min(15rem,78%)] shrink-0">
            <PropertyCard card={card} />
          </li>
        ))}
      </ul>
    </section>
  );
}

export function PropertyCard({ card }: { card: PropertyCardView }) {
  return (
    <article data-slot="property-card" className="card grid h-full overflow-hidden">
      <ListingCover image={card.cover} hasVideo={card.hasVideo} />
      <div className="grid content-start gap-1 p-3">
        <h3 className="m-0 line-clamp-2 font-[650] text-foreground text-ui">{card.title}</h3>
        <p className="m-0 font-[650] text-foreground text-small tabular-nums">{card.priceLabel}</p>
        {card.factLabels.length > 0 ? (
          <p className="m-0 text-caption text-muted-foreground">
            {card.factLabels.slice(0, 3).join(" · ")}
          </p>
        ) : null}
        {card.locationLabel ? (
          <p className="m-0 truncate text-caption text-muted-foreground">{card.locationLabel}</p>
        ) : null}
        <PhotoCredit image={card.cover} />
      </div>
    </article>
  );
}
