import { GALLERY, type GalleryEntry, type GalleryPage as Group, looksOf, SIZES } from "./gallery";
import { LINK } from "./preview-bar";

/**
 * `/__preview`: every page and state, grouped by page (ADR-0023). `/__preview/<page>` shows one group.
 */

const KINDS = [
  { kind: "live", title: "Live page", lead: "The app itself, over sample data at today's date." },
  { kind: "state", title: "States", lead: "Fixed pictures of one moment, at a fixed date." },
  { kind: "scene", title: "Try it", lead: "The live app with something about to happen." },
] as const;

export function GalleryIndex({ only }: { only: Group | null }) {
  const groups = only ? [only] : GALLERY;
  // One group's page has no heading of its own between the page's title and the kinds.
  const Kind = only ? "h2" : "h3";
  const count = groups.reduce((sum, group) => sum + group.entries.length, 0);
  return (
    <div data-orvix-preview="" className="min-h-dvh bg-canvas text-foreground">
      <div className="mx-auto grid w-full max-w-6xl gap-10 px-4 py-10 md:px-6 lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-14">
        <header className="grid content-start gap-4 lg:sticky lg:top-10 lg:max-h-[calc(100dvh-5rem)] lg:self-start lg:overflow-y-auto">
          <div className="grid gap-1">
            <h1 id={only?.id} className="display m-0 text-page-title">
              {only ? only.title : "Gallery"}
            </h1>
            <p className="m-0 text-muted-foreground text-small">
              {count} pages and states. Sample data only.
            </p>
          </div>
          <nav aria-label="Pages">
            <ul className="m-0 flex list-none flex-wrap gap-x-4 gap-y-1 p-0 lg:grid">
              {only ? (
                <li>
                  <a href="/__preview" className={LINK}>
                    All pages
                  </a>
                </li>
              ) : (
                GALLERY.map((group) => (
                  <li key={group.id}>
                    <a href={`#${group.id}`} className={LINK}>
                      {group.title}
                    </a>{" "}
                    <span className="text-muted-foreground text-small tabular-nums">
                      {group.entries.length}
                    </span>
                  </li>
                ))
              )}
            </ul>
          </nav>
        </header>
        <main className="grid gap-14">
          {groups.map((group) => (
            <section key={group.id} aria-labelledby={group.id} className="grid gap-6">
              {only ? null : (
                <h2 id={group.id} className="display m-0 scroll-mt-8 text-[1.5rem]">
                  {group.title}
                </h2>
              )}
              {KINDS.map(({ kind, title, lead }) => {
                const entries = group.entries.filter((one) => one.kind === kind);
                return entries.length > 0 ? (
                  <div key={kind} className="grid gap-3">
                    <div className="grid gap-0.5">
                      <Kind className="m-0 font-[650] text-ui">{title}</Kind>
                      <p className="m-0 text-muted-foreground text-small">{lead}</p>
                    </div>
                    <ul className="m-0 grid list-none gap-x-8 gap-y-4 p-0 md:grid-cols-2">
                      {entries.map((one) => (
                        <Item key={one.key} entry={one} />
                      ))}
                    </ul>
                  </div>
                ) : null;
              })}
            </section>
          ))}
        </main>
      </div>
    </div>
  );
}

function Item({ entry }: { entry: GalleryEntry }) {
  const [, ...more] = looksOf(entry);
  const sizes = entry.sizes === SIZES ? null : entry.sizes.map((size) => `${size} px`).join(", ");
  return (
    <li className="grid content-start gap-0.5">
      <a href={entry.address} data-entry={entry.key} className={`${LINK} font-[600]`}>
        {entry.title}
      </a>
      <p className="m-0 text-muted-foreground text-small">
        {entry.description}
        {sizes ? ` Look at it at ${sizes}.` : ""}
      </p>
      {more.length > 0 ? (
        <p className="m-0 flex flex-wrap gap-x-4 text-small">
          {more.map((look) => (
            <a key={look.address} href={look.address} data-entry={entry.key} className={LINK}>
              {look.title}
            </a>
          ))}
        </p>
      ) : null}
    </li>
  );
}

/** An address the gallery doesn't know: a page nobody can take for a state, and never ready. */
export function UnknownAddress({ problem }: { problem: string }) {
  return (
    <main
      data-orvix-preview=""
      data-preview-unknown=""
      className="grid min-h-dvh place-content-center gap-4 bg-danger px-6 text-center text-white"
    >
      <h1 className="display m-0 text-page-title">No such preview page</h1>
      <p className="m-0 text-ui">{problem}</p>
      <p className="m-0">
        <a href="/__preview" className="text-white underline underline-offset-4">
          Open the gallery
        </a>
      </p>
    </main>
  );
}
