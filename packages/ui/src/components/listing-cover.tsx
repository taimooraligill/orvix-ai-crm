import type { MediaImage } from "@orvix-ai-crm/contracts";
import ImageOff from "lucide-react/icons/image-off";
import Video from "lucide-react/icons/video";
import { useEffect, useRef, useState } from "react";
import { cn } from "../lib/cn";

/**
 * A listing's cover (1.8a, shared since 1.10a; ADR-0020 D4): a `<picture>` from `variants` (AVIF,
 * then WebP) with its intrinsic size, 3:2. A missing or withdrawn photo (the 1.4b note) swaps in a
 * brand-tinted placeholder of the same size that shows the alt text ("No photo yet" without one);
 * the credit stays (Unsplash and Coverr terms require attribution). `thumb` is the table's small
 * version: the same fallback with the icon only, and a clip icon without its label.
 */

export function ListingCover({
  image,
  hasVideo,
  sizes = "15rem",
  variant = "card",
  emptyLabel = "No photo yet",
  className,
}: {
  image: MediaImage | null;
  hasVideo: boolean;
  /** The `<source sizes>`: the cover's rendered width. */
  sizes?: string;
  variant?: "card" | "thumb";
  /** Shown when the listing has no photo at all. */
  emptyLabel?: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const img = useRef<HTMLImageElement>(null);
  // An image that failed before React attached its listener reports `complete` with no size.
  useEffect(() => {
    const el = img.current;
    if (el?.complete && el.naturalWidth === 0 && el.currentSrc !== "") setFailed(true);
  }, []);
  const thumb = variant === "thumb";
  const frame = cn(
    "relative aspect-[3/2] w-full overflow-hidden bg-neutral-3",
    thumb && "rounded-[6px]",
    className,
  );
  if (image === null || failed) {
    const content = (
      <span aria-hidden="true" className="grid justify-items-center gap-1.5 text-primary-11">
        <ImageOff className={thumb ? "size-4" : "size-5"} />
        {thumb ? null : (
          <span className="line-clamp-3 text-caption">{image?.alt ?? emptyLabel}</span>
        )}
      </span>
    );
    // Scale steps 11–12 are checked against steps 1–2 only (ADR-0012 revision 1.5).
    const fallback = cn(
      frame,
      "grid place-items-center bg-primary-2 text-center",
      thumb ? "p-1" : "p-3",
    );
    return image ? (
      <div data-slot="cover-fallback" role="img" aria-label={image.alt} className={fallback}>
        {content}
      </div>
    ) : (
      <div data-slot="cover-fallback" data-empty="" className={fallback}>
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
            sizes={sizes}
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
        thumb ? (
          <span className="absolute end-0.5 top-0.5 inline-flex rounded-full bg-black/60 p-0.5 text-white">
            <Video aria-label="Video" className="size-3" />
          </span>
        ) : (
          <span className="absolute end-2 top-2 inline-flex items-center gap-1 rounded-capsule bg-black/60 px-2 py-0.5 text-caption text-white">
            <Video aria-hidden="true" className="size-3.5" />
            Video
          </span>
        )
      ) : null}
    </div>
  );
}

/** "Photo by <author> on <source>", linked (the providers' attribution format). */
export function PhotoCredit({ image }: { image: MediaImage | null }) {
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
