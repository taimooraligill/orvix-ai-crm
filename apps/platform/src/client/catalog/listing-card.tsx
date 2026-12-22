import type { CatalogCard } from "@orvix-ai-crm/contracts";
import { ListingCover, StatusBadge } from "@orvix-ai-crm/ui";
import Images from "lucide-react/icons/images";
import type { OrvixBrand } from "../shell/brand-types";
import { cardFacts, cardPrice } from "./format";
import type { CatalogSpec } from "./spec";

/**
 * A listing card (design-system §11 "Catalog"): the cover (with the 1.8a fallback), title, price
 * with its interval, the vertical's card fields and the location; badges for demo rows ("From
 * demo", ADR-0020 D6) and hidden listings. The title button stretches over the card, so the card is
 * one pointer target with one Tab stop, and the ring wraps the card. It opens the editor.
 */
export function ListingCardView({
  brand,
  spec,
  card,
  onOpen,
  onIntent,
}: {
  brand: OrvixBrand;
  spec: CatalogSpec;
  card: CatalogCard;
  onOpen: (id: string) => void;
  onIntent: (id: string) => void;
}) {
  const facts = cardFacts(card, spec);
  return (
    <article
      data-slot="listing-card"
      data-item={card.id}
      onPointerEnter={() => onIntent(card.id)}
      className={[
        "card relative grid h-full grid-rows-[auto_1fr] overflow-hidden p-0",
        "transition-[border-color] duration-(--d1) ease-standard hover:border-neutral-8",
        "outline-ring has-[[data-slot=listing-open]:focus-visible]:outline-2 has-[[data-slot=listing-open]:focus-visible]:outline-offset-2 has-[[data-slot=listing-open]:focus-visible]:outline-solid",
      ].join(" ")}
    >
      <ListingCover
        image={card.coverImage}
        hasVideo={card.hasVideo}
        sizes="(min-width: 1280px) 22rem, (min-width: 640px) 45vw, 92vw"
      />
      <div className="grid content-start gap-1.5 p-4">
        <h3 className="m-0 font-[620] text-foreground text-ui leading-snug">
          <button
            type="button"
            data-slot="listing-open"
            data-open-for={card.id}
            onClick={() => onOpen(card.id)}
            onFocus={() => onIntent(card.id)}
            className="w-full cursor-pointer text-start outline-none after:absolute after:inset-0 after:content-['']"
          >
            <span className="line-clamp-2">{card.title}</span>
          </button>
        </h3>
        <p className="m-0 font-[650] text-foreground text-small tabular-nums">
          {cardPrice(card, brand.locale)}
        </p>
        {facts.length > 0 ? (
          <p className="m-0 text-caption text-muted-foreground">{facts.join(" · ")}</p>
        ) : null}
        {card.locationLabel ? (
          <p className="m-0 truncate text-caption text-muted-foreground">{card.locationLabel}</p>
        ) : null}
        <ListingBadges card={card} />
      </div>
    </article>
  );
}

/** From demo, Hidden from visitors, the photo count. Always one line, so cards align. */
export function ListingBadges({ card }: { card: CatalogCard }) {
  return (
    <div className="mt-1 flex min-h-6 flex-wrap items-center gap-1.5">
      {card.origin === "inherited" ? <StatusBadge tone="demo">From demo</StatusBadge> : null}
      {card.active ? null : <StatusBadge tone="neutral">Hidden from visitors</StatusBadge>}
      {card.imageCount > 0 ? (
        <span className="inline-flex items-center gap-1 text-caption text-muted-foreground">
          <Images aria-hidden="true" className="size-3.5" />
          {card.imageCount === 1 ? "1 photo" : `${card.imageCount} photos`}
        </span>
      ) : (
        <span className="text-caption text-muted-foreground">No photos</span>
      )}
    </div>
  );
}
