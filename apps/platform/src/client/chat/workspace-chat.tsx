import {
  type CardFormatter,
  ChatPanel,
  type ComposerHandle,
  NewConversationButton,
  useToast,
} from "@orvix-ai-crm/ui";
import { type ReactNode, type Ref, useEffect, useImperativeHandle, useMemo, useRef } from "react";
import type { OrvixBrand } from "../shell/brand-types";
import { chatCopy } from "./copy";
import { catalogCardView } from "./format";
import { conversationFor, useConversation } from "./live";

/**
 * The workspace's assistant (ADR-0018 D1, D7; design-system §11): the chat in the paired drawer
 * (384 px from 1280 px) or a sheet (end on tablets, bottom on phones). One conversation for the
 * whole workspace, kept outside React (`live.ts`), so it survives page changes, closing the panel
 * and a sheet's remount; the composer's draft is kept too. A confirmed booking also raises a toast
 * with Undo (the landing shows none). Loaded when the assistant first opens, or when idle.
 */

export interface AssistantChatProps {
  brand: OrvixBrand;
  footer?: ReactNode;
  /** The phone sheet opens on the composer (1.8a gate). */
  composerHandle?: Ref<ComposerHandle>;
  /** Focus the composer once loaded (a sheet that opened before this chunk arrived). */
  focusComposer?: boolean;
}

function useWorkspaceConversation(brand: OrvixBrand) {
  const copy = useMemo(() => chatCopy(brand), [brand]);
  return { copy, conversation: conversationFor("workspace", copy) };
}

export default function AssistantChat({
  brand,
  footer,
  composerHandle,
  focusComposer = false,
}: AssistantChatProps) {
  const { copy, conversation } = useWorkspaceConversation(brand);
  const snapshot = useConversation(conversation);
  const toast = useToast();
  const composer = useRef<ComposerHandle>(null);
  useImperativeHandle(composerHandle, () => ({
    focus: () => composer.current?.focus(),
    setDraft: (text: string) => composer.current?.setDraft(text),
    get element() {
      return composer.current?.element ?? null;
    },
  }));

  useEffect(
    () =>
      conversation.on((event) => {
        const noun = copy.terms.booking;
        if (event.type === "booked") {
          toast.add({
            title: `${noun} booked`,
            description: `${event.booking.label} · Reference ${event.booking.refCode}`,
            type: "success",
            actionProps: { children: "Undo", onClick: event.undo },
          });
        } else {
          toast.add({
            title: `${noun} cancelled`,
            description: `Reference ${event.booking.refCode} is cancelled.`,
          });
        }
      }),
    [conversation, copy, toast],
  );

  const restore = snapshot.restore;
  useEffect(() => {
    if (restore) composer.current?.setDraft(restore.text);
  }, [restore]);

  useEffect(() => {
    if (!focusComposer) return;
    const active = document.activeElement;
    if (!(active instanceof HTMLTextAreaElement || active instanceof HTMLInputElement)) {
      composer.current?.focus();
    }
  }, [focusComposer]);

  const cardSpec = brand.chat?.cardSpec ?? { locale: brand.locale, fields: [] };
  const formatCard: CardFormatter = (card) => catalogCardView(card, cardSpec);

  return (
    <ChatPanel
      host="drawer"
      demo={false}
      brandName={copy.brandName}
      replay={snapshot.replay}
      disclosure={copy.disclosure}
      intro={copy.intro}
      suggestions={__ORVIX_CHAT_COMPOSER__ ? copy.suggestions : []}
      composer={__ORVIX_CHAT_COMPOSER__}
      composerLabel={copy.composerLabel}
      placeholder={copy.placeholder}
      composerHandle={composer}
      draft={conversation.draft}
      demoNotice={copy.composerNotice}
      contactNotice={copy.contactNotice}
      notice={snapshot.notice}
      messages={snapshot.messages}
      status={snapshot.status}
      flows={snapshot.flows}
      extraOffers={snapshot.extraOffers}
      locale={copy.locale}
      terms={copy.terms}
      formatCard={formatCard}
      footer={footer}
      onSend={(text) => {
        if (!conversation.send(text)) composer.current?.setDraft(text);
      }}
      onStop={() => conversation.stop()}
      onRetry={() => conversation.retry()}
      onDraftChange={(text) => conversation.setDraft(text)}
      onSuggestion={(text) => conversation.send(text)}
      onNewConversation={() => conversation.newConversation()}
      onPickSlot={(id, slot) => conversation.pickSlot(id, slot)}
      onApprove={(id, contact) => conversation.approve(id, contact)}
      onDecline={(id) => conversation.decline(id)}
      onUndo={(id) => void conversation.undo(id)}
      className="min-h-0 flex-1"
    />
  );
}

/** "New conversation" for the panel's or sheet's header, once the conversation has started. */
export function NewConversationAction({ brand }: { brand: OrvixBrand }) {
  const { conversation } = useWorkspaceConversation(brand);
  const snapshot = useConversation(conversation);
  return snapshot.messages.length > 0 ? (
    <NewConversationButton onClick={() => conversation.newConversation()} />
  ) : null;
}
