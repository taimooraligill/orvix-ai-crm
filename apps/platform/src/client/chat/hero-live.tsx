import { type CardFormatter, ChatLog, ChatNotice } from "@orvix-ai-crm/ui";
import type { CardSpec } from "./card-spec";
import type { Conversation } from "./conversation";
import type { ChatCopy } from "./copy";
import { catalogCardView } from "./format";
import { composerState, conversationFor, useConversation } from "./live";

/**
 * The landing hero's chat (ADR-0018 D5, U6): loaded on intent (a pointer over the widget, focus,
 * a chip), never on first load. The hero keeps its frame and its uncontrolled composer; this chunk
 * supplies what goes inside them: the conversation's log and the notice above the composer.
 */

export { composerState, conversationFor };

export function HeroLog({
  conversation,
  copy,
  cardSpec,
  onSend,
}: {
  conversation: Conversation;
  copy: ChatCopy;
  cardSpec: CardSpec;
  onSend: (text: string) => void;
}) {
  const snapshot = useConversation(conversation);
  const formatCard: CardFormatter = (card) => catalogCardView(card, cardSpec);
  return (
    <ChatLog
      host="hero"
      messages={snapshot.messages}
      status={snapshot.status}
      flows={snapshot.flows}
      extraOffers={snapshot.extraOffers}
      // The toolbar's Replay badge (its place reserved) labels the answers; a label line would
      // be inserted above the conversation when the first answer lands and shift it (CLS 0, D5).
      replay={snapshot.replay ? { ...snapshot.replay, label: null } : null}
      disclosure={copy.disclosure}
      intro={copy.intro}
      suggestions={copy.suggestions}
      locale={copy.locale}
      terms={copy.terms}
      formatCard={formatCard}
      contactNotice={copy.contactNotice}
      onPickSlot={(id, slot) => conversation.pickSlot(id, slot)}
      onApprove={(id, contact) => conversation.approve(id, contact)}
      onDecline={(id) => conversation.decline(id)}
      onUndo={(id) => void conversation.undo(id)}
      onRetry={() => conversation.retry()}
      onSuggestion={onSend}
    />
  );
}

export function HeroNotice({ conversation }: { conversation: Conversation }) {
  const snapshot = useConversation(conversation);
  return (
    <ChatNotice
      notice={snapshot.notice}
      onRetry={() => conversation.retry()}
      onNewConversation={() => conversation.newConversation()}
    />
  );
}
