import type { GalleryEntry, GalleryPage } from "./gallery";
import { HOSTS, type Look, resolveAddress, withLook } from "./gallery";

/**
 * The header of a state page: where it sits in the gallery, what it shows, its other looks and its
 * neighbours. `?bar=off` leaves it out, so a picture holds only the page (ADR-0023).
 */

export const LINK = "inline-flex min-h-6 items-center text-link underline-offset-4 hover:underline";
const HERE = "inline-flex min-h-6 items-center font-[650] text-foreground";

export function PreviewBar({ entry, look }: { entry: GalleryEntry; look: Look }) {
  const home = resolveAddress(`/__preview/${entry.page}`);
  const group = home.kind === "gallery" ? (home.page as GalleryPage) : null;
  const states = group?.entries.filter((one) => one.kind === "state") ?? [];
  const index = states.indexOf(entry);
  const near = [
    ["Previous", states[index - 1]],
    ["Next", states[index + 1]],
  ] as const;
  const keep = { host: look.host === "hero" ? null : look.host, dir: look.dir ?? null };
  const here = (change: Partial<Record<"host" | "variant" | "dir", string | null>>) =>
    withLook(entry.address, { ...keep, variant: look.variant, ...change });
  return (
    <header
      data-slot="preview-bar"
      className="mx-auto grid w-full max-w-[90rem] gap-2 px-4 pt-5 md:px-6"
    >
      <p className="eyebrow m-0 text-link">
        <a href="/__preview" className={LINK}>
          Gallery
        </a>{" "}
        ·{" "}
        <a href={`/__preview/${entry.page}`} className={LINK}>
          {group?.title}
        </a>{" "}
        · {index + 1} of {states.length} · sample data
      </p>
      <p className="m-0 max-w-[70ch] text-muted-foreground text-small">
        <span className="font-[650] text-foreground">{entry.title}.</span> {entry.description}
      </p>
      <nav aria-label="Preview options" className="flex flex-wrap gap-x-4 gap-y-1 text-small">
        {entry.hosted
          ? HOSTS.map((host) => (
              <a
                key={host.id}
                href={here({ host: host.id === "hero" ? null : host.id })}
                aria-current={host.id === look.host ? "page" : undefined}
                className={host.id === look.host ? HERE : LINK}
              >
                {host.title}
              </a>
            ))
          : null}
        {entry.variants.map((variant) => (
          <a
            key={variant.id}
            href={here({ variant: look.variant === variant.id ? null : variant.id })}
            className={LINK}
          >
            {look.variant === variant.id ? `Back from: ${variant.title}` : variant.title}
          </a>
        ))}
        {near.map(([label, other]) =>
          other ? (
            <a key={label} href={withLook(other.address, keep)} className={LINK}>
              {label}: {other.title}
            </a>
          ) : null,
        )}
        <a href={withLook(here({}), { bar: "off" })} className={LINK}>
          Without this header
        </a>
      </nav>
    </header>
  );
}
