import { LIMITS, utf8ByteLength } from "@orvix-ai-crm/contracts/values";
import { hiddenCharacters, withoutHiddenCharacters } from "../shell/text-rules";
import { hiddenText, titleFromFileName, titleFromText } from "./text";

/**
 * Reading a picked or dropped file for the upload capsule (ADR-0020 D12, A2, A4, A5, A7). No
 * `accept` attribute filters the picker (mobile pickers grey out `.md`), so the extension decides
 * here; the MIME type is ignored. The text is decoded as strict UTF-8, and a byte-order mark is
 * skipped (`TextDecoder`'s default `ignoreBOM: false`). Then the same rules as the editor: not
 * blank, 20 KB or less, no hidden characters (with "Remove them and add the file"), and a title
 * from a valid first heading or else the file name.
 */

export type UploadProblem =
  | { kind: "several" }
  | { kind: "type" }
  | { kind: "empty" }
  | { kind: "size" }
  | { kind: "encoding" }
  | { kind: "unreadable" }
  /** The decoded text, kept so "Remove them and add the file" can carry on without a re-read. */
  | { kind: "hidden"; count: number; text: string; fileName: string };

export type UploadRead =
  | { ok: true; title: string; content: string; fileName: string }
  | { ok: false; problem: UploadProblem };

const EXTENSION = /\.(?:md|txt)$/i;
/** A UTF-8 byte-order mark is skipped, so a file may be this much larger than its text. */
const BOM_BYTES = 3;

/** The checks after decoding (also run after "Remove them and add the file"). */
export function prepareUpload(text: string, fileName: string, locale: string): UploadRead {
  if (!/\S/u.test(text)) return { ok: false, problem: { kind: "empty" } };
  if (utf8ByteLength(text) > LIMITS.documentBytes) return { ok: false, problem: { kind: "size" } };
  const hidden = hiddenCharacters(text, { multiline: true });
  if (hidden.count > 0) {
    return { ok: false, problem: { kind: "hidden", count: hidden.count, text, fileName } };
  }
  return {
    ok: true,
    title: titleFromText(text) ?? titleFromFileName(fileName, locale),
    content: text,
    fileName,
  };
}

/** "Remove them and add the file" (A4): the same checks on the text without them. */
export function withoutHidden(problem: Extract<UploadProblem, { kind: "hidden" }>, locale: string) {
  return prepareUpload(
    withoutHiddenCharacters(problem.text, { multiline: true }),
    problem.fileName,
    locale,
  );
}

export async function readUpload(files: readonly File[], locale: string): Promise<UploadRead> {
  if (files.length > 1) return { ok: false, problem: { kind: "several" } };
  const file = files[0];
  if (file === undefined) return { ok: false, problem: { kind: "unreadable" } };
  if (!EXTENSION.test(file.name)) return { ok: false, problem: { kind: "type" } };
  if (file.size === 0) return { ok: false, problem: { kind: "empty" } };
  if (file.size > LIMITS.documentBytes + BOM_BYTES) return { ok: false, problem: { kind: "size" } };
  let bytes: ArrayBuffer;
  try {
    // A folder, or a file that went away since it was chosen, fails here.
    bytes = await file.arrayBuffer();
  } catch {
    return { ok: false, problem: { kind: "unreadable" } };
  }
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return { ok: false, problem: { kind: "encoding" } };
  }
  return prepareUpload(text, file.name, locale);
}

/** GOV.UK's patterns (D12, A4, A7). */
export function uploadMessage(problem: UploadProblem): string {
  switch (problem.kind) {
    case "several":
      return "You can only select 1 file at a time";
    case "type":
      return "The selected file must be a Markdown or text file";
    case "empty":
      return "The selected file is empty";
    case "size":
      return "The selected file must be 20 KB or less";
    case "encoding":
      return "The selected file must be UTF-8 text";
    case "unreadable":
      return "The selected file could not be uploaded – try again";
    case "hidden":
      return `The selected file contains ${hiddenText(problem.count)}`;
  }
}

/** D12's sentence at the limit (A8). */
export const LIMIT_SENTENCE = `You've added ${LIMITS.documentsPerSandbox} documents, the most for this demo. Delete one of yours to add another.`;
