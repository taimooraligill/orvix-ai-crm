import type { Query, QueryClient } from "@tanstack/react-query";
import { frame } from "./actions";
import type { GalleryEntry } from "./gallery";

/**
 * The ready mark (ADR-0023): `data-preview-ready="<page>/<state>"` on `<html>` once the page has
 * settled, so a test knows when to take its picture. Set once per page load. Preview builds only;
 * `check:bundle` fails if it reaches production.
 *
 * Settled means, for a quarter of a second in a row: no request on its way or about to be tried again,
 * no code still loading, no click of the state's own still to do, the fonts and the visible images
 * loaded, no finite animation running, and nothing changing in the page; then the visible images are
 * decoded too. The live app also has to show the heading its entry names, loaded data instead of
 * placeholders, and a message box that can send.
 *
 * A mark that comes too early is worse than none: the same wrong picture comes back each time, so
 * drawing it again can't show the mistake (1.14b).
 */

const MARK = "data-preview-ready";
const QUIET_POLLS = 5;
const POLL_MS = 50;

let requests = 0;
let holds = 0;
/** The state page that was drawn; it stays `null` on a live page, which has only its address. */
let shown: string | null = null;

/** A state page says what it drew. */
export function drawn(key: string): void {
  shown = key;
}

/** Runs a state's own clicks; the page isn't ready before they're done, or ever if one fails. */
export async function during(work: Promise<unknown>): Promise<void> {
  holds++;
  await work;
  holds--;
}

const clients = new Set<QueryClient>();
/** The page's queries. A failed one waits a second before its next try, and nothing moves meanwhile. */
export function watchQueries(client: QueryClient): void {
  clients.add(client);
}
/** About to be tried again, or held back without a network. A first try that never ends isn't. */
const waiting = ({ state }: Query) =>
  state.fetchStatus === "paused" ||
  (state.fetchStatus === "fetching" && state.fetchFailureCount > 0);
const tryingAgain = () =>
  [...clients].some((client) => client.getQueryCache().getAll().some(waiting));

/** The code of a sheet or a panel that's asked for and not here yet: Vite adds a link for each file. */
const codeOnItsWay = new Set<EventTarget>();
/** `arrived` runs when a file is here: what it draws comes a moment later. */
function watchCode(arrived: () => void): void {
  new MutationObserver((changes) => {
    for (const link of changes.flatMap((change) => [...change.addedNodes])) {
      if (link instanceof HTMLLinkElement && link.rel === "modulepreload") codeOnItsWay.add(link);
    }
  }).observe(document.head, { childList: true });
  const done = ({ target }: Event) => {
    if (target && codeOnItsWay.delete(target)) arrived();
  };
  document.addEventListener("load", done, true);
  document.addEventListener("error", done, true);
}

const onScreen = (el: Element) => {
  const { top, bottom, left, right } = el.getBoundingClientRect();
  return bottom > 0 && top < innerHeight && right > 0 && left < innerWidth;
};
/** Not there yet, or broken: a picture with a hole in it isn't the page. */
const loading = (image: HTMLImageElement) =>
  (!image.complete || image.naturalWidth === 0) && onScreen(image);

/** A loaded photo can still be missing from the next frame: the browser decodes it on the side. */
const painted = async () => {
  await Promise.all([...document.images].filter(onScreen).map((image) => image.decode()));
  await frame();
  await frame();
};

/** It will end. In Firefox one inside a closed `<details>` never does: nothing draws it. */
const finite = ({ playState, effect }: Animation) =>
  playState === "running" &&
  effect?.getComputedTiming().endTime !== Infinity &&
  !(effect instanceof KeyframeEffect && effect.target?.checkVisibility() === false);

function appSettled(heading: string): boolean {
  const title = document.querySelector("h1")?.textContent?.trim();
  return (
    title === heading &&
    document.querySelector(".skeleton") === null &&
    document.querySelector('[data-slot="send"]:disabled') === null &&
    document.querySelector('[data-live-status]:not([data-live-status="live"])') === null
  );
}

const settled = (heading: string | null) =>
  document.readyState === "complete" &&
  requests === 0 &&
  holds === 0 &&
  !tryingAgain() &&
  codeOnItsWay.size === 0 &&
  document.fonts.status === "loaded" &&
  ![...document.images].some(loading) &&
  !document.getAnimations().some(finite) &&
  (heading === null || appSettled(heading));

/** Counts requests from here on, then marks the page once it has settled. */
export function watchReady(entry: GalleryEntry): void {
  const send = window.fetch;
  window.fetch = async (...request) => {
    requests++;
    try {
      return await send(...request);
    } finally {
      requests--;
    }
  };
  let changed = true;
  watchCode(() => {
    changed = true;
  });
  const changes = new MutationObserver(() => {
    changed = true;
  });
  changes.observe(document.body, {
    subtree: true,
    childList: true,
    attributes: true,
    characterData: true,
  });
  let quiet = 0;
  const look = () => {
    const key = shown ?? (entry.kind === "state" ? null : entry.key);
    quiet = key !== null && !changed && settled(entry.heading) ? quiet + 1 : 0;
    changed = false;
    if (key === null || quiet < QUIET_POLLS) {
      setTimeout(look, POLL_MS);
      return;
    }
    changes.disconnect();
    void painted().then(() => document.documentElement.setAttribute(MARK, key));
  };
  look();
}
