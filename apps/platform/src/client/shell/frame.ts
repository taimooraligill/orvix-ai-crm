/**
 * Where pages stand (ADR-0017 §2; ADR-0023): the class names that give the workspace's column and
 * the landing page's hero their place. Kept apart so the preview pages stand in the same place as
 * the live ones, by the same rules.
 */

/** The workspace: a row of the side bar, the panels and the page. */
export const WORKSPACE_ROW = "workspace-row flex min-h-dvh p-3";
export const WORKSPACE_STICKY = "sticky top-3 h-[calc(100dvh-1.5rem)] self-start";
export const WORKSPACE_RAIL = `${WORKSPACE_STICKY} me-3`;
export const WORKSPACE_MAIN = "min-w-0 flex-1 px-1 pt-1 pb-28 md:px-3 md:pb-8 lg:px-5";
/** The phone's top bar, above the page's header. */
export const PHONE_TOP_BAR = "mb-5 flex items-center gap-2.5";
/** The assistant panel's width beside the page, in px. */
export const ASSISTANT_WIDTH = 384;

/** The public pages' column, and the hero's two columns inside it. */
export const PUBLIC_COLUMN = "mx-auto w-full max-w-6xl px-4 md:px-6";
export const HERO_GRID =
  "grid items-center gap-10 pt-10 pb-16 md:pt-14 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:gap-14 lg:pt-20 lg:pb-24";
