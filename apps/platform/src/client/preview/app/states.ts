import type { MeResponse } from "@orvix-ai-crm/contracts";
import type { AppRouter } from "../../router";
import { press, see, waitFor } from "../actions";
import type { ErrorsId } from "../gallery/errors";
import type { FrameId } from "../gallery/frame";
import type { LandingId } from "../gallery/landing";

/**
 * How the live app gets into the situations that no address opens (ADR-0023): the real router on a
 * history of its own, so the page's address stays the state's.
 */
export interface AppState {
  /** The address inside the app; `null` renders the last resort, outside the router. */
  path: string | null;
  /** Before it renders: the session, or a page that fails. */
  prepare?: (router: AppRouter) => void;
  /** Once it's up: what a visitor would click. */
  after?: () => Promise<unknown>;
}

const session = (tenant: {
  verticalKey: string;
  displayName: string;
  expiresAt: string | null;
}): MeResponse => ({
  session: {
    user: { id: "preview-guest", isAnonymous: true, name: null },
    role: "guest",
    tenant: {
      id: "00000000-0000-4000-8000-000000000001",
      isSandbox: tenant.expiresAt !== null,
      ...tenant,
    },
  },
});
/** The session the app gets, each time it asks: the live connection asks again once it's up. */
const withSession = (me: MeResponse) => () => {
  const send = window.fetch;
  window.fetch = (input, init) =>
    new URL(input instanceof Request ? input.url : input, location.href).pathname === "/api/me"
      ? Promise.resolve(Response.json(me))
      : send(input, init);
};
const failing = (id: "/" | "/app/pipeline") => (router: AppRouter) => {
  const route: { options: { loader?: unknown } } = router.routesById[id];
  route.options.loader = () => {
    throw new Error("Preview: this page fails on purpose");
  };
};
const sample = (index: number) => async () => {
  const group = await waitFor('[role="radiogroup"][aria-label="Sample conversations"]');
  group.querySelectorAll<HTMLElement>('[role="radio"]')[index]?.click();
};

const RAIL = "orvix:rail";
/** The side bar reads the remembered choice once; the reviewer's own choice comes back after. */
async function keepRailChoice(own: string | null) {
  await waitFor(".rail[data-collapsed]");
  if (own === null) localStorage.removeItem(RAIL);
  else localStorage.setItem(RAIL, own);
}

export const LANDING_STATES: Readonly<Record<LandingId, AppState>> = {
  "phone-menu": { path: "/", after: () => press(/^Open menu$/) },
  "second-sample": { path: "/", after: sample(1) },
  "third-sample": { path: "/", after: sample(2) },
};

let ownRail: string | null = null;
export const FRAME_STATES: Readonly<Record<FrameId, AppState>> = {
  "side-bar-collapsed": {
    path: "/app/pipeline",
    prepare: () => {
      ownRail = localStorage.getItem(RAIL);
      localStorage.setItem(RAIL, "collapsed");
    },
    after: () => keepRailChoice(ownRail),
  },
  "phone-more": { path: "/app/pipeline", after: () => press(/^More$/) },
  "own-copy": {
    path: "/app/pipeline",
    prepare: () =>
      withSession(
        session({
          verticalKey: "real-estate",
          displayName: "Demo Realty",
          expiresAt: new Date(Date.now() + 18.5 * 3_600_000).toISOString(),
        }),
      )(),
    after: async () => {
      await waitFor("h1");
      if (!document.querySelector(".rail")) await press(/^More$/);
      await see(/^Your copy · resets in 19 h$/);
    },
  },
  "both-panels": {
    path: "/app/pipeline?panel=ai",
    after: () => press(/^Appearance/),
  },
  "command-menu": { path: "/app/pipeline", after: () => press(/^Search/) },
};

export const ERRORS_STATES: Readonly<Record<ErrorsId, AppState>> = {
  "no-session": { path: "/app/pipeline", prepare: withSession({ session: null }) },
  "unknown-business": {
    path: "/app/pipeline",
    prepare: withSession(
      session({ verticalKey: "not-here", displayName: "Not here", expiresAt: null }),
    ),
  },
  "page-failed": { path: "/", prepare: failing("/") },
  "workspace-page-failed": { path: "/app/pipeline", prepare: failing("/app/pipeline") },
  crash: { path: null },
};
