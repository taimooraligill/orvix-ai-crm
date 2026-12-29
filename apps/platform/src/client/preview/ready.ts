import { frame } from "./actions";
import type { GalleryEntry } from "./gallery";

/**
 * The ready mark (ADR-0023): `data-preview-ready="<page>/<state>"` on `<html>` once the page has
 * settled, so a test knows when to take its picture. Set once per page load. Preview builds only;
 * `check:bundle` fails if it reaches production.
 *
 * Settled means, for a quarter of a second in a row: no request on its way, no click of the state's
 * own still to do, the fonts and the visible images loaded, no finite animation running, and nothing
 * changing in the page; then the visible images are decoded too. The live app also has to show the
 * heading its entry names, loaded data instead of placeholders, and a message box that can send.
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

const finite = (animation: Animation) =>
  animation.playState === "running" && animation.effect?.getComputedTiming().endTime !== Infinity;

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
