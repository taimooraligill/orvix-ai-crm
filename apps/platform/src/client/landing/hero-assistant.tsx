import registry from "virtual:orvix-brands";
import {
  BrandScope,
  Button,
  ChatFrame,
  Composer,
  type ComposerHandle,
  Logo,
  NewConversationButton,
  Segmented,
} from "@orvix-ai-crm/ui";
import ArrowLeft from "lucide-react/icons/arrow-left";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { chatCopy } from "../chat/copy";
import { brandByKey } from "../shell/brands";
import { SampleConversations } from "./assistant-preview";
import type { LandingShowcase } from "./types";

/**
 * The hero's assistant (`#assistant-slot`; ADR-0017 "Revision 1.7", ADR-0018 D4, D5, U6). On
 * first load it is only the frame: a fixed height per breakpoint (so hydration, the first send and
 * streaming never move the page), the sample conversations with their switcher, and an
 * uncontrolled composer that keeps whatever the visitor types before hydration or before the chat
 * code arrives. The chat chunk loads on intent (a pointer over the widget, focus inside it, a chip
 * click) and only fills the log and the notice slot, so the composer never remounts. After the
 * first send the visitor's conversation replaces the samples; "Back to samples" starts over.
 *
 * D4: `__ORVIX_CHAT_COMPOSER__` is true in dev and `ORVIX_PREVIEW=1` builds (the MSW agent) and
 * false in production until 3.6, which keeps 1.7's samples without a composer.
 */

type Live = typeof import("../chat/hero-live");

let loading: Promise<Live> | null = null;
function loadLive(): Promise<Live> {
  loading ??= import("../chat/hero-live").catch((error: unknown) => {
    loading = null;
    throw error;
  });
  return loading;
}

const noSubscribe = () => () => {};

export function HeroAssistant({ showcase }: { showcase: LandingShowcase }) {
  const brand = brandByKey(registry, showcase.key);
  const copy = useMemo(() => (brand ? chatCopy(brand) : null), [brand]);
  const [chosen, setChosen] = useState("0");
  const [mode, setMode] = useState<"samples" | "live">("samples");
  const [live, setLive] = useState<Live | null>(null);
  const composer = useRef<ComposerHandle>(null);
  const conversation = live && copy ? live.conversationFor("hero", copy) : null;
  const snapshot = useSyncExternalStore(
    conversation?.subscribe ?? noSubscribe,
    () => conversation?.getSnapshot() ?? null,
    () => null,
  );

  // Intent: load the chat while the visitor reaches for it (never on first load; U6).
  const intent = () => {
    if (__ORVIX_CHAT_COMPOSER__ && live === null) loadLive().then(setLive, () => undefined);
  };

  // A message the server refused comes back into the composer (rate limit, turn limit; U2).
  const restore = snapshot?.restore ?? null;
  useEffect(() => {
    if (restore) composer.current?.setDraft(restore.text);
  }, [restore]);

  const send = (text: string) => {
    if (copy === null) return;
    setMode("live");
    loadLive().then(
      (mod) => {
        setLive(mod);
        if (!mod.conversationFor("hero", copy).send(text)) {
          composer.current?.setDraft(text);
        }
      },
      () => composer.current?.setDraft(text),
    );
  };

  const backToSamples = () => {
    conversation?.newConversation();
    setMode("samples");
  };

  const showLive = mode === "live" && live !== null && conversation !== null;
  const state =
    showLive && snapshot ? live.composerState(snapshot) : { streaming: false, blocked: null };
  const turns = snapshot?.messages.filter((m) => m.role === "user").length ?? 0;
  const tile = brand ? <Logo brand={brand.logo} variant="tile" size={28} /> : null;

  return (
    <BrandScope
      preset={showcase.key}
      className="grid min-w-0 gap-3"
      onPointerEnter={intent}
      onFocus={intent}
      onClick={intent}
    >
      <div className="flex h-11 min-w-0 items-center">
        {mode === "live" ? (
          <Button variant="ghost" size="sm" onClick={backToSamples}>
            <ArrowLeft aria-hidden="true" className="rtl:-scale-x-100" />
            Back to samples
          </Button>
        ) : showcase.scenarios.length > 1 ? (
          <Segmented
            label="Sample conversations"
            size="sm"
            value={chosen}
            onValueChange={setChosen}
            options={showcase.scenarios.map((s, i) => ({ value: String(i), label: s.label }))}
            // On a narrow phone the three fit with less room beside their words; larger text scrolls (1.14a).
            className="max-w-full overflow-x-auto [scrollbar-width:none] max-[430px]:[&>[role=radio]]:px-1.5"
          />
        ) : null}
      </div>
      <ChatFrame
        id="assistant-slot"
        host="hero"
        // The first message swaps the samples for the conversation. The browser must not hold on to a
        // line in here and scroll the page to where it went (1.14a).
        className="[overflow-anchor:none]"
        brandName={showcase.name}
        brandTile={tile}
        replay={mode === "samples" || snapshot?.replay ? {} : null}
        actions={
          // Kept in place (hidden) until the conversation starts, so its arrival moves nothing.
          __ORVIX_CHAT_COMPOSER__ ? (
            <span className={showLive && turns > 0 ? "flex" : "flex invisible"}>
              <NewConversationButton onClick={() => conversation?.newConversation()} />
            </span>
          ) : null
        }
        follow={mode === "live"}
        followKey={mode === "live" ? turns : `samples-${chosen}`}
        bottom={
          __ORVIX_CHAT_COMPOSER__ && copy ? (
            <div className="grid gap-2 px-3 pt-2 pb-3">
              {showLive ? <live.HeroNotice conversation={conversation} /> : null}
              <Composer
                handle={composer}
                label={copy.composerLabel}
                placeholder={copy.placeholder}
                demoNotice={copy.composerNotice}
                streaming={state.streaming}
                blocked={state.blocked}
                onSend={send}
                onStop={() => conversation?.stop()}
                onDraftChange={(text) => conversation?.setDraft(text)}
              />
            </div>
          ) : null
        }
      >
        {showLive && copy && brand?.chat ? (
          <live.HeroLog
            conversation={conversation}
            copy={copy}
            cardSpec={brand.chat.cardSpec}
            onSend={send}
          />
        ) : (
          <SampleConversations showcase={showcase} chosen={chosen} />
        )}
      </ChatFrame>
    </BrandScope>
  );
}
