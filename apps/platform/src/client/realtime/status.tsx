import { StatusBadge, type useToast } from "@orvix-ai-crm/ui";
import { useEffect, useRef, useState } from "react";
import { UNDO_MS } from "../pipeline/queries";
import type { OrvixBrand } from "../shell/brand-types";
import { useRealtime } from "./context";
import { liveStatusAnnouncement, liveStatusLabel, remoteToastText } from "./copy";
import type { RemoteToast } from "./processor";
import type { RealtimeStatus } from "./socket";

/**
 * A remote change's toast (ADR-0019 §14): what happened and to whom, the Demo chip (sample data,
 * design-system §12), and "View", which opens the client's drawer. Polite, 10 s, paused while
 * hovered or focused, like the move toast.
 */
export function remoteToastOptions(
  brand: OrvixBrand,
  remote: RemoteToast,
  open: (id: string) => void,
  /** On the calendar page (1.11a, U7): opens the booking sheet and returns `true`. */
  openBooking?: (id: string) => boolean,
): Parameters<ReturnType<typeof useToast>["add"]>[0] {
  const text = remoteToastText(brand, remote);
  return {
    title: text.title,
    description: (
      <>
        <StatusBadge tone="demo" className="me-1.5 h-5 align-[0.1em]">
          Demo
        </StatusBadge>
        {text.description}
      </>
    ),
    timeout: UNDO_MS,
    actionProps: {
      children: "View",
      onClick: () => {
        if (remote.kind === "booking" && openBooking?.(remote.booking.id)) return;
        open(remote.lead.id);
      },
    },
  };
}

/**
 * The connection capsule in the page header (ADR-0019 §14, design-system §11): "Live" with the
 * pulsing dot, or "Reconnecting…" while the socket is down. Until the first connect its place is
 * kept (hidden), so its arrival moves nothing. Changes after that are announced once, politely;
 * the capsule's text itself isn't a live region (no "Live" on every page load).
 */
export function LiveStatusBadge({ status }: { status: RealtimeStatus }) {
  const label = liveStatusLabel(status);
  return status === "reconnecting" ? (
    <StatusBadge tone="neutral" data-live-status="reconnecting">
      <span aria-hidden="true" className="size-1.5 rounded-full bg-muted-foreground" />
      {label}
    </StatusBadge>
  ) : (
    <StatusBadge
      tone="live"
      data-live-status={status}
      className={status === "connecting" ? "invisible" : undefined}
    >
      {label}
    </StatusBadge>
  );
}

/** The workspace's capsule, from the realtime client; nothing when realtime is off. */
export function LiveStatus() {
  const { status } = useRealtime();
  const [message, setMessage] = useState("");
  const previous = useRef(status);
  useEffect(() => {
    const before = previous.current;
    previous.current = status;
    if (status === before || status === "off" || status === "connecting") return;
    if (before === "connecting" && status === "live") return;
    setMessage(liveStatusAnnouncement(status));
  }, [status]);
  if (status === "off") return null;
  return (
    <>
      <LiveStatusBadge status={status} />
      <span role="status" className="sr-only">
        {message}
      </span>
    </>
  );
}
