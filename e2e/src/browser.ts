import type { Browser, BrowserContext, BrowserContextOptions, Page } from "@playwright/test";
import type { Theme } from "./pictures";

/**
 * How every check opens a page (ADR-0024): the browser's clock at the gallery's time, a network that
 * is always there, no way to a real photo, real letter widths, and scrollbars as a visitor has them.
 */

/** `PREVIEW_TIME` in the gallery's `types.ts`; `pictures.test.ts` keeps them equal. */
export const NOW = "2026-12-10T15:00:00.000Z";

/**
 * Letters keep their real widths (Chrome on Linux rounds them to whole pixels), scrollbars show, and
 * no name but this machine's own can be found. One process per site, because the mock's service
 * worker keeps the process of every closed page alive for a while: 9.5 GB instead of 3.5.
 */
export const CHROMIUM = {
  args: [
    "--font-render-hinting=none",
    "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1",
    "--process-per-site",
  ],
  ignoreDefaultArgs: ["--hide-scrollbars"],
};

/** Narrower windows are phones and tablets. */
export const TOUCH_BELOW = 1024;

export interface Look {
  readonly width: number;
  readonly height: number;
  readonly theme: Theme;
  /** Text size in the app's own Appearance sheet. */
  readonly text?: "s" | "m" | "l";
  /** As on a phone or a tablet; below `TOUCH_BELOW` unless it says otherwise. */
  readonly touch?: boolean;
  /** The workspace's side bar, as somebody left it; the page decides otherwise. */
  readonly rail?: "expanded" | "collapsed";
}

interface Ways {
  /** Plain stand-ins instead of photos. */
  readonly standIns: boolean;
  /** For a picture: nothing ends while it's made, and nothing stands on half a pixel (`prepare`). */
  readonly hold?: boolean;
}

/** Runs in the page, before anything else. */
function prepare({ standIns, hold, storage }: Ways & { storage: Record<string, string> }) {
  localStorage.clear();
  for (const [name, value] of Object.entries(storage)) localStorage.setItem(name, value);
  // The chat doesn't send without a network, and the laptop's Wi-Fi drops (1.13's stuck pages).
  Object.defineProperty(Navigator.prototype, "onLine", { get: () => true });
  addEventListener("offline", (event) => event.stopImmediatePropagation(), true);
  if (hold) {
    // A moved card's tint lasts 1.6 s, a message 3.6 or 10 s: on a busy machine the picture came
    // after it now and then. A page that waits for such a timer never gets ready, so it fails.
    const later = window.setTimeout;
    const held = (ms: number) => ms >= 1600 && ms <= 10_000;
    window.setTimeout = ((run: TimerHandler, ms = 0, ...rest: unknown[]) =>
      later(run, held(ms) ? ms * 1000 : ms, ...rest)) as typeof window.setTimeout;
    // For a picture of a whole page the browser makes the window 1 px wide for a moment (4 px on
    // touch). The app changed to its phone layout and back, and lost what a state had set up: an open
    // menu, a board scrolled to its end. Meanwhile it gets the answer from before.
    const matches = Object.getOwnPropertyDescriptor(MediaQueryList.prototype, "matches")?.get;
    const answers = new Map<string, boolean>();
    Object.defineProperty(MediaQueryList.prototype, "matches", {
      get(this: MediaQueryList) {
        const before = innerWidth < 10 ? answers.get(this.media) : undefined;
        const answer = before ?? matches?.call(this);
        answers.set(this.media, answer);
        return answer;
      },
    });
    // In the middle of an odd width a message stands on half a pixel, and its letters came out on
    // either side of it, by chance. From the start, because the browser keeps what it drew first.
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(`[data-slot="toaster"] {
      margin-left: round(down, (100% - min(26rem, 100vw - 2rem)) / 2, 1px) !important;
    }`);
    document.adoptedStyleSheets.push(sheet);
  }
  if (!standIns) return;
  // The mocks look every photo up in a list of local copies (`mocks/image-cache.ts`). This list has a
  // stand-in for each, in every browser: Playwright can't see what a service worker loads in Firefox
  // and WebKit, so replacing the photos on their way would miss them there.
  const list = new Proxy<Record<string, string>>(
    {},
    {
      get: (_, photo) =>
        typeof photo === "string" && photo.startsWith("https://")
          ? `stand-in?photo=${encodeURIComponent(photo)}`
          : undefined,
    },
  );
  const send = window.fetch;
  window.fetch = async (input, init) => {
    const url = input instanceof Request ? input.url : String(input);
    if (!url.endsWith("/__unsplash/manifest.json")) return send(input, init);
    const answer = Response.json({});
    answer.json = async () => list;
    return answer;
  };
}

export async function contextFor(
  browser: Browser,
  { width, height, theme, text = "m", touch = width < TOUCH_BELOW, rail }: Look,
  { standIns, hold = false }: Ways,
): Promise<BrowserContext> {
  const options: BrowserContextOptions = {
    viewport: { width, height },
    reducedMotion: "reduce",
    locale: "en-US",
    // Not the office's: times are shown in both.
    timezoneId: "Asia/Karachi",
    hasTouch: touch,
    // On a phone the scrollbar floats over the page. Firefox has no such mode.
    ...(browser.browserType().name() === "firefox" ? {} : { isMobile: touch }),
  };
  const context = await browser.newContext(options);
  await context.clock.setFixedTime(new Date(NOW));
  const storage = {
    "orvix:appearance": JSON.stringify({ mode: theme, text }),
    ...(rail ? { "orvix:rail": rail } : {}),
  };
  await context.addInitScript(prepare, { standIns, hold, storage });
  return context;
}

/** A photo that two states ask for so that it's missing (the chat's and the listings'). */
const WITHDRAWN = "photo-withdrawn-orvix-preview";

/** What goes wrong on a page while it's open: script errors, and anything asked of another host. */
export function watch(page: Page): string[] {
  const problems: string[] = [];
  const say = (what: string) => {
    if (!problems.includes(what)) problems.push(what);
  };
  page.on("pageerror", (error) => say(`script error: ${error.message.split("\n")[0]}`));
  const foreign = (url: string) => /^https?:/.test(url) && new URL(url).hostname !== "127.0.0.1";
  const asked = (url: string) =>
    say(
      new URL(url).hostname === "images.unsplash.com"
        ? "asked for a real photo"
        : `asked another host: ${new URL(url).hostname}`,
    );
  page.on("requestfailed", (request) => {
    // A page that closes or moves on drops what it no longer needs.
    if (foreign(request.url()) && request.failure()?.errorText !== "net::ERR_ABORTED") {
      asked(request.url());
    }
  });
  page.on("response", (response) => {
    if (!foreign(response.url())) return;
    if (!response.fromServiceWorker()) asked(response.url());
    // Otherwise the fallback icon would be drawn, in both versions, and nobody would know.
    else if (response.status() >= 400 && !response.url().includes(WITHDRAWN)) {
      const { pathname } = new URL(response.url());
      say(`a photo isn't in the local list: ${pathname} (pnpm --filter @orvix-ai-crm/e2e photos)`);
    }
  });
  return problems;
}

/** Nothing moves any more: two frames in a row without a running animation that will end. */
export async function still(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const moving = () =>
      document
        .getAnimations()
        .some(
          ({ playState, effect }) =>
            playState === "running" && effect?.getComputedTiming().endTime !== Infinity,
        );
    for (let calm = 0; calm < 2; calm = moving() ? 0 : calm + 1) {
      await new Promise((done) => requestAnimationFrame(done));
    }
  });
}

/** Opens a gallery address and waits until the page says what it shows (`preview/ready.ts`). */
export async function openPage(page: Page, url: string, key: string | null): Promise<void> {
  await page.goto(url, { timeout: 15_000 });
  const mark = await page.waitForFunction(
    () => {
      const failed = document.querySelector('[data-slot="mocks-failed"]')?.textContent;
      if (failed) throw new Error(failed);
      return document.documentElement.getAttribute("data-preview-ready");
    },
    null,
    { timeout: 20_000 },
  );
  const shown = await mark.jsonValue();
  if (key !== null && shown !== key) throw new Error(`it shows ${shown}, not ${key}`);
}
