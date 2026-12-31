import type { Browser, BrowserContext, Page } from "@playwright/test";
import { contextFor, openPage, TOUCH_BELOW, watch } from "./browser";
import type { Picture } from "./pictures";

/** Draws pictures of one version. The context stays open between pages, so its code is loaded once. */

export interface Drawn {
  readonly png: Buffer;
  /** Tries that got stuck before this one. */
  readonly stuck: readonly string[];
  readonly problems: readonly string[];
}

const TRIES = 3;
/** A picture that takes this long is stuck: the slowest page takes about 6 s on a busy machine. */
const LIMIT_MS = 40_000;
/** A context's memory grows with every page. */
const PAGES_PER_CONTEXT = 60;

/** Everything a whole picture needs, also what loads only when it comes into view. */
async function loadAll(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const step = () => new Promise((done) => requestAnimationFrame(() => done(null)));
    for (let y = 0; y < document.documentElement.scrollHeight; y += innerHeight) {
      scrollTo({ top: y, behavior: "instant" });
      await step();
      await step();
    }
    scrollTo({ top: 0, behavior: "instant" });
  });
  await imagesDone(page, true);
}

/** The photos in view, or in view at any height of a whole page. The others aren't asked for yet. */
async function imagesDone(page: Page, whole = false): Promise<void> {
  await page.waitForFunction(
    (anyHeight) =>
      [...document.images].every((image) => {
        const { top, bottom, left, right } = image.getBoundingClientRect();
        const shows =
          right > 0 && left < innerWidth && (anyHeight || (bottom > 0 && top < innerHeight));
        return image.complete || !shows || !image.checkVisibility();
      }),
    whole,
    { timeout: 10_000 },
  );
  await page.evaluate(async () => {
    const drawn = [...document.images].filter((image) => image.naturalWidth > 0);
    await Promise.all(drawn.map((image) => image.decode().catch(() => undefined)));
  });
}

/**
 * What would differ from one picture to the next by chance:
 * - An animation that has ended can stay on the screen with its last frame, not with what comes after
 *   it: under reduced motion the thinking dots were dim or bright. New styles draw it all again.
 * - A photo that's decoded on the side can miss its frame, most of all in a tall picture.
 * - On touch the scrollbar floats over the page and fades out. It takes no room, so it's left out;
 *   with a mouse it's really there and stays.
 */
async function settle(page: Page, touch: boolean): Promise<void> {
  await page.evaluate(async (hideBars) => {
    for (const image of document.images) image.decoding = "sync";
    const style = document.createElement("style");
    style.textContent = hideBars
      ? "* { scrollbar-width: none !important }"
      : ":root { --drawn: 1 }";
    document.head.append(style);
    for (let frames = 0; frames < 2; frames++) {
      await new Promise((done) => requestAnimationFrame(done));
    }
  }, touch);
}

/**
 * The page before its picture: every part, and where all that scrolls stands. It goes back there when
 * the window has its size again after the moment of 1 px (`prepare` in `browser.ts`): the styles did
 * change meanwhile, the pipeline's column came back 32 px wider for one layout, and the browser
 * pulled a board that stood at its end back by as much. In a `resize` event that wide layout still
 * stands; the observer comes after the right one, and before that frame is painted.
 */
const remember = (page: Page) =>
  page.evaluate(() => {
    const drawnOf = [...document.querySelectorAll("*")].map((el) => {
      return { el, left: el.scrollLeft, top: el.scrollTop };
    });
    Object.assign(window, { drawnOf });
    const back = new ResizeObserver(() => {
      if (innerWidth < 10) return;
      for (const { el, left, top } of drawnOf) {
        if (el.scrollLeft !== left || el.scrollTop !== top)
          el.scrollTo({ left, top, behavior: "instant" });
      }
    });
    for (const { el, left, top } of drawnOf) if (left !== 0 || top !== 0) back.observe(el);
  });

/** What isn't as it was before the picture, once the window has its own size again. */
const changed = (page: Page) =>
  page.evaluate(async () => {
    const frame = () => new Promise((done) => requestAnimationFrame(done));
    while (innerWidth < 10) await frame();
    for (let frames = 0; frames < 2; frames++) await frame();
    const { drawnOf } = window as unknown as {
      drawnOf: { el: Element; left: number; top: number }[];
    };
    const gone = drawnOf.filter(({ el }) => !el.isConnected).length;
    const says = gone > 0 ? [`${gone} parts of the page were replaced`] : [];
    for (const { el, left, top } of drawnOf) {
      if (!el.isConnected) continue;
      const [x, y] = [el.scrollLeft, el.scrollTop];
      if (Math.abs(x - left) < 1 && Math.abs(y - top) < 1) continue;
      const name = el.getAttribute("data-slot") ?? (el.id || el.localName);
      says.push(`${name} scrolled from ${left}, ${top} to ${x}, ${y} px`);
    }
    return says;
  });

async function shoot(page: Page, picture: Picture, problems: string[]): Promise<Buffer> {
  // A sheet covers the window, not the page: behind it there's nothing more to see.
  const sheet = await page.evaluate(
    () => document.querySelector('[role="dialog"][data-open]') !== null,
  );
  const whole = picture.whole && !sheet;
  if (whole) await loadAll(page);
  if (picture.screen === 2) {
    await page.evaluate(() => scrollTo({ top: innerHeight, behavior: "instant" }));
    await imagesDone(page);
  }
  await settle(page, picture.width < TOUCH_BELOW);
  await remember(page);
  const png = await page.screenshot({
    animations: "disabled",
    caret: "hide",
    scale: "css",
    fullPage: whole,
    timeout: 15_000,
  });
  // Drawn after that, it would be the same wrong picture each time, in both versions.
  for (const what of await changed(page)) problems.push(`${what} while its picture was made`);
  return png;
}

const inTime = async <T>(work: Promise<T>): Promise<T> => {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_, fail) => {
    timer = setTimeout(() => fail(new Error(`no picture in ${LIMIT_MS / 1000} s`)), LIMIT_MS);
  });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
};

export class Painter {
  private open: { look: string; context: BrowserContext; pages: number } | null = null;

  constructor(
    private readonly browser: Browser,
    private readonly origin: string,
    private readonly standIns: boolean,
  ) {}

  private async context(picture: Picture): Promise<BrowserContext> {
    const look = `${picture.width}-${picture.theme}`;
    if (this.open?.look !== look || this.open.pages === PAGES_PER_CONTEXT) {
      await this.close();
      const context = await contextFor(this.browser, picture, {
        standIns: this.standIns,
        hold: true,
      });
      this.open = { look, context, pages: 0 };
    }
    this.open.pages++;
    return this.open.context;
  }

  /** `then` looks at the page once its picture is taken: axe, tap areas. */
  async draw(picture: Picture, then?: (page: Page) => Promise<readonly string[]>): Promise<Drawn> {
    const stuck: string[] = [];
    for (;;) {
      const context = await this.context(picture);
      const page = await context.newPage();
      const problems = watch(page);
      try {
        const png = await inTime(
          openPage(page, this.origin + picture.address, picture.key).then(() =>
            shoot(page, picture, problems),
          ),
        );
        const more = then ? await inTime(then(page)) : [];
        return { png, stuck, problems: [...problems, ...more] };
      } catch (error) {
        const reason = String(error instanceof Error ? error.message : error).split("\n")[0] ?? "";
        stuck.push([reason, ...problems].join("; "));
        if (stuck.length === TRIES) throw new Error(stuck.join(" | "));
        // Start over with nothing left from the try that failed.
        this.open = null;
        void context.close().catch(() => undefined);
      } finally {
        void page.close().catch(() => undefined);
      }
    }
  }

  async close(): Promise<void> {
    await this.open?.context.close();
    this.open = null;
  }
}
