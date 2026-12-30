import { Button, type ButtonProps, cn } from "@orvix-ai-crm/ui";
import CircleAlert from "lucide-react/icons/circle-alert";
import { type ReactNode, useLayoutEffect } from "react";

/** The footer of every editor sheet: one line for what there is to say, then the buttons. */

export interface LineMessage {
  text: ReactNode;
  tone: "status" | "alert";
}

/**
 * The footer's message line (ADR-0021 B10): the hint until there's something to say. `reserve` holds
 * every message it may show, invisible in the same cell, so the line is as tall as the longest from
 * the start and neither the form nor the buttons move when one lands. Without a hint it takes no room
 * until there's a message (1.14a: the listing and document editors); the buttons stay where they are
 * then too, because the footer grows upwards.
 */
export function MessageLine({
  hint = null,
  message,
  reserve = [],
}: {
  hint?: ReactNode;
  message: LineMessage | null;
  reserve?: readonly ReactNode[];
}) {
  const cell = "col-start-1 row-start-1 m-0 self-center";
  return (
    <div
      data-slot="message-line"
      className={cn("grid text-small", (hint !== null || message !== null) && "mb-2.5")}
    >
      {reserve.map((text, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: a fixed list of possible messages.
        <div key={i} aria-hidden="true" className={cn(cell, "invisible")} inert>
          {text}
        </div>
      ))}
      {hint === null ? null : (
        <p className={cn(cell, "text-muted-foreground", message !== null && "invisible")}>{hint}</p>
      )}
      <div role="status" className={cn(cell, "text-foreground")}>
        {message?.tone === "status" ? message.text : null}
      </div>
      <div role="alert" className={cn(cell, "font-[520] text-danger-text")}>
        {message?.tone === "alert" ? message.text : null}
      </div>
    </div>
  );
}

/** A message with its icon, as the line shows it (and reserves it). */
export function IconMessage({ children }: { children: ReactNode }) {
  return (
    <span className="flex items-start gap-1.5">
      <CircleAlert aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
      <span className="min-w-0">{children}</span>
    </span>
  );
}

export function EditorFooter({ line, children }: { line: ReactNode; children: ReactNode }) {
  return (
    <div data-toast-footer="" className="border-hairline border-t bg-surface px-5 pt-3 pb-3.5">
      {line}
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}

/**
 * Save, as wide as its widest label, with the spinner inside its own padding: neither a new label
 * ("Save as my copy" → "Save") nor the spinner coming and going moves Cancel beside it.
 */
export function SaveButton({
  labels,
  label,
  ...props
}: Omit<ButtonProps, "children"> & { labels: readonly string[]; label: string }) {
  return (
    <Button
      {...props}
      data-slot="editor-save"
      className="px-7 [&>.animate-spin]:absolute [&>.animate-spin]:start-2.5"
    >
      <span className="grid">
        {labels.map((text) => (
          <span
            key={text}
            aria-hidden={text === label ? undefined : true}
            className={cn("col-start-1 row-start-1 text-center", text !== label && "invisible")}
          >
            {text}
          </span>
        ))}
      </span>
    </Button>
  );
}

/** A message with Reload beside it, as tall as a phone's button (1.14a): room for the form over an open keyboard. */
export function ReloadMessage({
  children,
  onReload,
}: {
  children: ReactNode;
  /** Without it the message is only there to reserve its room. */
  onReload?: () => void;
}) {
  return (
    <span className="flex items-center justify-between gap-3">
      <span className="min-w-0">{children}</span>
      <Button
        variant="link"
        size="sm"
        className="shrink-0 px-0"
        tabIndex={onReload ? undefined : -1}
        onClick={onReload}
      >
        Reload
      </Button>
    </span>
  );
}

/**
 * What the listing and document editors say after a failed save, after a change made elsewhere, or
 * after both. The last write wins (ADR-0020), so this notice is all that stops the next Save from
 * replacing someone's change unseen: a failure never hides it (1.14a). It says what Reload costs.
 */
export function saveMessage({
  failure,
  changed,
  what,
  onReload,
}: {
  failure: string | null;
  changed: boolean;
  what: string;
  onReload: () => void;
}): LineMessage | null {
  if (failure === null && !changed) return null;
  if (!changed) return { tone: "alert", text: <IconMessage>{failure}</IconMessage> };
  if (failure === null) {
    return {
      tone: "status",
      text: (
        <ReloadMessage onReload={onReload}>
          This {what} changed since you opened it. Reloading drops your edits.
        </ReloadMessage>
      ),
    };
  }
  return {
    tone: "alert",
    text: (
      <ReloadMessage onReload={onReload}>
        <IconMessage>
          Your changes weren't saved, and this {what} changed since you opened it. Reloading drops
          your edits.
        </IconMessage>
      </ReloadMessage>
    ),
  };
}

/** When a message makes the footer taller, the field someone types in stays in view above it. */
export function useFieldInView(failure: string | null, changed: boolean) {
  useLayoutEffect(() => {
    const field = document.activeElement;
    const body = field?.closest<HTMLElement>('[data-slot="editor-body"]');
    if ((failure === null && !changed) || !field || !body) return;
    const [f, b] = [field.getBoundingClientRect(), body.getBoundingClientRect()];
    const hidden = f.bottom + 20 - b.bottom; // room for the focus ring too
    if (hidden > 0 && f.height < b.height) body.scrollTop += hidden;
  }, [failure, changed]);
}
