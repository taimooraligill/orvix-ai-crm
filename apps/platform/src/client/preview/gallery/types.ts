/**
 * The gallery's lists (ADR-0023, design-system §15): what every preview page is called, where it is
 * and whether it gets a picture. **No app imports in this folder**: Playwright's runner reads these
 * files in plain Node, where `virtual:` modules don't exist. The data behind each state lives in its
 * area's `states.ts`, whose builders are typed by these lists.
 */

/**
 * Every state's "now": Thursday 10 December 2026, 10:00 in Atlanta. State pages are built at this
 * time. Pages that run the live app (`runsApp`) read the browser's clock, so a picture of one needs
 * that clock fixed at this instant.
 */
export const PREVIEW_TIME = "2026-12-10T15:00:00.000Z";

/** The two sizes of the visual tests (design-system §15), as viewport widths. */
export const PHONE = 390;
export const DESKTOP = 1440;
export const SIZES = [PHONE, DESKTOP] as const;

export interface GalleryState {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  /** Viewport widths it's worth looking at; both of `SIZES` when left out. */
  readonly sizes?: readonly number[];
  /** `false`: listed, but it gets no picture. */
  readonly picture?: false;
}

/** A chat state: shown in both hosts, some with a second look. */
export interface ChatGalleryState extends GalleryState {
  readonly variants?: readonly { readonly id: string; readonly title: string }[];
}

/** The live app in one situation. Its `<h1>` says that the right page opened. */
export interface AppGalleryState extends GalleryState {
  readonly heading: string;
}

/** A page at its real address (the mock API answers it), or a scene to play through on it. */
export interface LiveAddress extends AppGalleryState {
  readonly address: string;
}

export type IdOf<List extends readonly { readonly id: string }[]> = List[number]["id"];

/** Joins a list with its builders: typecheck fails when one is missing, extra or misspelt. */
export const withBuilders = <State extends GalleryState, Build>(
  list: readonly State[],
  builders: Readonly<Record<State["id"], Build>>,
): (State & { readonly build: Build })[] =>
  list.map((state) => ({ ...state, build: builders[state.id as State["id"]] }));
