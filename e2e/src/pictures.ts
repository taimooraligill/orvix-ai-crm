/** Which pictures a version has (ADR-0024, design-system §15), from its own gallery. No browser here. */

/** What the tools need of a gallery entry (`apps/platform/src/client/preview/gallery`). */
export interface Entry {
  readonly key: string;
  readonly page: string;
  readonly title: string;
  readonly kind: "state" | "live" | "scene";
  readonly sizes: readonly number[];
  /** `pictureAddresses(entry)`: every look, without the preview header. */
  readonly addresses: readonly string[];
}

export type Theme = "dark" | "light";
export const THEMES: readonly Theme[] = ["dark", "light"];

export interface Picture {
  /** `<name>@<width>-<theme>`: what the reports and `approved.json` call it. */
  readonly id: string;
  /** The entry's key, with the look it's shown in: `chat/approval+drawer`. */
  readonly name: string;
  readonly key: string;
  readonly page: string;
  readonly title: string;
  /** A main page at its real address, not a state of one. */
  readonly main: boolean;
  readonly address: string;
  readonly width: number;
  readonly height: number;
  readonly theme: Theme;
  /** The whole page, not only its first screen (unless a sheet covers it). */
  readonly whole: boolean;
  /** Which screen of the page: 2 is one window further down. */
  readonly screen: 1 | 2;
}

export const PHONE = 390;
export const TABLET = 768;
const HEIGHTS: Readonly<Record<number, number>> = { [PHONE]: 844, [TABLET]: 1024 };
export const heightOf = (width: number): number => HEIGHTS[width] ?? 900;

/** Pages whose lower half matters too. The other pages repeat one kind of row there. */
const WHOLE_PAGES: ReadonlySet<string> = new Set(["landing", "insights", "knowledge", "pipeline"]);

const nameOf = (key: string, address: string): string => {
  const { searchParams } = new URL(address, "http://gallery.invalid");
  const looks = [searchParams.get("host"), searchParams.get("variant")];
  return [key, ...looks.filter((look) => look !== null && look !== "hero")].join("+");
};

/** Every state in both themes at its own sizes, and the main pages once at 768 px, in dark. */
export function picturesOf(entries: readonly Entry[]): Picture[] {
  const list: Picture[] = [];
  for (const theme of THEMES) {
    const widths = new Set([...entries.flatMap((entry) => entry.sizes), TABLET]);
    for (const width of [...widths].sort((a, b) => a - b)) {
      for (const entry of entries) {
        const main = entry.kind === "live";
        const tablet = width === TABLET && main && theme === "dark";
        if (!entry.sizes.includes(width) && !tablet) continue;
        for (const address of entry.addresses) {
          const name = nameOf(entry.key, address);
          const screens = main && entry.page === "catalog" ? ([1, 2] as const) : ([1] as const);
          for (const screen of screens) {
            const shown = screen === 1 ? name : `${name}+second-screen`;
            list.push({
              id: `${shown}@${width}-${theme}`,
              name: shown,
              key: entry.key,
              page: entry.page,
              title: entry.title,
              main,
              address,
              width,
              height: heightOf(width),
              theme,
              whole: WHOLE_PAGES.has(entry.page),
              screen,
            });
          }
        }
      }
    }
  }
  return list;
}

export const fileOf = (id: string): string => `${id.replaceAll("/", "~")}.png`;
