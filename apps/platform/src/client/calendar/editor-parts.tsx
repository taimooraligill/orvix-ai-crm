import {
  Button,
  type ButtonProps,
  cn,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@orvix-ai-crm/ui";
import CircleAlert from "lucide-react/icons/circle-alert";
import { type ReactNode, type Ref, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useKeyboardBox } from "../chat/viewport";
import type { UnsavedPrompt } from "../shell/unsaved";

/**
 * What the hours editor and the exception sheet share (1.11b, ADR-0021 §18–§19, B10): the sheet
 * with its title focus, keyboard box and toast attributes; the unsaved-changes bar and the error
 * summary of the other editors; and a footer where nothing moves when an answer lands late. Its
 * message line is as tall as its longest message from the start, and Save keeps its widest label's
 * width with room for the spinner.
 */

export interface EditorSheetProps {
  slot: "hours-editor" | "exception-sheet";
  open: boolean;
  phone: boolean;
  closeLabel: string;
  /** Names what the sheet shows; a change that replaces the focused control refocuses the title. */
  shown: string;
  prompt: UnsavedPrompt | null;
  onClose: () => void;
  /** A delete is closing it: toasts stop avoiding it at once (U4). */
  closing?: boolean;
  focusAfterClose: () => HTMLElement | null;
  heading: ReactNode;
  badges?: ReactNode;
  description: ReactNode;
  footer?: ReactNode;
  /** Said politely when it changes, wherever focus is ("This time off no longer exists."). */
  announce?: string;
  children: ReactNode;
}

export function EditorSheet({
  slot,
  open,
  phone,
  closeLabel,
  shown,
  prompt,
  onClose,
  closing,
  focusAfterClose,
  heading,
  badges,
  description,
  footer,
  announce,
  children,
}: EditorSheetProps) {
  const title = useRef<HTMLHeadingElement>(null);
  const [popup, setPopup] = useState<HTMLElement | null>(null);
  const keyboard = useKeyboardBox(popup, phone && open);
  // Base UI slides in only a sheet it sees opening, so each one is mounted closed first.
  const [mounted, setMounted] = useState(false);
  useLayoutEffect(() => setMounted(true), []);
  useSheetFocus(title, slot, open, shown);
  return (
    <Sheet
      open={open && mounted}
      onOpenChange={(next) => {
        if (next) return;
        // Esc, the backdrop or the close button while the prompt shows: keep editing.
        if (prompt) prompt.keep();
        else onClose();
      }}
    >
      <SheetContent
        ref={setPopup}
        side={phone ? "bottom" : "end"}
        closeLabel={closeLabel}
        initialFocus={title}
        finalFocus={() =>
          focusAfterClose() ??
          document.querySelector<HTMLElement>("[data-week-heading]") ??
          document.querySelector<HTMLElement>("main h1") ??
          true
        }
        data-slot={slot}
        data-toast-avoid=""
        data-closing={closing ? "" : undefined}
        style={keyboard ? { bottom: keyboard.inset, maxHeight: keyboard.height } : undefined}
        className={
          phone
            ? "h-[90dvh] max-h-[90dvh] gap-0 p-0"
            : "inset-y-3 w-[min(32rem,calc(100vw-1.5rem))] gap-0 p-0"
        }
      >
        <div className="grid gap-1 border-hairline border-b bg-surface px-5 pt-5 pb-4 pe-14">
          <SheetTitle
            ref={title}
            tabIndex={-1}
            // biome-ignore lint/a11y/useHeadingContent: Base UI renders the title's children into this heading.
            render={<h2 />}
            className="m-0 font-[640] text-[1.0625rem] outline-none"
          >
            {heading}
          </SheetTitle>
          <SheetDescription className="m-0">{description}</SheetDescription>
          {badges ? (
            <div className="flex min-h-6 flex-wrap items-center gap-1.5">{badges}</div>
          ) : null}
        </div>
        <div
          data-slot="editor-body"
          className="relative grid min-h-0 flex-1 content-start gap-5 overflow-y-auto overscroll-contain bg-surface px-5 py-5"
        >
          {prompt ? <PromptBar prompt={prompt} /> : null}
          {children}
        </div>
        {footer}
        <p role="status" className="sr-only">
          {announce ?? ""}
        </p>
      </SheetContent>
    </Sheet>
  );
}

/**
 * Focus on the title when the sheet opens, and again when what it shows is replaced under the
 * focused control (a saved form becoming its view): Base UI then falls back to the bare popup, a
 * frame or so later, so the title takes it back for a moment (the 1.9b rule). Something marked
 * `data-takes-focus` (an exception deleted elsewhere) gets it instead of the title.
 */
function useSheetFocus(
  title: React.RefObject<HTMLHeadingElement | null>,
  slot: string,
  open: boolean,
  shown: string,
) {
  // biome-ignore lint/correctness/useExhaustiveDependencies: `shown` re-applies focus when what held it is replaced.
  useEffect(() => {
    if (!open) return;
    const until = performance.now() + 1500;
    const ensure = (): boolean => {
      const heading = title.current;
      const popup = heading?.closest<HTMLElement>(`[data-slot="${slot}"]`);
      if (!heading || !popup) return false;
      const active = document.activeElement;
      const held = active !== null && active !== popup && popup.contains(active);
      if (!held) {
        const target = popup.querySelector<HTMLElement>("[data-takes-focus]") ?? heading;
        target.focus({ preventScroll: true });
      }
      return true;
    };
    let frames = 0;
    let frame = 0;
    const attempt = () => {
      if (!ensure() && frames++ < 60) frame = requestAnimationFrame(attempt);
    };
    frame = requestAnimationFrame(attempt);
    const onFocusIn = (event: FocusEvent) => {
      const target = event.target as HTMLElement | null;
      if (performance.now() < until && target?.getAttribute("data-slot") === slot) {
        requestAnimationFrame(() => void ensure());
      }
    };
    document.addEventListener("focusin", onFocusIn, true);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("focusin", onFocusIn, true);
    };
  }, [open, shown, slot]);
}

function PromptBar({ prompt }: { prompt: UnsavedPrompt }) {
  const keep = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    keep.current?.focus();
  }, []);
  return (
    <div
      role="alertdialog"
      aria-labelledby="unsaved-title"
      data-slot="unsaved-prompt"
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.stopPropagation();
          prompt.keep();
        }
      }}
      className="sticky top-0 z-10 grid gap-2 rounded-control border border-warning bg-surface-2 p-3"
    >
      <p id="unsaved-title" className="m-0 font-[600] text-foreground text-ui">
        You have unsaved changes.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button ref={keep} size="sm" onClick={prompt.keep}>
          Keep editing
        </Button>
        <Button size="sm" variant="ghost" onClick={prompt.discard}>
          Discard changes
        </Button>
      </div>
    </div>
  );
}

export interface FormIssue {
  /** The control to fix: its ID is `field-<field>`. */
  field: string;
  message: string;
}

/** GOV.UK's error summary: how many things to fix, each a link to its control. */
export function ErrorSummary({
  issues,
  ref,
}: {
  issues: readonly FormIssue[];
  ref: Ref<HTMLDivElement>;
}) {
  return (
    <div
      ref={ref}
      tabIndex={-1}
      role="alert"
      data-slot="error-summary"
      className="grid gap-2 rounded-control border border-danger-text bg-surface p-3 outline-none focus-visible:outline-2"
    >
      <p className="m-0 flex items-center gap-1.5 font-[620] text-danger-text text-ui">
        <CircleAlert aria-hidden="true" className="size-4" />
        {issues.length === 1
          ? "Fix 1 thing before saving"
          : `Fix ${issues.length} things before saving`}
      </p>
      <ul className="m-0 grid list-none gap-1 p-0 text-small">
        {issues.map((issue) => (
          <li key={`${issue.field} ${issue.message}`}>
            <a
              href={`#field-${issue.field}`}
              onClick={(event) => {
                event.preventDefault();
                document.getElementById(`field-${issue.field}`)?.focus();
              }}
              className="hit-area inline-flex min-h-6 items-center text-link underline underline-offset-2 pointer-coarse:min-h-11"
            >
              {issue.message}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * A box that says one of two things and is always as tall as the longer one, so swapping them (the
 * inherited notice after "Save as my copy") moves nothing below it.
 */
export function SwapNotice({ texts, shown }: { texts: readonly string[]; shown: number }) {
  return (
    <div
      data-slot="editor-notice"
      className="grid rounded-control border border-border bg-soft p-3 text-small text-soft-foreground"
    >
      {texts.map((text, i) => (
        <p
          key={text}
          aria-hidden={i === shown ? undefined : true}
          className={cn("col-start-1 row-start-1 m-0", i !== shown && "invisible")}
        >
          {text}
        </p>
      ))}
    </div>
  );
}

export interface LineMessage {
  text: ReactNode;
  tone: "status" | "alert";
}

/**
 * The footer's message line (B10): the hint until there's something to say. `reserve` holds every
 * message it may show, invisible in the same cell, so the line is as tall as the longest from the
 * start and neither the form nor the buttons move when one lands.
 */
export function MessageLine({
  hint,
  message,
  reserve,
}: {
  hint: ReactNode;
  message: LineMessage | null;
  reserve: readonly ReactNode[];
}) {
  const cell = "col-start-1 row-start-1 m-0 self-center";
  return (
    <div data-slot="message-line" className="grid text-small">
      {reserve.map((text, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: a fixed list of possible messages.
        <div key={i} aria-hidden="true" className={cn(cell, "invisible")} inert>
          {text}
        </div>
      ))}
      <p className={cn(cell, "text-muted-foreground", message !== null && "invisible")}>{hint}</p>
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
    <div
      data-toast-footer=""
      className="grid gap-2.5 border-hairline border-t bg-surface px-5 pt-3 pb-3.5"
    >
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

/** What a sheet shows when its agent or exception can't be shown. */
export function SheetEmpty({
  title,
  children,
  takesFocus,
}: {
  title: string;
  children: ReactNode;
  takesFocus?: boolean;
}) {
  return (
    <div
      role={takesFocus ? undefined : "alert"}
      data-slot="sheet-empty"
      data-takes-focus={takesFocus ? "" : undefined}
      tabIndex={takesFocus ? -1 : undefined}
      className="grid gap-2 py-6 text-center outline-none"
    >
      <p className="m-0 font-[620] text-[1.0625rem] text-foreground">{title}</p>
      <p className="m-0 text-muted-foreground text-ui">{children}</p>
    </div>
  );
}
