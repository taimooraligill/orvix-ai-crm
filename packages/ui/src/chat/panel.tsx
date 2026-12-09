import SquarePen from "lucide-react/icons/square-pen";
import { type ReactNode, useLayoutEffect, useRef } from "react";
import { IconButton } from "../components/button";
import { StatusBadge } from "../components/status";
import { cn } from "../lib/cn";
import { Composer } from "./composer";
import {
  type ComposerNotice,
  ComposerNoticeView,
  noticeReason,
  ReplayBudgetBanner,
} from "./notices";
import { ChatThread, type ChatThreadProps, Suggestions } from "./thread";

/**
 * The chat widget's frame (design-system §11 "Chat widget", ADR-0018 D5): toolbar, a log that
 * scrolls inside the frame (sticking to the newest message while the visitor is at the bottom),
 * then notices and the composer. `hero` is the landing slot: its own panel with a fixed height per
 * breakpoint, so nothing the conversation does can move the page. `drawer` fills the workspace's
 * side panel or sheet, whose header already names the assistant.
 */

export interface ChatPanelProps extends ChatThreadProps {
  host: "hero" | "drawer";
  /** The vertical's brand name and tile, for the hero toolbar. */
  brandName: string;
  brandTile?: ReactNode;
  /** `replay` shows the Replay badge (always, ADR-0006); `budget` adds the banner. */
  replay?: { reason: "scenario" | "budget"; label?: string | null } | null;
  demo?: boolean;
  /** `agent.disclosure` (EU AI Act Art. 50(1)), the first line of every conversation. */
  disclosure: string;
  /** Intro and suggestion chips while the conversation is empty. */
  intro?: string;
  suggestions?: readonly string[];
  notice?: ComposerNotice | null;
  composerLabel: string;
  placeholder: string;
  draft?: string;
  /** Hidden in production until 3.6 (ADR-0018 D4). */
  composer?: boolean;
  onSend?: (text: string) => void;
  onStop?: () => void;
  onNewConversation?: () => void;
  footer?: ReactNode;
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

export function ChatPanel(props: ChatPanelProps) {
  const {
    host,
    brandName,
    brandTile,
    replay = null,
    demo = true,
    disclosure,
    intro,
    suggestions = [],
    notice = null,
    composerLabel,
    placeholder,
    draft,
    composer = true,
    status,
    messages,
    onSend,
    onStop,
    onNewConversation,
    footer,
    className,
  } = props;
  const log = useRef<HTMLElement>(null);
  const pinned = useRef(true);
  const empty = messages.length === 0;
  const streaming = status === "streaming" || status === "submitted";

  // Follow new content while the visitor is at the bottom; leave them alone once they scroll up.
  useLayoutEffect(() => {
    const el = log.current;
    if (el && pinned.current) el.scrollTop = el.scrollHeight;
  });

  const badges = (
    <>
      {demo ? <StatusBadge tone="demo">Demo</StatusBadge> : null}
      {replay ? <StatusBadge tone="replay">Replay</StatusBadge> : null}
    </>
  );
  const newButton =
    !empty && onNewConversation ? <NewConversationButton onClick={onNewConversation} /> : null;

  return (
    <div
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
          {badges}
          {newButton}
        </div>
      ) : replay ? (
        <div className="flex min-h-11 items-center gap-2 border-hairline border-b px-4 py-1.5">
          <StatusBadge tone="replay">Replay</StatusBadge>
          {replay.label ? (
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
          pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48;
        }}
        className="chat-log grid min-h-0 flex-1 content-start gap-3 overflow-y-auto px-4 py-3 focus-visible:-outline-offset-2"
      >
        {replay?.reason === "budget" ? <ReplayBudgetBanner /> : null}
        {host === "hero" && replay?.label ? (
          <p className="m-0 text-center text-caption text-muted-foreground">{replay.label}</p>
        ) : null}
        <p data-slot="disclosure" className="m-0 text-center text-caption text-muted-foreground">
          {disclosure}
        </p>
        {empty && intro ? (
          <div className="grid gap-2.5 py-1">
            <p className="m-0 text-foreground text-ui">{intro}</p>
            <Suggestions
              items={suggestions}
              onPick={props.onSuggestion}
              label="Suggested questions"
            />
          </div>
        ) : null}
        <ChatThread {...props} />
      </section>

      {composer ? (
        <div className="grid gap-2 px-3 pt-2 pb-3">
          {notice ? (
            <ComposerNoticeView
              notice={notice}
              onRetry={props.onRetry}
              onNewConversation={onNewConversation}
            />
          ) : null}
          <Composer
            label={composerLabel}
            placeholder={placeholder}
            defaultValue={draft}
            streaming={streaming}
            blocked={notice ? noticeReason(notice) : null}
            onSend={onSend}
            onStop={onStop}
          />
          {footer}
        </div>
      ) : footer ? (
        <div className="px-3 pt-2 pb-3">{footer}</div>
      ) : null}
    </div>
  );
}
