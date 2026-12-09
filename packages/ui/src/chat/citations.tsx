import type { Citation } from "@orvix-ai-crm/contracts";
import { Fragment, type ReactNode } from "react";
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverTitle,
  PopoverTrigger,
} from "../components/popover";
import { cn } from "../lib/cn";
import type { Block, Inline } from "./rich-text";

/**
 * Citation chips and the "Sources" line (design-system §11, 1.7 look). A chip keeps inline-start
 * margin only, so punctuation follows it with no gap (owner, 1.7 gate). Numbers follow first
 * appearance in the message. A chip whose target hasn't arrived yet (the `data-citations` part
 * comes at the end of a stream) shows its number without a popover; once the message is done, an
 * unresolved marker is dropped (the server already strips invalid ones).
 */

const CHIP =
  "hit-area ms-0.5 inline-grid h-[1.15rem] min-w-[1.15rem] place-items-center rounded-capsule bg-soft px-1 align-[0.1em] font-[650] text-[0.6875rem] text-soft-foreground leading-none";

export interface CitationContext {
  numberOf: (handle: string) => number | undefined;
  targetOf: (handle: string) => Citation | undefined;
  /** Still streaming: unresolved chips stay as numbers instead of being dropped. */
  pending: boolean;
  /** "Listing" in the vertical's words, for catalog-item sources. */
  catalogItemLabel: string;
}

export function CitationChip({ handle, context }: { handle: string; context: CitationContext }) {
  const n = context.numberOf(handle);
  const citation = context.targetOf(handle);
  if (n === undefined) return null;
  if (citation === undefined) {
    if (!context.pending) return null;
    return (
      <span data-slot="citation-chip" data-pending="" className={cn(CHIP, "opacity-70")}>
        <span className="sr-only">source </span>
        {n}
      </span>
    );
  }
  const target = citation.target;
  return (
    <Popover>
      <PopoverTrigger
        data-slot="citation-chip"
        aria-label={`Source ${n}: ${target.title}`}
        className={cn(CHIP, "cursor-pointer hover:bg-primary-4 data-popup-open:bg-primary-4")}
      >
        {n}
      </PopoverTrigger>
      <PopoverContent side="top" className="w-64">
        <p className="eyebrow m-0 text-link">
          Source {n} · {target.kind === "catalogItem" ? context.catalogItemLabel : "Knowledge base"}
        </p>
        <PopoverTitle>{target.title}</PopoverTitle>
        {target.kind === "chunk" && target.headingPath.length > 0 ? (
          <PopoverDescription>{target.headingPath.join(" › ")}</PopoverDescription>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}

export function RichBlocks({
  blocks,
  context,
  caret = false,
  caretKey = 0,
  keepCaretSpace = false,
}: {
  blocks: readonly Block[];
  context: CitationContext;
  /** A streaming caret after the last block. */
  caret?: boolean;
  /**
   * Changes with every delta (the text's length), so the caret is a new element each time: a
   * moving element would count as a layout shift (CLS 0 while streaming, 1.8b gate), a new one
   * doesn't. It stays solid while text flows and blinks when the stream pauses.
   */
  caretKey?: number;
  /**
   * Keep the caret's room after the stream ends (an invisible, still caret): lines wrap exactly
   * as they did while streaming, so the closing punctuation never jumps back a line (CLS 0).
   */
  keepCaretSpace?: boolean;
}) {
  const last = blocks.length - 1;
  const caretSpan = caret ? (
    <span key={`caret-${caretKey}`} aria-hidden="true" className="chat-caret" />
  ) : keepCaretSpace ? (
    <span key="caret-space" aria-hidden="true" className="chat-caret invisible [animation:none]" />
  ) : null;
  return (
    <>
      {blocks.map((block, i) => {
        const tail = i === last ? caretSpan : null;
        if (block.kind === "paragraph") {
          return (
            // biome-ignore lint/suspicious/noArrayIndexKey: blocks only grow at the end while streaming
            <p key={i} className="m-0">
              <Inlines nodes={block.inline} context={context} />
              {tail}
            </p>
          );
        }
        const List = block.ordered ? "ol" : "ul";
        return (
          <List
            // biome-ignore lint/suspicious/noArrayIndexKey: blocks only grow at the end while streaming
            key={i}
            start={block.ordered && block.start !== 1 ? block.start : undefined}
            className={cn("m-0 grid gap-1 ps-5", block.ordered ? "list-decimal" : "list-disc")}
          >
            {block.items.map((item, j) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: list items only grow at the end
              <li key={j} className="ps-0.5">
                <Inlines nodes={item} context={context} />
                {tail && j === block.items.length - 1 ? tail : null}
              </li>
            ))}
          </List>
        );
      })}
      {blocks.length === 0 ? caretSpan : null}
    </>
  );
}

/**
 * A chip stays on the line of the word before it and the punctuation after it: the renderer wraps
 * "word [[c1]]." in a `nowrap` span, so a line never starts with a chip or a lone full stop.
 */
type Unit =
  | { kind: "node"; node: Inline }
  | { kind: "glue"; lead: string; cites: string[]; tail: string };

export function glueCitations(nodes: readonly Inline[]): Unit[] {
  const units: Unit[] = [];
  let i = 0;
  while (i < nodes.length) {
    const node = nodes[i] as Inline;
    if (node.kind !== "cite") {
      units.push({ kind: "node", node });
      i += 1;
      continue;
    }
    const cites: string[] = [];
    for (let next = nodes[i]; next?.kind === "cite"; next = nodes[i]) {
      cites.push(next.handle);
      i += 1;
    }
    let lead = "";
    const previous = units.at(-1);
    if (previous?.kind === "node" && previous.node.kind === "text") {
      lead = /\S*\s*$/.exec(previous.node.text)?.[0] ?? "";
      const rest = previous.node.text.slice(0, previous.node.text.length - lead.length);
      if (rest === "") units.pop();
      else units[units.length - 1] = { kind: "node", node: { kind: "text", text: rest } };
    }
    let tail = "";
    const following = nodes[i];
    if (following?.kind === "text") {
      tail = /^[.,;:!?)\]\u2019\u201d…]+/.exec(following.text)?.[0] ?? "";
      if (tail !== "") {
        i += 1;
        units.push({ kind: "glue", lead, cites, tail });
        const rest = following.text.slice(tail.length);
        if (rest !== "") units.push({ kind: "node", node: { kind: "text", text: rest } });
        continue;
      }
    }
    units.push({ kind: "glue", lead, cites, tail });
  }
  return units;
}

function Inlines({ nodes, context }: { nodes: readonly Inline[]; context: CitationContext }) {
  return glueCitations(nodes).map((unit, i): ReactNode => {
    if (unit.kind === "glue") {
      return (
        // biome-ignore lint/suspicious/noArrayIndexKey: inline runs only grow at the end
        <span key={i} className="whitespace-nowrap">
          {unit.lead}
          {unit.cites.map((handle, j) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: a repeated handle is the same source
            <CitationChip key={j} handle={handle} context={context} />
          ))}
          {unit.tail}
        </span>
      );
    }
    const node = unit.node;
    switch (node.kind) {
      case "text":
        // biome-ignore lint/suspicious/noArrayIndexKey: inline runs only grow at the end
        return <Fragment key={i}>{node.text}</Fragment>;
      case "break":
        // biome-ignore lint/suspicious/noArrayIndexKey: inline runs only grow at the end
        return <br key={i} />;
      case "strong":
        return (
          // biome-ignore lint/suspicious/noArrayIndexKey: inline runs only grow at the end
          <strong key={i} className="font-[650]">
            <Inlines nodes={node.children} context={context} />
          </strong>
        );
      case "em":
        return (
          // biome-ignore lint/suspicious/noArrayIndexKey: inline runs only grow at the end
          <em key={i}>
            <Inlines nodes={node.children} context={context} />
          </em>
        );
      default:
        return null;
    }
  });
}

/** "Sources: 1 Title · 2 Title" under an answer (1.7 look), resolved sources only. */
export function SourcesLine({
  handles,
  context,
}: {
  handles: readonly string[];
  context: CitationContext;
}) {
  const resolved = handles.flatMap((handle) => {
    const n = context.numberOf(handle);
    const citation = context.targetOf(handle);
    if (n === undefined || citation === undefined) return [];
    const target = citation.target;
    // A document section reads better than its document's title (1.7 look).
    const title =
      target.kind === "chunk" ? (target.headingPath.at(-1) ?? target.title) : target.title;
    return [{ n, title }];
  });
  if (resolved.length === 0) return null;
  return (
    <p className="m-0 mt-1.5 text-caption text-muted-foreground">
      Sources:{" "}
      {resolved.map((source, i) => (
        <span key={source.n}>
          {i > 0 ? " · " : null}
          {source.n} {source.title}
        </span>
      ))}
    </p>
  );
}
