import { CALENDAR } from "./calendar";
import { CATALOG } from "./catalog";
import { CHAT } from "./chat";
import { CLIENT_SITE } from "./client-site";
import { DESIGN } from "./design";
import { ERRORS } from "./errors";
import { FRAME } from "./frame";
import { INSIGHTS } from "./insights";
import { KNOWLEDGE } from "./knowledge";
import { LANDING } from "./landing";
import { LIVE, SCENES } from "./live";
import { PIPELINE } from "./pipeline";
import type { ChatGalleryState, GalleryState, LiveAddress } from "./types";
import { SIZES } from "./types";

export { PREVIEW_TIME, SIZES } from "./types";

/**
 * Every preview page, grouped as the gallery shows them (`/__preview`; ADR-0023, design-system §15),
 * and the one lookup from an address to its entry. The app, the tests and Playwright all use it.
 */

/** Where a chat state can stand: the landing's hero (the default) or the workspace's assistant. */
export const HOSTS = [
  { id: "hero", title: "On the landing page" },
  { id: "drawer", title: "In the workspace" },
] as const;
export type Host = (typeof HOSTS)[number]["id"];

export interface GalleryEntry {
  /** `<page>/<id>`: the value of the ready mark. */
  readonly key: string;
  readonly page: PageId;
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly address: string;
  /** `state`: a state page. `live`: the app at its own address. `scene`: one to play through. */
  readonly kind: "state" | "live" | "scene";
  readonly sizes: readonly number[];
  readonly picture: boolean;
  /** It can stand in both hosts (`?host=`). */
  readonly hosted: boolean;
  /** Second looks (`?variant=`). */
  readonly variants: readonly { readonly id: string; readonly title: string }[];
  /** The live app, inside a state page or at its own address; its `<h1>`, and it needs a fixed clock. */
  readonly heading: string | null;
}

export type PageId =
  | "landing"
  | "chat"
  | "frame"
  | "pipeline"
  | "catalog"
  | "knowledge"
  | "calendar"
  | "insights"
  | "client-site"
  | "errors"
  | "design";

export interface GalleryPage {
  readonly id: PageId;
  readonly title: string;
  readonly entries: readonly GalleryEntry[];
}

type Listed = GalleryState &
  Partial<Pick<ChatGalleryState, "variants">> &
  Partial<Pick<LiveAddress, "address" | "heading">>;

const entry = (
  page: PageId,
  kind: GalleryEntry["kind"],
  item: Listed,
  { address, hosted }: { address: string; hosted: boolean },
): GalleryEntry => ({
  key: `${page}/${item.id}`,
  page,
  id: item.id,
  title: item.title,
  description: item.description,
  address,
  kind,
  sizes: item.sizes ?? SIZES,
  picture: item.picture !== false,
  hosted,
  variants: item.variants ?? [],
  heading: item.heading ?? null,
});

const states = (page: PageId, list: readonly Listed[], hosted: readonly string[] | "all" = []) =>
  list.map((item) =>
    entry(page, "state", item, {
      address: page === "design" ? `/__preview/${item.id}` : `/__preview/${page}/${item.id}`,
      hosted: hosted === "all" || hosted.includes(item.id),
    }),
  );
const at = (page: PageId, kind: "live" | "scene", lists: Partial<Record<PageId, unknown>>) =>
  ((lists[page] ?? []) as readonly LiveAddress[]).map((item) =>
    entry(page, kind, item, { address: item.address, hosted: false }),
  );

const page = (id: PageId, title: string, list: readonly GalleryEntry[]): GalleryPage => ({
  id,
  title,
  entries: [...at(id, "live", LIVE), ...list, ...at(id, "scene", SCENES)],
});

export const GALLERY: readonly GalleryPage[] = [
  page("landing", "Landing page", states("landing", LANDING)),
  page("chat", "Assistant", states("chat", CHAT, "all")),
  page("frame", "Workspace frame", states("frame", FRAME)),
  page("pipeline", "Pipeline", states("pipeline", PIPELINE)),
  page("catalog", "Properties", states("catalog", CATALOG)),
  page("knowledge", "Knowledge", states("knowledge", KNOWLEDGE)),
  page("calendar", "Calendar", states("calendar", CALENDAR)),
  page("insights", "Insights", states("insights", INSIGHTS)),
  page(
    "client-site",
    "A client's own site",
    states("client-site", CLIENT_SITE, ["chat", "booking-form"]),
  ),
  page("errors", "Error pages", states("errors", ERRORS)),
  page("design", "Design system", states("design", DESIGN)),
];

export const ENTRIES: readonly GalleryEntry[] = GALLERY.flatMap((group) => group.entries);

/** Address switches that change how an entry is drawn, not which entry it is. */
export interface Look {
  readonly host: Host;
  readonly variant: string | null;
  readonly dir: "rtl" | undefined;
  /** `?bar=off`: without the preview header, for pictures. */
  readonly bar: boolean;
}

export type Resolved =
  | { readonly kind: "gallery"; readonly page: GalleryPage | null }
  | { readonly kind: "entry"; readonly entry: GalleryEntry; readonly look: Look }
  | { readonly kind: "unknown"; readonly problem: string };

const PREVIEW = "/__preview";
const LOOKS = ["host", "variant", "dir", "bar"];
const parse = (address: string) => {
  const url = new URL(address, "http://gallery.invalid");
  return { path: url.pathname.replace(/(?<=.)\/+$/, ""), params: url.searchParams };
};
const pathOf = new Map(ENTRIES.map((one) => [one, parse(one.address)]));

/** What an address opens. Anything the gallery doesn't list is `unknown`, a misspelt switch too. */
export function resolveAddress(address: string): Resolved {
  const { path, params } = parse(address);
  const unknown = (problem: string): Resolved => ({ kind: "unknown", problem });
  if (path === PREVIEW) return { kind: "gallery", page: null };
  // The entry whose own switches (`?panel=ai`) are all in the address; the most specific one wins.
  const found = ENTRIES.filter((one) => {
    const own = pathOf.get(one);
    return own?.path === path && [...own.params].every(([name, v]) => params.get(name) === v);
  }).sort((a, b) => (pathOf.get(b)?.params.size ?? 0) - (pathOf.get(a)?.params.size ?? 0))[0];
  if (!found) {
    const [, name = "", ...rest] = path.slice(1).split("/");
    const group = GALLERY.find((one) => one.id === name);
    if (path.startsWith(`${PREVIEW}/`) && group) {
      return rest.length === 0
        ? { kind: "gallery", page: group }
        : unknown(`The ${group.title} page has no state called “${rest.join("/")}”.`);
    }
    return unknown(`The gallery has no page called “${path}”.`);
  }
  if (found.kind !== "state") {
    // A live page has switches of its own; one that names a scene must be spelt right.
    for (const name of ["chat", "live", "docs", "insights", "mock"]) {
      if (params.has(name) && !pathOf.get(found)?.params.has(name)) {
        return unknown(`The gallery doesn't list ${path}?${name}=${params.get(name)}.`);
      }
    }
  }
  const choice = (name: string, allowed: readonly string[]) => {
    const value = params.get(name);
    return value === null || allowed.includes(value)
      ? null
      : `“${value}” isn't a ${name} of this page (${allowed.join(", ") || "it has none"}).`;
  };
  const problem =
    choice("host", found.hosted ? HOSTS.map((host) => host.id) : []) ??
    choice(
      "variant",
      found.variants.map((variant) => variant.id),
    ) ??
    choice("dir", ["ltr", "rtl"]) ??
    choice("bar", ["off"]);
  if (problem) return unknown(problem);
  // The design pages have switches of their own (`?workspace=`, `?density=`).
  if (found.kind === "state" && found.page !== "design") {
    const extra = [...params.keys()].find((name) => !LOOKS.includes(name));
    if (extra) return unknown(`A state page has no switch called “${extra}”.`);
  }
  return {
    kind: "entry",
    entry: found,
    look: {
      host: (params.get("host") as Host | null) ?? "hero",
      variant: params.get("variant"),
      dir: params.get("dir") === "rtl" ? "rtl" : undefined,
      bar: params.get("bar") !== "off",
    },
  };
}

/** The gallery entry behind an address, if it has one. */
export function entryFor(address: string): GalleryEntry | undefined {
  const found = resolveAddress(address);
  return found.kind === "entry" ? found.entry : undefined;
}

/** `address` with switches added, such as `{ bar: "off" }`. */
export function withLook(address: string, look: Partial<Record<string, string | null>>): string {
  const { path, params } = parse(address);
  for (const [name, value] of Object.entries(look)) {
    if (value) params.set(name, value);
  }
  const query = params.toString().replaceAll("%3A", ":");
  return query ? `${path}?${query}` : path;
}

/** Every look of an entry: both hosts of a chat state, and its variants in each. */
export function looksOf(one: GalleryEntry): { title: string; address: string }[] {
  const hosts = one.hosted ? HOSTS : [null];
  const variants = [null, ...one.variants];
  return hosts.flatMap((host) =>
    variants.map((variant) => ({
      title:
        [host?.title, variant?.title].filter((part) => part !== undefined).join(", ") || one.title,
      address: withLook(one.address, { host: host?.id ?? null, variant: variant?.id ?? null }),
    })),
  );
}

/** The addresses to photograph: every look, without the preview header on state pages. */
export function pictureAddresses(one: GalleryEntry): string[] {
  if (!one.picture) return [];
  return looksOf(one).map(({ address }) =>
    one.kind === "state" ? withLook(address, { bar: "off" }) : address,
  );
}
