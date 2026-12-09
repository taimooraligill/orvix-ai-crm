import type { Citation } from "@orvix-ai-crm/contracts";
import { cn } from "../lib/cn";
import { type CitationContext, RichBlocks, SourcesLine } from "./citations";
import { citationOrder, parseRichText } from "./rich-text";

/**
 * A finished conversation, read-only (the client drawer, ADR-0019 §8): the 1.8 bubbles, the safe
 * Markdown subset, citation chips with their source popover and the "Sources" line, plus short
 * tool rows ("Booked a showing"). Nothing streams and nothing is announced: the transcript is
 * history, read at the reader's pace. Speaker names are the host's words (the client, not "You").
 */

export interface TranscriptEntry {
  id: string;
  role: "user" | "assistant";
  text: string;
  /** Validated citations for the handles in `text` (ADR-0014 U5). */
  citations: readonly Citation[];
  /** What the assistant did in this turn, in the host's words (e.g. "Booked a showing"). */
  actions: readonly string[];
}

export interface TranscriptLogProps {
  entries: readonly TranscriptEntry[];
  /** Screen-reader speaker prefixes, e.g. `{ user: "Client", assistant: "Assistant" }`. */
  speakers: { user: string; assistant: string };
  /** The catalog noun for listing sources, e.g. "Property". */
  catalogItemLabel: string;
  className?: string;
}

export function TranscriptLog({
  entries,
  speakers,
  catalogItemLabel,
  className,
}: TranscriptLogProps) {
  return (
    <ol data-slot="transcript" className={cn("m-0 grid list-none gap-3 p-0", className)}>
      {entries.map((entry) =>
        entry.role === "user" ? (
          <li key={entry.id} data-slot="transcript-user" className="grid justify-items-end gap-1">
            <span className="sr-only">{speakers.user}:</span>
            <p className="m-0 max-w-[85%] whitespace-pre-wrap break-words rounded-surface rounded-ee-md bg-primary px-3.5 py-2.5 text-primary-foreground text-ui">
              {entry.text}
            </p>
          </li>
        ) : (
          <AssistantEntry
            key={entry.id}
            entry={entry}
            speaker={speakers.assistant}
            catalogItemLabel={catalogItemLabel}
          />
        ),
      )}
    </ol>
  );
}

function AssistantEntry({
  entry,
  speaker,
  catalogItemLabel,
}: {
  entry: TranscriptEntry;
  speaker: string;
  catalogItemLabel: string;
}) {
  const blocks = parseRichText(entry.text, { streaming: false });
  const targets = new Map(entry.citations.map((c) => [c.handle, c]));
  // Only resolved handles are numbered (the server already strips invalid ones).
  const numbered = citationOrder(blocks).filter((h) => targets.has(h));
  const context: CitationContext = {
    numberOf: (handle) => {
      const i = numbered.indexOf(handle);
      return i === -1 ? undefined : i + 1;
    },
    targetOf: (handle) => targets.get(handle),
    pending: false,
    catalogItemLabel,
  };
  return (
    <li data-slot="transcript-assistant" className="grid min-w-0 justify-items-start gap-1.5">
      <span className="sr-only">{speaker}:</span>
      {blocks.length > 0 ? (
        <div className="grid max-w-[92%] gap-2 rounded-surface rounded-es-md border border-border bg-surface-2 px-3.5 py-2.5 text-foreground text-ui">
          <RichBlocks blocks={blocks} context={context} />
          <SourcesLine handles={numbered} context={context} />
        </div>
      ) : null}
      {entry.actions.length > 0 ? (
        <p
          data-slot="transcript-actions"
          className="m-0 flex flex-wrap gap-x-3 gap-y-1 ps-1 text-caption text-muted-foreground"
        >
          {entry.actions.map((action) => (
            <span key={action}>{action}</span>
          ))}
        </p>
      ) : null}
    </li>
  );
}
