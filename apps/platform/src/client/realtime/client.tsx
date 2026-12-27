import { useToast } from "@orvix-ai-crm/ui";
import { useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { usePipelineEnv } from "../pipeline/api";
import type { OrvixBrand } from "../shell/brand-types";
import { NOTHING_LIVE, RealtimeContext, type RealtimeState } from "./context";
import { localWrites } from "./local-writes";
import { RealtimeProcessor, type RemoteToast } from "./processor";
import { RealtimeSocket, type RealtimeStatus } from "./socket";
import { remoteToastOptions } from "./status";

/**
 * The workspace's realtime client (ADR-0011 "Client (1.9b)", ADR-0019 §14): opened once by the
 * workspace layout and shared by every page. The workspace mounts it only when
 * `__ORVIX_REALTIME__` is on (dev and preview builds until 2.13), so production has no socket.
 *
 * It owns the socket, hands frames to the processor, keeps the "Live" status and the set of leads
 * changed elsewhere (1.6 s: their cards glide and their tint fades), and raises the remote toasts,
 * each with "View", which opens the client's drawer from any workspace page.
 */

/** How long a lead changed elsewhere stays marked (its tint fades over the same time). */
export const LIVE_MS = 1600;
/** How long after a reconnect cards glide to whatever the full refetch changes. */
export const REFETCH_GLIDE_MS = 3000;

export function realtimeUrl(location: Pick<Location, "protocol" | "host">): string {
  return `${location.protocol === "https:" ? "wss:" : "ws:"}//${location.host}/api/realtime`;
}

export interface RealtimeClientProps {
  brand: OrvixBrand;
  /** Opens a client's drawer from anywhere in the workspace. */
  openClient: (id: string) => void;
  /** Opens a booking's sheet while the calendar page is open (1.11a, U7); `false` elsewhere. */
  openBooking?: (id: string) => boolean;
  children: ReactNode;
}

export function RealtimeClient({ brand, openClient, openBooking, children }: RealtimeClientProps) {
  const client = useQueryClient();
  const env = usePipelineEnv();
  const toast = useToast();
  const [status, setStatus] = useState<RealtimeStatus>("connecting");
  const [live, setLive] = useState<ReadonlySet<string>>(NOTHING_LIVE);
  const [animating, setAnimating] = useState(false);
  const latest = useRef({ brand, openClient, openBooking, toast });
  latest.current = { brand, openClient, openBooking, toast };

  useEffect(() => {
    const timers = new Map<string, number>();
    let opened = false;
    let glideTimer = 0;
    let windowEnds = 0;
    /** Opens (or extends) the window in which every moved card glides. */
    const glideFor = (ms: number) => {
      const ends = performance.now() + ms;
      if (ends <= windowEnds) return;
      windowEnds = ends;
      setAnimating(true);
      window.clearTimeout(glideTimer);
      glideTimer = window.setTimeout(() => setAnimating(false), ms);
    };
    const unmark = (id: string) => {
      timers.delete(id);
      setLive((prev) => {
        if (!prev.has(id)) return prev;
        const next = new Set(prev);
        next.delete(id);
        return next.size > 0 ? next : NOTHING_LIVE;
      });
    };
    const markLive = (ids: readonly string[]) => {
      glideFor(LIVE_MS);
      setLive((prev) => new Set([...prev, ...ids]));
      for (const id of ids) {
        window.clearTimeout(timers.get(id));
        timers.set(
          id,
          window.setTimeout(() => unmark(id), LIVE_MS),
        );
      }
    };
    const showToast = (remote: RemoteToast) => {
      const {
        brand: current,
        openClient: open,
        openBooking: booking,
        toast: toasts,
      } = latest.current;
      toasts.add(remoteToastOptions(current, remote, open, booking));
    };
    const processor = new RealtimeProcessor({
      client,
      env,
      locale: () => latest.current.brand.locale,
      writes: localWrites,
      markLive,
      toast: showToast,
      setTimeout: (run, ms) => window.setTimeout(run, ms),
      clearTimeout: (handle) => window.clearTimeout(handle as number | undefined),
    });
    const socket = new RealtimeSocket(
      {
        open: () => new WebSocket(realtimeUrl(window.location)),
        setTimeout: (run, ms) => window.setTimeout(run, ms),
        clearTimeout: (handle) => window.clearTimeout(handle as number | undefined),
        random: Math.random,
      },
      {
        status: setStatus,
        connected: () => {
          // A reconnect's refetch may move cards; the first connect's finds nothing new.
          if (opened) glideFor(REFETCH_GLIDE_MS);
          opened = true;
          processor.connected();
        },
        frame: (data) => processor.receive(data),
      },
    );
    socket.start();
    const online = () => socket.retryNow();
    window.addEventListener("online", online);
    return () => {
      window.removeEventListener("online", online);
      socket.stop();
      processor.stop();
      for (const timer of timers.values()) window.clearTimeout(timer);
      window.clearTimeout(glideTimer);
    };
  }, [client, env]);

  const value = useMemo<RealtimeState>(
    () => ({ status, live, animating }),
    [status, live, animating],
  );
  return <RealtimeContext.Provider value={value}>{children}</RealtimeContext.Provider>;
}
