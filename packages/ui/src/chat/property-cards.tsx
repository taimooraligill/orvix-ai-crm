import type { MediaImage } from "@orvix-ai-crm/contracts";
import ImageOff from "lucide-react/icons/image-off";
import Video from "lucide-react/icons/video";
import { useEffect, useRef, useState } from "react";
import { cn } from "../lib/cn";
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
      <Cover image={card.cover} hasVideo={card.hasVideo} />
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
        <Credit image={card.cover} />
      </div>
    </article>
  );
}

function Cover({ image, hasVideo }: { image: MediaImage | null; hasVideo: boolean }) {
  const [failed, setFailed] = useState(false);
  const img = useRef<HTMLImageElement>(null);
  // An image that failed before React attached its listener reports `complete` with no size.
  useEffect(() => {
    const el = img.current;
    if (el?.complete && el.naturalWidth === 0 && el.currentSrc !== "") setFailed(true);
  }, []);
  const frame = "relative aspect-[3/2] w-full overflow-hidden bg-neutral-3";
  if (image === null || failed) {
    const content = (
      <span aria-hidden="true" className="grid justify-items-center gap-1.5 text-primary-11">
        <ImageOff className="size-5" />
        <span className="line-clamp-3 text-caption">{image?.alt ?? "No photo yet"}</span>
      </span>
    );
    // Scale steps 11–12 are checked against steps 1–2 only (ADR-0012 revision 1.5).
    const fallback = cn(frame, "grid place-items-center bg-primary-2 p-3 text-center");
    return image ? (
      <div data-slot="cover-fallback" role="img" aria-label={image.alt} className={fallback}>
        {content}
      </div>
    ) : (
      <div data-slot="cover-fallback" className={fallback}>
        {content}
      </div>
    );
  }
  const sources = image.variants.filter((v) => v.type !== "image/jpeg");
  const types = [...new Set(sources.map((v) => v.type))];
  return (
    <div className={frame}>
      <picture>
        {types.map((type) => (
          <source
            key={type}
            type={type}
            sizes="15rem"
            srcSet={sources
              .filter((v) => v.type === type)
              .map((v) => `${v.url} ${v.width}w`)
              .join(", ")}
          />
        ))}
        <img
          ref={img}
          src={image.url}
          alt={image.alt}
          width={image.width ?? undefined}
          height={image.height ?? undefined}
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
          className="block size-full object-cover"
        />
      </picture>
      {hasVideo ? (
        <span className="absolute end-2 top-2 inline-flex items-center gap-1 rounded-capsule bg-black/60 px-2 py-0.5 text-caption text-white">
          <Video aria-hidden="true" className="size-3.5" />
          Video
        </span>
      ) : null}
    </div>
  );
}

/** "Photo by <author> on <source>", linked (the providers' attribution format). */
function Credit({ image }: { image: MediaImage | null }) {
  const credit = image?.credit;
  if (!credit) return null;
  const link = "text-muted-foreground underline underline-offset-2 hover:text-foreground";
  return (
    <p data-slot="photo-credit" className="m-0 mt-0.5 text-[0.6875rem] text-muted-foreground">
      Photo
      {credit.authorName ? (
        <>
          {" by "}
          {credit.authorUrl ? (
            <a href={credit.authorUrl} target="_blank" rel="noopener noreferrer" className={link}>
              {credit.authorName}
            </a>
          ) : (
            credit.authorName
          )}
        </>
      ) : null}
      {" on "}
      <a href={credit.sourceUrl} target="_blank" rel="noopener noreferrer" className={link}>
        {credit.sourceName}
      </a>
    </p>
  );
}
