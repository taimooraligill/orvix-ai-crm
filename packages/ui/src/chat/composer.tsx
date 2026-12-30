import ArrowUp from "lucide-react/icons/arrow-up";
import Square from "lucide-react/icons/square";
import {
  type FormEvent,
  type KeyboardEvent,
  type Ref,
  useId,
  useImperativeHandle,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { IconButton } from "../components/button";
import { DemoNotice } from "../components/demo-notice";
import { cn } from "../lib/cn";

/**
 * The capsule composer (design-system §11, ADR-0018 U2, U4). The textarea is **uncontrolled**, so
 * text typed before hydration or before the chat code loads survives; it grows with its content
 * (`field-sizing: content`, up to about six lines; fixed rows where unsupported). Enter sends,
 * Shift+Enter adds a line, and nothing sends during input-method composition. Send becomes Stop
 * while an answer streams. A counter appears near the 600-character cap (LIMITS.chatInputChars).
 *
 * Send stays disabled until the page is hydrated, so a click on the prerendered hero can't submit
 * the form natively. Hosts reach the field through `handle`: focus it (the phone sheet opens on it)
 * or put a draft back (a message the server refused, ADR-0018 U2).
 */

export interface ComposerHandle {
  focus(): void;
  /** Replaces the text (a refused message comes back as the draft). */
  setDraft(text: string): void;
  readonly element: HTMLTextAreaElement | null;
}

export interface ComposerProps {
  /** Accessible name, e.g. "Message the assistant". */
  label: string;
  placeholder: string;
  maxLength?: number;
  /** An answer is streaming: Send becomes Stop. */
  streaming?: boolean;
  /**
   * Sending is blocked (rate limit, human check, turn limit, offline). `typing: true` keeps the
   * textarea editable so the visitor can prepare the next message.
   */
  blocked?: { reason: string; typing: boolean } | null;
  defaultValue?: string;
  onSend?: (text: string) => void;
  onStop?: () => void;
  /** Every edit, so a host can keep the draft when the composer unmounts. */
  onDraftChange?: (text: string) => void;
  handle?: Ref<ComposerHandle>;
  /** A demo's notice about personal details: above the field, and read with it (ADR-0023). */
  demoNotice?: string | null;
  className?: string;
}

const COUNTER_FROM = 0.9;

const noSubscribe = () => () => {};
/** `false` while hydrating the prerendered page (the server's snapshot), then `true`. */
function useHydrated(): boolean {
  return useSyncExternalStore(
    noSubscribe,
    () => true,
    () => false,
  );
}

export function Composer({
  label,
  placeholder,
  maxLength = 600,
  streaming = false,
  blocked = null,
  defaultValue = "",
  onSend,
  onStop,
  onDraftChange,
  handle,
  demoNotice = null,
  className,
}: ComposerProps) {
  const field = useRef<HTMLTextAreaElement>(null);
  const [length, setLength] = useState(defaultValue.length);
  const hydrated = useHydrated();
  useImperativeHandle(
    handle,
    () => ({
      focus: () => field.current?.focus({ preventScroll: true }),
      setDraft: (text: string) => {
        const el = field.current;
        if (!el) return;
        el.value = text;
        setLength(text.length);
        onDraftChange?.(text);
      },
      get element() {
        return field.current;
      },
    }),
    [onDraftChange],
  );
  const reasonId = useId();
  const counterId = useId();
  const noticeId = useId();
  const canSend = blocked === null && !streaming;
  const showCounter = length >= Math.floor(maxLength * COUNTER_FROM);

  const send = (event?: FormEvent) => {
    event?.preventDefault();
    const el = field.current;
    if (!el || !canSend) return;
    const text = el.value.trim();
    if (text === "") return;
    onSend?.(text);
    el.value = "";
    setLength(0);
    onDraftChange?.("");
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    // 229 is the composition keyCode some browsers report instead of `isComposing`.
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      send();
    }
  };

  const describedBy = [
    demoNotice ? noticeId : null,
    blocked ? reasonId : null,
    showCounter ? counterId : null,
  ]
    .filter(Boolean)
    .join(" ");

  const form = (
    <form
      data-slot="composer"
      onSubmit={send}
      className={cn(
        "flex items-end gap-2 rounded-[calc(var(--r-control)+0.5rem)] border border-input bg-surface p-1.5 ps-3.5 shadow-card has-[textarea:focus-visible]:outline-2 has-[textarea:focus-visible]:outline-offset-2 has-[textarea:focus-visible]:outline-ring has-[textarea:focus-visible]:outline-solid",
        blocked && !blocked.typing && "opacity-70",
        className,
      )}
    >
      <textarea
        ref={field}
        name="message"
        rows={1}
        aria-label={label}
        aria-describedby={describedBy || undefined}
        placeholder={placeholder}
        maxLength={maxLength}
        defaultValue={defaultValue}
        disabled={blocked !== null && !blocked.typing}
        onKeyDown={onKeyDown}
        onInput={(event) => {
          setLength(event.currentTarget.value.length);
          onDraftChange?.(event.currentTarget.value);
        }}
        className="field-sizing-content max-h-[calc(6lh+1rem)] min-h-[max(1.5rem,calc(2.25rem*var(--space)))] flex-1 resize-none self-center bg-transparent py-2 pointer-coarse:py-[0.6875rem] text-foreground text-ui leading-normal outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed"
      />
      {showCounter ? (
        <span
          id={counterId}
          className={cn(
            "self-center text-caption tabular-nums",
            length >= maxLength ? "text-danger-text" : "text-muted-foreground",
          )}
        >
          {length} / {maxLength}
        </span>
      ) : null}
      {streaming ? (
        <IconButton
          type="button"
          label="Stop answering"
          variant="smoked"
          data-slot="stop"
          onClick={() => onStop?.()}
        >
          <Square aria-hidden="true" className="size-3.5 fill-current" />
        </IconButton>
      ) : (
        <IconButton
          type="submit"
          label="Send message"
          variant="primary"
          data-slot="send"
          disabled={!canSend || !hydrated}
        >
          <ArrowUp aria-hidden="true" />
        </IconButton>
      )}
      {blocked ? (
        <span id={reasonId} className="sr-only">
          {blocked.reason}
        </span>
      ) : null}
    </form>
  );
  if (!demoNotice) return form;
  return (
    <div className="grid gap-1.5">
      <DemoNotice id={noticeId} className="max-w-none text-center text-caption">
        {demoNotice}
      </DemoNotice>
      {form}
    </div>
  );
}
