import { LANDING_HEADING } from "./landing";
import type { LiveAddress } from "./types";

/**
 * The live app at its own addresses, over the mock API. `LIVE` gets pictures. `SCENES` are to play
 * through by hand or by a test: the switch in the address sets up a situation, and the description
 * says what to do.
 */

const TIP = "Send a message in the hero's chat";
const scene = <const T extends Omit<LiveAddress, "picture">>(entry: T) => ({
  ...entry,
  picture: false as const,
});

export const LIVE = {
  landing: [
    {
      id: "live-page",
      title: "Landing page",
      description: "The whole page, as a visitor first sees it.",
      address: "/",
      heading: LANDING_HEADING,
    },
    {
      id: "live-numbers",
      title: "With test results",
      description:
        "The strip of test results, filled with sample numbers; the live page has none until step 3.12.",
      address: "/?proof=sample",
      heading: LANDING_HEADING,
    },
  ],
  frame: [
    {
      id: "live-assistant",
      title: "Assistant open",
      description: "Beside the page from 1280 px, a sheet below that.",
      address: "/app/pipeline?panel=ai",
      heading: "Pipeline",
    },
    {
      id: "live-appearance",
      title: "Appearance open",
      description: "Mode, surfaces, motion, density and text size, saved on the device.",
      address: "/app/pipeline?panel=appearance",
      heading: "Pipeline",
    },
  ],
  pipeline: [
    {
      id: "live-page",
      title: "Pipeline",
      description: "The live page: the board, or one list per stage on a phone.",
      address: "/app/pipeline",
      heading: "Pipeline",
    },
  ],
  catalog: [
    {
      id: "live-page",
      title: "Properties",
      description: "The live page: the listings with their filters.",
      address: "/app/catalog",
      heading: "Properties",
    },
  ],
  knowledge: [
    {
      id: "live-page",
      title: "Knowledge",
      description: "The live page: the documents and Add a file.",
      address: "/app/knowledge",
      heading: "Knowledge",
    },
  ],
  calendar: [
    {
      id: "live-page",
      title: "Calendar",
      description: "The live page: this week, or one day on a phone.",
      address: "/app/calendar",
      heading: "Calendar",
    },
  ],
  insights: [
    {
      id: "live-page",
      title: "Insights",
      description: "The live page: the last 7 days.",
      address: "/app/insights",
      heading: "Insights",
    },
  ],
  errors: [
    {
      id: "live-not-found",
      title: "Page not found",
      description: "An address that doesn't exist, outside the workspace.",
      address: "/no-such-page",
      heading: "We couldn't find that page",
    },
    {
      id: "live-workspace-not-found",
      title: "Page not found in the workspace",
      description: "The same inside it: the side bar stays.",
      address: "/app/no-such-page",
      heading: "Page not found",
    },
    {
      id: "live-no-workspace",
      title: "The workspace couldn't open",
      description: "The request for the session failed.",
      address: "/app/pipeline?mock=session.me:INTERNAL",
      heading: "We couldn't open the workspace",
    },
  ],
} as const satisfies Record<string, readonly LiveAddress[]>;

export const SCENES = {
  chat: [
    scene({
      id: "scene-slow",
      title: "Slow answer",
      description: `${TIP}: the words come slowly, so Stop can be pressed.`,
      address: "/?chat=slow",
      heading: LANDING_HEADING,
    }),
    scene({
      id: "scene-error",
      title: "Answer fails halfway",
      description: `${TIP}: it stops with an alert and Retry.`,
      address: "/?chat=error",
      heading: LANDING_HEADING,
    }),
    scene({
      id: "scene-drop",
      title: "Connection lost halfway",
      description: `${TIP}: the answer is cut off.`,
      address: "/?chat=drop",
      heading: LANDING_HEADING,
    }),
    scene({
      id: "scene-offline",
      title: "Message not sent",
      description: `${TIP}: the first one fails, and Retry sends it.`,
      address: "/?chat=offline",
      heading: LANDING_HEADING,
    }),
    scene({
      id: "scene-rate-limited",
      title: "Too many messages",
      description: `${TIP}, then a second one: it has to wait.`,
      address: "/?chat=rate-limited",
      heading: LANDING_HEADING,
    }),
    scene({
      id: "scene-turnstile",
      title: "Human check first",
      description: `${TIP}: the check comes before the answer.`,
      address: "/?chat=turnstile",
      heading: LANDING_HEADING,
    }),
    scene({
      id: "scene-turn-limit",
      title: "Last two messages",
      description: `${TIP}, twice: then only a new conversation is left.`,
      address: "/?chat=turn-limit",
      heading: LANDING_HEADING,
    }),
    scene({
      id: "scene-slot-taken",
      title: "Someone else takes the time",
      description: "Ask for a showing, pick a time and press Book: three other times are offered.",
      address: "/?chat=slot-taken",
      heading: LANDING_HEADING,
    }),
    scene({
      id: "scene-replay-budget",
      title: "Daily budget used up",
      description: `${TIP}: the answers are recordings, labelled Replay.`,
      address: "/?chat=replay-budget",
      heading: LANDING_HEADING,
    }),
  ],
  pipeline: [
    scene({
      id: "scene-demo",
      title: "A new client arrives",
      description: "Wait a few seconds: a client labelled Demo appears with a toast.",
      address: "/app/pipeline?live=demo",
      heading: "Pipeline",
    }),
    scene({
      id: "scene-reconnect",
      title: "Connection lost and back",
      description: "Wait a few seconds: Live turns to Reconnecting, then catches up.",
      address: "/app/pipeline?live=reconnect",
      heading: "Pipeline",
    }),
  ],
  knowledge: [
    scene({
      id: "scene-indexing",
      title: "A saved document is indexed",
      description: "Save a change to a document: its row says Indexing for three seconds.",
      address: "/app/knowledge?docs=indexing",
      heading: "Knowledge",
    }),
    scene({
      id: "scene-elsewhere",
      title: "Someone else saves the document",
      description: "Open a document and wait four seconds: the editor says that it changed.",
      address: "/app/knowledge?docs=elsewhere",
      heading: "Knowledge",
    }),
  ],
  calendar: [
    scene({
      id: "scene-calendar",
      title: "Someone else books, moves and cancels",
      description: "Wait: three showings change, a few seconds apart.",
      address: "/app/calendar?live=calendar",
      heading: "Calendar",
    }),
    scene({
      id: "scene-availability",
      title: "Someone else changes hours",
      description: "Wait: hours and time off change in five steps.",
      address: "/app/calendar?live=availability",
      heading: "Calendar",
    }),
  ],
  insights: [
    scene({
      id: "scene-empty",
      title: "Nothing counted yet",
      description: "The live page before the first conversation.",
      address: "/app/insights?insights=empty",
      heading: "Insights",
    }),
    scene({
      id: "scene-quiet",
      title: "A quiet week",
      description: "No conversation for 12 days; Show 30 days has some.",
      address: "/app/insights?insights=quiet",
      heading: "Insights",
    }),
    scene({
      id: "scene-first-days",
      title: "The first days",
      description: "Counting began four days ago.",
      address: "/app/insights?insights=first-days",
      heading: "Insights",
    }),
    scene({
      id: "scene-few",
      title: "Few replies",
      description: "Too few to say how fast the assistant is.",
      address: "/app/insights?insights=few",
      heading: "Insights",
    }),
  ],
} as const satisfies Record<string, readonly LiveAddress[]>;
