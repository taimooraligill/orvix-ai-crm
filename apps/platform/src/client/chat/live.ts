import { LIMITS } from "@orvix-ai-crm/contracts/values";
import { type ComposerNotice, noticeReason } from "@orvix-ai-crm/ui";
import { useSyncExternalStore } from "react";
import { localWrites } from "../realtime/local-writes";
import { Conversation, type ConversationSnapshot } from "./conversation";
import type { ChatCopy } from "./copy";

/**
 * The browser's conversations (ADR-0018 1.8b): one per host, kept at module level, so the
 * workspace drawer keeps its conversation across pages, panel toggles and sheet remounts, and the
 * hero keeps its own. Loaded only with the chat chunk (U6).
 */

/**
 * The human check before a conversation's first live turn (C2.5). 1.8 loads no Cloudflare script
 * (ADR-0018 U5): in dev and preview builds the mock asks for it only under `?chat=turnstile`, and
 * this stand-in passes after a moment. 3.8 replaces it with Turnstile (`interaction-only`).
 */
function previewHumanCheck(signal: AbortSignal): Promise<string | null> {
  return new Promise((resolve) => {
    const timer = window.setTimeout(() => resolve("preview-human-check"), 1200);
    signal.addEventListener("abort", () => {
      window.clearTimeout(timer);
      resolve(null);
    });
  });
}

const conversations = new Map<string, Conversation>();

export function conversationFor(
  host: "hero" | "workspace",
  { replayLabel, contact }: Pick<ChatCopy, "replayLabel" | "contact">,
): Conversation {
  let conversation = conversations.get(host);
  if (conversation === undefined) {
    conversation = new Conversation({
      fetch: (input, init) => fetch(input, init),
      uuid: () => crypto.randomUUID(),
      setInterval: (run, ms) => window.setInterval(run, ms),
      clearInterval: (handle) => window.clearInterval(handle as number | undefined),
      isOnline: () => navigator.onLine !== false,
      humanCheck: previewHumanCheck,
      replayLabel,
      contact,
      turnLimit: LIMITS.turnsPerConversation,
      // The workspace's bookings are this tab's writes: their realtime events don't toast again.
      ...(host === "workspace" ? { writes: localWrites } : {}),
    });
    conversations.set(host, conversation);
  }
  return conversation;
}

export function useConversation(conversation: Conversation): ConversationSnapshot {
  return useSyncExternalStore(conversation.subscribe, conversation.getSnapshot);
}

/** What the composer needs from a snapshot: Stop while answering, and why sending waits. */
export function composerState(snapshot: ConversationSnapshot): {
  streaming: boolean;
  blocked: { reason: string; typing: boolean } | null;
} {
  const notice: ComposerNotice | null = snapshot.notice;
  return {
    streaming: snapshot.status === "submitted" || snapshot.status === "streaming",
    blocked: notice ? noticeReason(notice) : null,
  };
}
