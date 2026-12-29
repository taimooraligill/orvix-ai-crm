import type { ReactNode, Ref } from "react";
import { Composer, type ComposerHandle } from "./composer";
import { ChatFrame, NewConversationButton } from "./frame";
import {
  type ComposerNotice,
  ComposerNoticeView,
  noticeReason,
  ReplayBudgetBanner,
} from "./notices";
import { ChatThread, type ChatThreadProps, Suggestions } from "./thread";

/**
 * The whole widget (design-system §11 "Chat widget", ADR-0018): the frame (`frame.tsx`) with the
 * conversation (`ChatLog`), the notices and the composer. The workspace drawer and the preview
 * pages render `ChatPanel`; the landing's hero renders `ChatFrame` itself on first load and puts
 * `ChatLog` and `ChatNotice` into it once the chat code has loaded, so its composer never remounts.
 */

export interface ChatLogProps extends ChatThreadProps {
  host: "hero" | "drawer";
  /** `replay` shows the Replay badge (always, ADR-0006); `budget` adds the banner. */
  replay?: { reason: "scenario" | "budget"; label?: string | null } | null;
  /** `agent.disclosure` (EU AI Act Art. 50(1)), the first line of every conversation. */
  disclosure: string;
  /** Intro and suggestion chips while the conversation is empty. */
  intro?: string;
  suggestions?: readonly string[];
}

/** The log's content: the budget banner, the disclosure, the intro and chips, the thread. */
export function ChatLog(props: ChatLogProps) {
  const { host, replay = null, disclosure, intro, suggestions = [], messages } = props;
  return (
    <>
      {replay?.reason === "budget" ? <ReplayBudgetBanner /> : null}
      {host === "hero" && replay?.label ? (
        <p className="m-0 text-center text-caption text-muted-foreground">{replay.label}</p>
      ) : null}
      <p data-slot="disclosure" className="m-0 text-center text-caption text-muted-foreground">
        {disclosure}
      </p>
      {messages.length === 0 && intro ? (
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
    </>
  );
}

/** The notice above the composer (rate limit, human check, offline, turn limit), if any. */
export function ChatNotice({
  notice,
  onRetry,
  onNewConversation,
}: {
  notice: ComposerNotice | null;
  onRetry?: () => void;
  onNewConversation?: () => void;
}) {
  return notice ? (
    <ComposerNoticeView notice={notice} onRetry={onRetry} onNewConversation={onNewConversation} />
  ) : null;
}

export interface ChatPanelProps extends ChatLogProps {
  /** The vertical's brand name and tile, for the hero toolbar. */
  brandName: string;
  brandTile?: ReactNode;
  demo?: boolean;
  notice?: ComposerNotice | null;
  composerLabel: string;
  placeholder: string;
  draft?: string;
  /** A demo's notice about personal details, above the composer (ADR-0023). */
  demoNotice?: string | null;
  /** Hidden in production until 3.6 (ADR-0018 D4). */
  composer?: boolean;
  composerHandle?: Ref<ComposerHandle>;
  onSend?: (text: string) => void;
  onStop?: () => void;
  onDraftChange?: (text: string) => void;
  onNewConversation?: () => void;
  footer?: ReactNode;
  className?: string;
}

/** How many messages the visitor has sent: a new one scrolls the log to the end. */
export function visitorTurns(messages: ChatLogProps["messages"]): number {
  return messages.filter((m) => m.role === "user").length;
}

export function ChatPanel(props: ChatPanelProps) {
  const {
    host,
    brandName,
    brandTile,
    replay = null,
    demo = true,
    notice = null,
    composerLabel,
    placeholder,
    draft,
    demoNotice,
    composer = true,
    composerHandle,
    status,
    messages,
    onSend,
    onStop,
    onDraftChange,
    onNewConversation,
    footer,
    className,
  } = props;
  const streaming = status === "streaming" || status === "submitted";
  const newButton =
    messages.length > 0 && onNewConversation ? (
      <NewConversationButton onClick={onNewConversation} />
    ) : null;

  return (
    <ChatFrame
      host={host}
      brandName={brandName}
      brandTile={brandTile}
      replay={replay}
      demo={demo}
      actions={newButton}
      reserveReplay={host === "drawer" && messages.length > 0}
      followKey={visitorTurns(messages)}
      className={className}
      bottom={
        composer ? (
          // Workspace toasts sit above all of it (`shell/toast-area.ts`): people must read the
          // notices, so a toast never covers them.
          <div data-slot="chat-foot" className="grid gap-2 px-3 pt-2 pb-3">
            <ChatNotice
              notice={notice}
              onRetry={props.onRetry}
              onNewConversation={onNewConversation}
            />
            <Composer
              label={composerLabel}
              placeholder={placeholder}
              defaultValue={draft}
              streaming={streaming}
              blocked={notice ? noticeReason(notice) : null}
              onSend={onSend}
              onStop={onStop}
              onDraftChange={onDraftChange}
              handle={composerHandle}
              demoNotice={demoNotice}
            />
            {footer}
          </div>
        ) : footer ? (
          <div className="px-3 pt-2 pb-3">{footer}</div>
        ) : null
      }
    >
      <ChatLog {...props} />
    </ChatFrame>
  );
}
