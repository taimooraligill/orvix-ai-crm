import Check from "lucide-react/icons/check";
import FileText from "lucide-react/icons/file-text";
import Upload from "lucide-react/icons/upload";
import { type DragEvent, type Ref, useEffect, useRef, useState } from "react";
import { cn } from "../lib/cn";
import { prefersReducedMotion } from "../lib/motion";

/**
 * The upload capsule (design-system §11 "Stateful controls"; ADR-0020 D12, U6, A7, A8, A10): idle
 * ("Choose a file", plus "or drop it here" for mouse and trackpad only) → busy (the file chip snaps
 * in and the label names the real step; no percentage) → done (the face narrows to 10.5 rem inside
 * its own slot, so nothing beside it moves, and turns into a green "Uploaded" badge). The host
 * decides the phase and what a file means; the capsule shows it.
 *
 * - **One button throughout**, `aria-disabled` (never `disabled`) while busy, done or unavailable,
 *   so focus stays on it; a press while unavailable calls `onUnavailable` instead of opening the
 *   picker.
 * - **The owner's label rule:** the outgoing label fades out (`--d1`) and is removed before the
 *   next one mounts, so the idle label and "Uploaded" never share the capsule, not even for one
 *   frame (a browser test watches every mutation). Under reduced motion they swap in one commit.
 * - **No `accept` attribute**: mobile pickers grey out `.md` files; the host checks the extension.
 * - Drops pass every file to the host (which allows one); a drop while unavailable calls
 *   `onUnavailable`, and one while busy or done is refused.
 */

export type UploadPhase = "idle" | "busy" | "done";

export interface UploadCapsuleProps {
  /** "Choose a file". */
  label: string;
  /** "or drop it here": shown for fine pointers only. */
  dropHint: string;
  /** "Adding pet-policy.md…". */
  busyLabel: string;
  /** "Uploaded". */
  doneLabel: string;
  phase: UploadPhase;
  /** The capsule can't take a file now (a limit): it stays focusable and says why on a press. */
  unavailable?: boolean;
  onFiles: (files: File[]) => void;
  onUnavailable?: () => void;
  id?: string;
  "aria-describedby"?: string;
  className?: string;
  ref?: Ref<HTMLButtonElement>;
  /** State pages: the look of a file held over the capsule. */
  previewDragOver?: boolean;
}

/** A label's fade-out before the next mounts (`--d1`). */
const FADE_MS = 140;

const hasFiles = (event: DragEvent) =>
  Array.from(event.dataTransfer?.types ?? []).includes("Files");

export function UploadCapsule({
  label,
  dropHint,
  busyLabel,
  doneLabel,
  phase,
  unavailable = false,
  onFiles,
  onUnavailable,
  id,
  "aria-describedby": describedBy,
  className,
  ref,
  previewDragOver = false,
}: UploadCapsuleProps) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  // The label on screen lags the phase by one fade: the outgoing label leaves before the next
  // mounts (owner spec note), and the newest phase wins if several arrive during a fade.
  const [shown, setShown] = useState<UploadPhase>(phase);
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    if (phase === shown) {
      setLeaving(false);
      return;
    }
    if (prefersReducedMotion()) {
      setShown(phase);
      setLeaving(false);
      return;
    }
    setLeaving(true);
    const timer = setTimeout(() => {
      setShown(phase);
      setLeaving(false);
    }, FADE_MS);
    return () => clearTimeout(timer);
  }, [phase, shown]);

  const blocked = unavailable || phase !== "idle";
  const onDragOver = (event: DragEvent<HTMLButtonElement>) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = unavailable || phase === "idle" ? "copy" : "none";
    setOver(true);
  };

  return (
    <div
      data-slot="upload-capsule"
      data-phase={phase}
      data-unavailable={unavailable ? "" : undefined}
      className={cn("inline-grid w-[min(17rem,100%)] justify-items-start", className)}
    >
      <button
        ref={ref}
        id={id}
        type="button"
        data-slot="upload-button"
        data-shown={shown}
        data-drag={over || previewDragOver ? "over" : undefined}
        aria-disabled={blocked ? true : undefined}
        aria-describedby={describedBy}
        onClick={() => {
          if (unavailable) onUnavailable?.();
          else if (phase === "idle") input.current?.click();
        }}
        onDragEnter={onDragOver}
        onDragOver={onDragOver}
        onDragLeave={(event) => {
          if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
          setOver(false);
        }}
        onDrop={(event) => {
          if (!hasFiles(event)) return;
          event.preventDefault();
          setOver(false);
          if (unavailable) onUnavailable?.();
          else if (phase === "idle") onFiles(Array.from(event.dataTransfer.files));
        }}
        className={cn(
          "relative inline-flex h-11 w-full min-w-0 items-center gap-2 overflow-hidden whitespace-nowrap rounded-capsule border border-muted-foreground/70 border-dashed bg-surface px-4 text-foreground text-ui",
          "transition-[inline-size,background-color,border-color,color] duration-(--d2) ease-standard",
          "hover:border-foreground data-[drag=over]:border-link data-[drag=over]:border-solid data-[drag=over]:bg-soft",
          "data-[shown=done]:w-[10.5rem] data-[shown=done]:border-transparent data-[shown=done]:border-solid data-[shown=done]:bg-success data-[shown=done]:text-white data-[shown=done]:status-gloss",
          "data-[shown=busy]:border-solid",
          unavailable &&
            "cursor-not-allowed text-muted-foreground hover:border-muted-foreground/70",
          "[&_svg]:size-4 [&_svg]:shrink-0",
        )}
      >
        <span
          key={shown}
          data-label={shown}
          data-leaving={leaving ? "" : undefined}
          className="upload-label inline-flex min-w-0 items-center gap-2"
        >
          {shown === "idle" ? (
            <>
              <Upload aria-hidden="true" />
              <span className="font-[600]">{label}</span>
              <span className="text-muted-foreground pointer-coarse:hidden">{dropHint}</span>
            </>
          ) : shown === "busy" ? (
            <>
              <span
                aria-hidden="true"
                className="upload-chip inline-flex size-6 shrink-0 items-center justify-center rounded-[6px] bg-soft text-soft-foreground"
              >
                <FileText />
              </span>
              <span className="min-w-0 truncate">{busyLabel}</span>
            </>
          ) : (
            <>
              <Check aria-hidden="true" />
              <span className="font-[600]">{doneLabel}</span>
            </>
          )}
        </span>
      </button>
      <input
        ref={input}
        type="file"
        hidden
        tabIndex={-1}
        onChange={(event) => {
          const files = Array.from(event.currentTarget.files ?? []);
          // The same file can be chosen again after an error.
          event.currentTarget.value = "";
          if (files.length > 0) onFiles(files);
        }}
      />
    </div>
  );
}
