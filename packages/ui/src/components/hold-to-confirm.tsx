import { useEffect, useId, useRef, useState } from "react";
import { cn } from "../lib/cn";
import { Button } from "./button";

/**
 * Hold to confirm (design-system §11, revised 2026-12-22; ADR-0020 U5): a destructive action that
 * never needs a held key and never dead-ends.
 *
 * - Every plain activation (a quick click or tap, Enter, Space, a screen reader's or switch
 *   device's click) swaps the button in place for "<question>" with Cancel (focused) and the
 *   action. Esc or Cancel brings the button back, focused. The click is the only signal used, so
 *   no input type is guessed (a synthesized click can look like a quick mouse click).
 * - A completed pointer hold is a shortcut: the track fills over `holdMs`; once full it reads
 *   "Release to …", and releasing inside commits on the up-event (WCAG 2.5.2) and swallows the
 *   click that follows. Releasing early reverses the fill and the click that follows opens the
 *   in-place confirm. Releasing outside, or a cancelled pointer, does nothing (with pointer
 *   capture the browser still fires `click` on the button, so it is swallowed here).
 * - Keydown never starts a fill (WCAG 2.1.1 rules out a key held for an extended period).
 * - The label is two layers: `--danger-text` on the track, and a white copy clipped to the fill
 *   (`--progress`), so every glyph is either red on the track or white on crimson, never a blend.
 */

export interface HoldToConfirmProps {
  /** The action, e.g. "Delete property": the button's label and the confirm button's. */
  label: string;
  /** The in-place question, e.g. "Delete Maple Street Farmhouse?". */
  question: string;
  /** Shown while a full hold waits for release. */
  releaseLabel?: string;
  cancelLabel?: string;
  /** Linked with `aria-describedby`. */
  hint?: string;
  onConfirm: () => void;
  holdMs?: number;
  disabled?: boolean;
  className?: string;
  /** State pages: the fill frozen at this progress (0–1), as if mid-hold. */
  previewProgress?: number;
  /** State pages: open with the in-place confirm showing. */
  previewConfirm?: boolean;
}

type Phase = "idle" | "holding" | "armed" | "confirm";

const REVERSE_MS = 220;
/** A pointer's own `click` follows its release within a frame or two; a touch commit may send none. */
const SWALLOW_MS = 600;

export function HoldToConfirm({
  label,
  question,
  releaseLabel = "Release to delete",
  cancelLabel = "Cancel",
  hint = "Hold to delete now, or press once to confirm.",
  onConfirm,
  holdMs = 1200,
  disabled = false,
  className,
  previewProgress,
  previewConfirm = false,
}: HoldToConfirmProps) {
  const [phase, setPhase] = useState<Phase>(
    previewConfirm ? "confirm" : previewProgress !== undefined ? "holding" : "idle",
  );
  const button = useRef<HTMLButtonElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const frame = useRef(0);
  const progress = useRef(0);
  /** Until when a `click` belongs to a pointer press already handled (a commit, a release outside). */
  const swallowUntil = useRef(0);
  /**
   * A press in progress: set on `pointerdown`, cleared by its `pointerup`. Read synchronously,
   * because `lostpointercapture` follows a normal release before React re-renders.
   */
  const pressing = useRef(false);
  const focusAfter = useRef<"cancel" | "button" | null>(null);
  const hintId = useId();
  const questionId = useId();

  const paint = (value: number) => {
    progress.current = value;
    button.current?.style.setProperty("--progress", String(value));
  };
  const stop = () => {
    cancelAnimationFrame(frame.current);
    frame.current = 0;
  };
  const animate = (from: number, to: number, ms: number, done?: () => void) => {
    stop();
    const start = performance.now();
    const step = (now: number) => {
      const t = ms <= 0 ? 1 : Math.min(1, (now - start) / ms);
      paint(from + (to - from) * t);
      if (t < 1) frame.current = requestAnimationFrame(step);
      else {
        frame.current = 0;
        done?.();
      }
    };
    frame.current = requestAnimationFrame(step);
  };
  const reverse = () => {
    const from = progress.current;
    if (from > 0) animate(from, 0, REVERSE_MS * from);
  };

  /**
   * A press that never gets its release (the window loses focus, the tab hides, capture is lost)
   * is cancelled: the fill reverses, nothing commits, and its own click (if any) is swallowed. The
   * next press starts from an empty fill, so a stale full fill can never turn a click into a delete.
   */
  const abandon = () => {
    if (!pressing.current) return;
    pressing.current = false;
    swallowUntil.current = performance.now() + SWALLOW_MS;
    setPhase("idle");
    reverse();
  };
  const abandonRef = useRef(abandon);
  abandonRef.current = abandon;
  useEffect(() => {
    const onBlur = () => abandonRef.current();
    const onHidden = () => {
      if (document.visibilityState === "hidden") abandonRef.current();
    };
    window.addEventListener("blur", onBlur);
    document.addEventListener("visibilitychange", onHidden);
    return () => {
      window.removeEventListener("blur", onBlur);
      document.removeEventListener("visibilitychange", onHidden);
    };
  }, []);

  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  useEffect(() => {
    const target = focusAfter.current;
    focusAfter.current = null;
    if (target === "cancel" && phase === "confirm") cancel.current?.focus();
    if (target === "button" && phase === "idle") button.current?.focus();
  }, [phase]);

  if (phase === "confirm") {
    const back = () => {
      focusAfter.current = "button";
      setPhase("idle");
    };
    return (
      // biome-ignore lint/a11y/useSemanticElements: a group of two buttons named by its question, not a form field set
      <div
        role="group"
        aria-labelledby={questionId}
        data-slot="hold-confirm"
        className={cn("flex flex-wrap items-center gap-2", className)}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.stopPropagation();
            back();
          }
        }}
      >
        <span id={questionId} className="me-1 font-[560] text-foreground text-ui">
          {question}
        </span>
        <Button ref={cancel} variant="smoked" onClick={back}>
          {cancelLabel}
        </Button>
        <Button variant="danger" onClick={onConfirm}>
          {label}
        </Button>
      </div>
    );
  }

  const shown = phase === "armed" ? releaseLabel : label;
  return (
    <span className={cn("inline-grid justify-items-start gap-1", className)}>
      <button
        ref={button}
        type="button"
        data-slot="hold-to-confirm"
        data-phase={phase}
        disabled={disabled}
        aria-describedby={hintId}
        className={cn(
          "keep-motion relative isolate inline-grid h-[max(1.5rem,calc(2.5rem*var(--space)))] min-w-0 select-none place-items-center overflow-hidden rounded-capsule border border-danger px-4 font-[560] text-danger-text text-ui",
          "touch-none [-webkit-touch-callout:none] pointer-coarse:min-h-11",
          "transition-[background-color,border-color,color] duration-(--d1) ease-standard hover:bg-neutral-3",
          "disabled:cursor-not-allowed disabled:opacity-50",
        )}
        style={{ ["--progress" as string]: String(previewProgress ?? 0) }}
        onPointerDown={(event) => {
          if (disabled || event.button !== 0 || !event.isPrimary) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          swallowUntil.current = 0;
          pressing.current = true;
          setPhase("holding");
          // Always from an empty fill: a press never inherits an earlier one's progress.
          paint(0);
          animate(0, 1, holdMs, () => {
            if (pressing.current) setPhase("armed");
          });
        }}
        onPointerUp={(event) => {
          if (!pressing.current) return;
          pressing.current = false;
          const r = event.currentTarget.getBoundingClientRect();
          const inside =
            event.clientX >= r.left &&
            event.clientX <= r.right &&
            event.clientY >= r.top &&
            event.clientY <= r.bottom;
          if (progress.current >= 1 && inside) {
            stop();
            swallowUntil.current = performance.now() + SWALLOW_MS;
            setPhase("idle");
            paint(0);
            onConfirm();
            return;
          }
          // Early release inside: the click that follows opens the confirm. Outside: nothing.
          if (!inside) swallowUntil.current = performance.now() + SWALLOW_MS;
          setPhase("idle");
          reverse();
        }}
        onPointerCancel={abandon}
        onLostPointerCapture={abandon}
        onContextMenu={(event) => event.preventDefault()}
        onClick={(event) => {
          if (performance.now() < swallowUntil.current) {
            swallowUntil.current = 0;
            event.preventDefault();
            return;
          }
          stop();
          paint(0);
          focusAfter.current = "cancel";
          setPhase("confirm");
        }}
      >
        <span className="relative">{shown}</span>
        <span
          aria-hidden="true"
          data-slot="hold-fill"
          className="hold-fill absolute inset-0 grid place-items-center bg-danger px-4 text-white"
        >
          {shown}
        </span>
      </button>
      <span id={hintId} className="text-caption text-muted-foreground">
        {hint}
      </span>
    </span>
  );
}
