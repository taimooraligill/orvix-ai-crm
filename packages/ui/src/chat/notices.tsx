import CircleAlert from "lucide-react/icons/circle-alert";
import Clock from "lucide-react/icons/clock";
import History from "lucide-react/icons/history";
import ShieldCheck from "lucide-react/icons/shield-check";
import WifiOff from "lucide-react/icons/wifi-off";
import type { ReactNode } from "react";
import { Button } from "../components/button";
import { StatusBadge } from "../components/status";
import { cn } from "../lib/cn";
import { ProgressRing } from "./approval-card";

/**
 * Notices (design-system §11 "Chat widget"). Blocking failures (a failed answer, offline) use
 * `role="alert"`; waits (rate limit, the human check) use `role="status"` (U1). Text sits on a
 * solid surface, never on glass. The composer shows the same reason to screen readers.
 */

export type ComposerNotice =
  | { kind: "rate-limited"; retryAfterSec: number }
  | { kind: "turnstile"; phase: "checking" | "failed" }
  | { kind: "offline" }
  | { kind: "turn-limit"; limit: number };

function Notice({
  icon,
  tone = "neutral",
  role,
  action,
  children,
  slot,
  className,
}: {
  icon: ReactNode;
  tone?: "neutral" | "danger";
  role: "status" | "alert";
  action?: { label: string; onClick?: () => void } | null;
  children: ReactNode;
  slot: string;
  className?: string;
}) {
  return (
    <div
      role={role}
      data-slot={slot}
      className={cn(
        "flex flex-wrap items-center gap-x-3 gap-y-2 rounded-control border border-border bg-surface-2 px-3 py-2.5 text-foreground text-small",
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "grid shrink-0 place-items-center [&_svg]:size-4",
          tone === "danger" ? "text-danger-text" : "text-muted-foreground",
        )}
      >
        {icon}
      </span>
      <div className="grid min-w-0 flex-1 basis-48 gap-0.5">{children}</div>
      {action ? (
        <Button size="sm" variant="smoked" onClick={() => action.onClick?.()}>
          {action.label}
        </Button>
      ) : null}
    </div>
  );
}

/** The reason a notice blocks sending, for the composer (`aria-describedby`). */
export function noticeReason(notice: ComposerNotice): { reason: string; typing: boolean } {
  switch (notice.kind) {
    case "rate-limited":
      return { reason: `Sending is paused for ${notice.retryAfterSec} seconds.`, typing: true };
    case "turnstile":
      return { reason: "Sending waits for a quick human check.", typing: true };
    case "offline":
      return { reason: "You're offline.", typing: true };
    case "turn-limit":
      return { reason: "This conversation has reached its limit.", typing: false };
  }
}

export function ComposerNoticeView({
  notice,
  onRetry,
  onNewConversation,
}: {
  notice: ComposerNotice;
  onRetry?: () => void;
  onNewConversation?: () => void;
}) {
  switch (notice.kind) {
    case "rate-limited":
      return (
        <Notice slot="notice-rate-limited" role="status" icon={<Clock />}>
          <p className="m-0 font-[600]">You're sending messages quickly.</p>
          <p className="m-0 text-muted-foreground tabular-nums">
            You can send again in {notice.retryAfterSec} seconds. Your draft is kept.
          </p>
        </Notice>
      );
    case "turnstile":
      return <TurnstileNotice phase={notice.phase} onRetry={onRetry} />;
    case "offline":
      return (
        <Notice
          slot="notice-offline"
          role="alert"
          tone="danger"
          icon={<WifiOff />}
          action={{ label: "Retry", onClick: onRetry }}
        >
          <p className="m-0 font-[600]">You're offline.</p>
          <p className="m-0 text-muted-foreground">Your message wasn't sent. It's still here.</p>
        </Notice>
      );
    case "turn-limit":
      return (
        <Notice
          slot="notice-turn-limit"
          role="status"
          icon={<History />}
          action={{ label: "New conversation", onClick: onNewConversation }}
        >
          <p className="m-0 font-[600]">This conversation has reached its limit.</p>
          <p className="m-0 text-muted-foreground">
            Each conversation allows {notice.limit} messages. Start a new one to keep going.
          </p>
        </Notice>
      );
  }
}

/**
 * The human check before a live conversation (C2.5; ADR-0018 U5). The box reserves Turnstile's
 * documented `flexible` size (100% wide, at least 300 px, 65 px tall), so a challenge that needs
 * an interaction (`appearance: "interaction-only"`, wired in 3.8) never moves the layout. 1.8
 * loads no Cloudflare script: the box shows our own status.
 */
export function TurnstileNotice({
  phase,
  onRetry,
}: {
  phase: "checking" | "failed";
  onRetry?: () => void;
}) {
  const failed = phase === "failed";
  return (
    <div
      role={failed ? "alert" : "status"}
      data-slot="notice-turnstile"
      data-phase={phase}
      className="grid gap-2 rounded-control border border-border bg-surface-2 p-3 text-foreground text-small"
    >
      <div
        data-slot="turnstile-box"
        className="flex h-[65px] w-full min-w-[min(300px,100%)] items-center gap-3 rounded-control border border-border border-dashed bg-surface px-3"
      >
        {failed ? (
          <CircleAlert aria-hidden="true" className="size-5 shrink-0 text-danger-text" />
        ) : (
          <ProgressRing className="size-5 text-link" />
        )}
        <div className="grid min-w-0 flex-1 gap-0.5 leading-tight">
          <p className="m-0 font-[600]">
            {failed ? "We couldn't complete the check." : "Checking that you're human…"}
          </p>
          <p className="m-0 text-caption text-muted-foreground">
            {failed ? "Your message is kept. Try the check again." : "This usually takes a second."}
          </p>
        </div>
        {failed ? (
          <Button size="sm" variant="smoked" onClick={() => onRetry?.()}>
            Try again
          </Button>
        ) : (
          <ShieldCheck aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
        )}
      </div>
      <p className="m-0 text-caption text-muted-foreground">
        A quick check keeps this demo free for everyone.
      </p>
    </div>
  );
}

/** A failed answer, inline in the conversation (a `data-notice` part or a stream error). */
export function AnswerErrorNotice({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <Notice
      slot="notice-error"
      role="alert"
      tone="danger"
      icon={<CircleAlert />}
      action={onRetry ? { label: "Retry", onClick: onRetry } : null}
      className="w-full"
    >
      <p className="m-0 font-[600]">The answer didn't finish.</p>
      <p className="m-0 text-muted-foreground">{message}</p>
    </Notice>
  );
}

/** Replay replaces live answers when the daily budget runs out (C2.5, ADR-0006). */
export function ReplayBudgetBanner() {
  return (
    <div
      data-slot="replay-banner"
      className="grid gap-1.5 rounded-control border border-border bg-surface-2 px-3 py-2.5 text-small"
    >
      <StatusBadge tone="replay" className="justify-self-start">
        Replay
      </StatusBadge>
      <p className="m-0 text-foreground">
        Live answers are paused for today, so you're seeing recorded replays of earlier answers.
      </p>
      <p className="m-0 text-caption text-muted-foreground">Live answers return tomorrow.</p>
    </div>
  );
}
