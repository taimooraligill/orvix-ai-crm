import SquarePen from "lucide-react/icons/square-pen";
import { type ReactNode, useEffect, useLayoutEffect, useRef } from "react";
import { IconButton } from "../components/button";
import { StatusBadge } from "../components/status";
import { cn } from "../lib/cn";

/**
 * The chat widget's frame (design-system §11 "Chat widget", ADR-0018 D5): the toolbar, a log that
 * scrolls inside the frame, and the area under it (notices and the composer). Deliberately light:
 * the landing's hero renders it on first load around its sample conversations and an uncontrolled
 * composer, and the chat logic (the thread, cards, approval card) arrives later in its own chunk
 * without remounting the frame or the composer (ADR-0018 U6).
 *
 * `hero` is the landing slot: its own panel with a fixed height per breakpoint, so nothing the
 * conversation does can move the page. `drawer` fills the workspace's side panel or sheet, whose
 * header already names the assistant; it shows a slim row only for Replay.
 *
 * The log follows new content while the visitor is at the bottom and leaves them alone once they
 * scroll up. Growth is observed (`ResizeObserver` on the content, before paint), so streaming text,
 * late images and content rendered by another chunk all keep the newest line in view.
 */

export interface ChatFrameProps {
  host: "hero" | "drawer";
  /** The vertical's brand name (hero toolbar; the log's accessible name). */
  brandName: string;
  brandTile?: ReactNode;
  /** Replay is always labelled (ADR-0006): the hero badge, or the drawer's slim row. */
  replay?: { label?: string | null } | null;
  demo?: boolean;
  /** Extra toolbar buttons (hero), e.g. "New conversation". */
  actions?: ReactNode;
  /**
   * Drawer: keep the Replay row's place once the visitor has written, so the row appearing with
   * the first answer moves nothing (CLS 0). Hidden until an answer is a replay.
   */
  reserveReplay?: boolean;
  /** The log's content. */
  children: ReactNode;
  /** Under the log: notices and the composer. */
  bottom?: ReactNode;
  /** Changing it scrolls the log to the newest message (e.g. after the visitor sends). */
  followKey?: string | number;
  /**
   * Keep the newest line in view (default). `false` for content read from the top, such as the
   * hero's sample conversations; switching back to `true` jumps to the end.
   */
  follow?: boolean;
  id?: string;
  className?: string;
}

/**
 * "New conversation": in the hero's own header, and in the drawer's panel or sheet header (the
 * host places it there with `SidePanel.headerActions`), so the drawer needs no extra toolbar row.
 */
export function NewConversationButton({ onClick }: { onClick: () => void }) {
  return (
    <IconButton label="New conversation" variant="ghost" onClick={onClick}>
      <SquarePen aria-hidden="true" />
    </IconButton>
  );
}

export function ChatFrame({
  host,
  brandName,
  brandTile,
  replay = null,
  demo = true,
  actions,
  reserveReplay = false,
  children,
  bottom,
  followKey,
  follow = true,
  id,
  className,
}: ChatFrameProps) {
  const log = useRef<HTMLElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const pinned = useRef(follow);

  useEffect(() => {
    const el = log.current;
    const inner = content.current;
    if (!el || !inner || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      if (pinned.current) el.scrollTop = el.scrollHeight;
    });
    observer.observe(inner);
    return () => observer.disconnect();
  }, []);

  // A new key (the visitor sent a message) or following again: back to the newest line.
  useLayoutEffect(() => {
    const el = log.current;
    if (!el) return;
    if (!follow) {
      pinned.current = false;
      el.scrollTop = 0;
      return;
    }
    if (followKey === undefined && pinned.current) return;
    pinned.current = true;
    el.scrollTop = el.scrollHeight;
  }, [followKey, follow]);

  return (
    <div
      id={id}
      data-slot="chat"
      data-host={host}
      className={cn(
        "flex min-h-0 min-w-0 flex-col",
        host === "hero" ? "panel h-[clamp(32rem,68svh,40rem)] overflow-hidden" : "h-full",
        className,
      )}
    >
      {host === "hero" ? (
        <div className="flex items-center gap-2.5 border-border border-b bg-surface-2 px-4 py-2.5">
          {brandTile}
          <span className="min-w-0 flex-1 truncate font-[650] text-ui">{brandName}</span>
          {demo ? <StatusBadge tone="demo">Demo</StatusBadge> : null}
          {/* The badge's place is kept while answers aren't replays, so a change of mode never
              moves the toolbar (CLS 0, D5). Hidden, it is neither seen nor read. */}
          <StatusBadge
            tone="replay"
            aria-hidden={replay ? undefined : true}
            className={replay ? undefined : "invisible"}
          >
            Replay
          </StatusBadge>
          {actions}
        </div>
      ) : replay || reserveReplay ? (
        <div
          aria-hidden={replay ? undefined : true}
          className={cn(
            "flex min-h-11 items-center gap-2 border-b px-4 py-1.5",
            replay ? "border-hairline" : "invisible border-transparent",
          )}
        >
          <StatusBadge tone="replay">Replay</StatusBadge>
          {replay?.label ? (
            <span className="min-w-0 flex-1 truncate text-caption text-muted-foreground">
              {replay.label}
            </span>
          ) : null}
        </div>
      ) : null}

      <section
        ref={log}
        aria-label={`Conversation with ${brandName}`}
        // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrolling log must be keyboard-scrollable (axe scrollable-region-focusable)
        tabIndex={0}
        onScroll={(event) => {
          const el = event.currentTarget;
          pinned.current = follow && el.scrollHeight - el.scrollTop - el.clientHeight < 48;
        }}
        className="chat-log min-h-0 flex-1 overflow-y-auto px-4 py-3 focus-visible:-outline-offset-2"
      >
        <div ref={content} className="grid content-start gap-3">
          {children}
        </div>
      </section>

      {bottom}
    </div>
  );
}
