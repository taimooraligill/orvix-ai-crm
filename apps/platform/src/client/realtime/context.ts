import { createContext, useContext } from "react";
import type { RealtimeStatus } from "./socket";

/**
 * What the workspace's realtime client shares with pages (ADR-0019 §14): the connection status for
 * the "Live" capsule, and the leads changed elsewhere in the last moment (their cards glide and
 * their tint fades). Outside a realtime workspace (production until 2.13, the state pages) the
 * status is `off` and nothing is live.
 */
export interface RealtimeState {
  status: RealtimeStatus | "off";
  live: ReadonlySet<string>;
  /**
   * A live change is landing (an event's update, a reconnect's refetch): every card whose place
   * changes glides there, so neighbours slide instead of jumping.
   */
  animating: boolean;
}

export const NOTHING_LIVE: ReadonlySet<string> = new Set();

export const RealtimeContext = createContext<RealtimeState>({
  status: "off",
  live: NOTHING_LIVE,
  animating: false,
});

export const useRealtime = (): RealtimeState => useContext(RealtimeContext);
