import { LIMITS, utf8ByteLength } from "@orvix-ai-crm/contracts/values";
import { hiddenCharacters, textIssue } from "../shell/text-rules";
import { hiddenText, lineOf, TITLE_MAX } from "./text";

/**
 * The document editor's checks (ADR-0020 A3), written by hand from `DocumentCreateRequest` and
 * `DocumentPatchRequest`: the title is `singleLine(120)`, the content `multiLine(20480)` with at
 * most 20,480 UTF-8 bytes. A node property test compares them with the real schemas in both
 * directions, with hostile input. They check the request exactly as it will be sent; messages
 * follow GOV.UK's patterns, never Zod's text. A hidden-character issue says how many there are
 * and where the first is, for "Remove hidden characters" (A4).
 */

export type DocumentField = "title" | "content";

export interface DocumentIssue {
  field: DocumentField;
  message: string;
  /** Characters the rules ban (A4): the button beside the message removes them. */
  hidden?: { count: number };
}

export function titleIssue(title: string): DocumentIssue | undefined {
  const issue = textIssue(title, TITLE_MAX);
  if (issue === undefined) return undefined;
  if (issue === "blank") return { field: "title", message: "Enter a title" };
  if (issue === "long") {
    return { field: "title", message: `The title must be ${TITLE_MAX} characters or less` };
  }
  const { count } = hiddenCharacters(title);
  return { field: "title", message: `The title contains ${hiddenText(count)}`, hidden: { count } };
}

/**
 * The content's issue. `view` is the body as the textarea shows it (to name the line of the first
 * hidden character); without it the line is counted in the content itself.
 */
export function contentIssue(content: string, view?: string): DocumentIssue | undefined {
  const issue = textIssue(content, LIMITS.documentBytes, { multiline: true });
  if (issue === "blank") return { field: "content", message: "Enter the document's text" };
  if (issue === "long" || utf8ByteLength(content) > LIMITS.documentBytes) {
    return { field: "content", message: "The document must be 20 KB or less" };
  }
  if (issue === undefined) return undefined;
  // Counted in everything Save sends; the line is the textarea's (none when the first one sits in
  // the title line's spacing, which the textarea doesn't show).
  const { count } = hiddenCharacters(content, { multiline: true });
  const where = view ?? content;
  const { index } = hiddenCharacters(where, { multiline: true });
  const line = index === -1 ? null : lineOf(where, index);
  return {
    field: "content",
    message:
      line === null
        ? `The document contains ${hiddenText(count)}`
        : `The document contains ${hiddenText(count)} (the first is on line ${line.toLocaleString("en-US")})`,
    hidden: { count },
  };
}

/** `DocumentCreateRequest`: both fields. */
export function checkCreate(
  request: { title: string; content: string },
  view?: string,
): DocumentIssue[] {
  return [titleIssue(request.title), contentIssue(request.content, view)].filter(
    (issue): issue is DocumentIssue => issue !== undefined,
  );
}

/** `DocumentPatchRequest`: the fields present, at least one. */
export function checkPatch(
  patch: { title?: string; content?: string },
  view?: string,
): DocumentIssue[] | "empty" {
  if (patch.title === undefined && patch.content === undefined) return "empty";
  return [
    patch.title === undefined ? undefined : titleIssue(patch.title),
    patch.content === undefined ? undefined : contentIssue(patch.content, view),
  ].filter((issue): issue is DocumentIssue => issue !== undefined);
}
