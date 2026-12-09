import registry from "virtual:orvix-brands";
import type { SlotOffer } from "@orvix-ai-crm/contracts";
import {
  AmbientLight,
  type BookingFlow,
  BrandScope,
  ChatPanel,
  type ChatPanelProps,
  type ContactDraft,
  defaultListingId,
  Logo,
  NewConversationButton,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SidePanel,
  searchedListings,
} from "@orvix-ai-crm/ui";
import { useEffect, useRef, useState } from "react";
import { catalogCardView } from "../../chat/format";
import { brandByKey } from "../../shell/brands";
import { useMediaQuery } from "../../shell/hooks";
import * as fx from "./fixtures";
import { CHAT_HOSTS, CHAT_STATES, type ChatHost, type ChatState, chatState } from "./states";

/**
 * `/__preview/chat/<state>` (1.8a; preview builds only): every chat state from the registry in
 * either host. `?host=hero` is the landing slot's frame; `?host=drawer` is the workspace's paired
 * drawer (a bottom sheet under 768 px). `?variant=` picks a variant, `?dir=rtl` mirrors the scope.
 * Light local interactions (pick a time, Book, Not now, Undo, send, new conversation) let the
 * review click through the booking flow; 1.8b wires the real state machine and MSW agent.
 */

const VERTICAL = "real-estate";
const formatCard = (card: Parameters<typeof catalogCardView>[0]) =>
  catalogCardView(card, fx.cardSpec);

export function ChatPreview({ id }: { id: string | null }) {
  const state = id ? chatState(id) : undefined;
  if (!state) return <ChatIndex unknown={id} />;
  const params = new URLSearchParams(location.search);
  const host: ChatHost = params.get("host") === "drawer" ? "drawer" : "hero";
  const variant = params.get("variant");
  const dir = params.get("dir") === "rtl" ? "rtl" : undefined;
  return (
    <StatePage
      key={`${state.id}-${host}-${variant}`}
      state={state}
      host={host}
      variant={variant}
      dir={dir}
    />
  );
}

function StatePage({
  state,
  host,
  variant,
  dir,
}: {
  state: ChatState;
  host: ChatHost;
  variant: string | null;
  dir: "rtl" | undefined;
}) {
  const view = state.build(variant);
  const [messages, setMessages] = useState(view.messages);
  const [flows, setFlows] = useState<Record<string, BookingFlow>>(view.flows ?? {});
  const extraOffers: SlotOffer[] = view.extraOffers ?? [];
  const timers = useRef<number[]>([]);
  useEffect(
    () => () => {
      for (const t of timers.current) clearTimeout(t);
    },
    [],
  );

  useEffect(() => {
    document.title = `${state.title} (${host}) · Chat states · preview`;
    if (view.open === "source") {
      document
        .querySelector<HTMLElement>('[data-slot="citation-chip"]:not([data-pending])')
        ?.click();
    }
  }, [state.title, host, view.open]);

  const later = (ms: number, run: () => void) => {
    timers.current.push(window.setTimeout(run, ms));
  };
  const setFlow = (callId: string, flow: BookingFlow) =>
    setFlows((all) => ({ ...all, [callId]: flow }));
  const message = messages.find((m) =>
    m.parts.some((p) => "toolCallId" in p && p.toolCallId === fx.AVAILABILITY_CALL),
  );

  const panel: ChatPanelProps = {
    host,
    brandName: fx.brandName,
    disclosure: fx.disclosure,
    intro: fx.intro,
    suggestions: fx.suggestions,
    composerLabel: fx.composerLabel,
    placeholder: fx.placeholder,
    draft: view.draft,
    notice: view.notice ?? null,
    replay: view.replay ?? null,
    messages,
    status: view.status,
    flows,
    extraOffers,
    locale: fx.locale,
    terms: fx.terms,
    formatCard,
    onSend: (text) => setMessages((all) => [...all, fx.user(text)]),
    onSuggestion: (text) => setMessages((all) => [...all, fx.user(text)]),
    onNewConversation: () => {
      setMessages([]);
      setFlows({});
    },
    onPickSlot: (callId, slot) => {
      const previous = flows[callId];
      setFlow(callId, {
        phase: "pending",
        slotToken: slot.slotToken,
        contact: previous && "contact" in previous ? previous.contact : fx.contact,
        contactMode: previous && "contactMode" in previous ? previous.contactMode : "edit",
        listingId: message ? defaultListingId(message, searchedListings(messages)) : null,
      });
    },
    onApprove: (callId, contact: ContactDraft) => {
      const flow = flows[callId];
      if (flow?.phase !== "pending") return;
      setFlow(callId, { ...flow, phase: "busy", contact });
      const slot = [...fx.slots, ...extraOffers].find((s) => s.slotToken === flow.slotToken);
      later(1200, () => {
        if (!slot) return;
        const booking = { ...fx.booking, start: slot.start, end: slot.end, label: slot.label };
        setFlow(callId, { phase: "booked", booking, email: contact.email, undoSecondsLeft: 10 });
        for (let s = 9; s >= 0; s--) {
          later((10 - s) * 1000, () =>
            setFlows((all) => {
              const current = all[callId];
              return current?.phase === "booked"
                ? { ...all, [callId]: { ...current, undoSecondsLeft: s === 0 ? null : s } }
                : all;
            }),
          );
        }
      });
    },
    onDecline: (callId) => setFlow(callId, { phase: "declined" }),
    onUndo: (callId) => {
      const flow = flows[callId];
      if (flow?.phase === "booked") setFlow(callId, { phase: "undone", booking: flow.booking });
    },
  };

  return (
    <div data-orvix-preview="" className="relative isolate min-h-dvh bg-canvas text-foreground">
      <AmbientLight aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10" />
      <PreviewBar state={state} host={host} variant={variant} />
      <main data-view="" className="mx-auto w-full max-w-[90rem] px-3 pt-4 pb-12 sm:px-6">
        {host === "hero" ? (
          <HeroHost panel={panel} dir={dir} />
        ) : (
          <DrawerHost panel={panel} dir={dir} />
        )}
      </main>
    </div>
  );
}

function HeroHost({ panel, dir }: { panel: ChatPanelProps; dir: "rtl" | undefined }) {
  const brand = brandByKey(registry, VERTICAL);
  return (
    <BrandScope preset={VERTICAL} dir={dir} className="mx-auto grid w-full max-w-[35rem]">
      <ChatPanel
        {...panel}
        brandTile={brand ? <Logo brand={brand.logo} variant="tile" size={28} /> : null}
      />
    </BrandScope>
  );
}

function DrawerHost({ panel, dir }: { panel: ChatPanelProps; dir: "rtl" | undefined }) {
  const wide = useMediaQuery("(min-width: 768px)");
  const footer = (
    <p className="m-0 text-center text-caption text-muted-foreground">
      Bookings always wait for your approval.
    </p>
  );
  const header = <span aria-hidden="true" className="assistant-orb size-8" />;
  const newButton =
    panel.messages.length > 0 && panel.onNewConversation ? (
      <NewConversationButton onClick={panel.onNewConversation} />
    ) : null;
  if (!wide) {
    return (
      <BrandScope preset={VERTICAL} dir={dir}>
        <PlaceholderBoard />
        <Sheet open onOpenChange={() => {}}>
          <SheetContent
            side="bottom"
            closeLabel="Close the assistant"
            className="h-[85dvh] gap-0 overflow-hidden p-0"
          >
            <SheetHeader className="flex items-center gap-2.5 border-hairline border-b ps-4 pe-14 pt-3.5 pb-3">
              <span aria-hidden="true" className="assistant-orb size-8" />
              <div className="grid flex-1 gap-0.5">
                <SheetTitle>Assistant</SheetTitle>
                <SheetDescription>{panel.brandName} · Demo</SheetDescription>
              </div>
              {newButton}
            </SheetHeader>
            <ChatPanel {...panel} demo={false} footer={footer} className="min-h-0 flex-1" />
          </SheetContent>
        </Sheet>
      </BrandScope>
    );
  }
  return (
    <BrandScope preset={VERTICAL} dir={dir} className="flex items-start">
      <SidePanel
        open
        onOpenChange={() => {}}
        side="start"
        width={384}
        title="Assistant"
        description={`${panel.brandName} · Demo`}
        icon={header}
        closeLabel="Close the assistant"
        footer={footer}
        headerActions={newButton}
        bodyClassName="gap-0 overflow-hidden p-0"
        className="h-[min(50rem,calc(100dvh-11rem))]"
      >
        <ChatPanel {...panel} demo={false} />
      </SidePanel>
      <PlaceholderBoard />
    </BrandScope>
  );
}

/** Stand-in for the page beside the drawer (the pipeline arrives in 1.9). */
function PlaceholderBoard() {
  return (
    <div aria-hidden="true" className="grid min-w-0 flex-1 gap-3 p-1">
      <div className="skeleton h-9 w-56 rounded-control" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {["a", "b", "c", "d"].map((k) => (
          <div key={k} className="card grid content-start gap-2 p-3">
            <div className="skeleton h-4 w-24 rounded-control" />
            <div className="skeleton h-20 rounded-control" />
            <div className="skeleton h-20 rounded-control" />
          </div>
        ))}
      </div>
    </div>
  );
}

function PreviewBar({
  state,
  host,
  variant,
}: {
  state: ChatState;
  host: ChatHost;
  variant: string | null;
}) {
  const index = CHAT_STATES.indexOf(state);
  const prev = CHAT_STATES[index - 1];
  const next = CHAT_STATES[index + 1];
  const href = (id: string, h: ChatHost = host, v: string | null = null) =>
    `/__preview/chat/${id}?host=${h}${v ? `&variant=${v}` : ""}`;
  const link = "inline-flex min-h-6 items-center text-link underline-offset-4 hover:underline";
  return (
    <header className="mx-auto grid w-full max-w-[90rem] gap-2 px-3 pt-5 sm:px-6">
      <p className="eyebrow m-0 text-link">
        <a href="/__preview/chat" className={link}>
          Chat states (1.8a)
        </a>{" "}
        · {index + 1} of {CHAT_STATES.length} · sample data at a fixed date, not live output
      </p>
      <h1 className="display m-0 text-page-title">{state.title}</h1>
      <p className="m-0 max-w-[70ch] text-muted-foreground text-small">{state.description}</p>
      <nav
        aria-label="Preview options"
        className="flex flex-wrap items-center gap-x-4 gap-y-1 text-small"
      >
        {CHAT_HOSTS.map((h) => (
          <a
            key={h}
            href={href(state.id, h, variant)}
            aria-current={h === host ? "page" : undefined}
            className={
              h === host ? "inline-flex min-h-6 items-center font-[650] text-foreground" : link
            }
          >
            {h === "hero" ? "Hero slot" : "Drawer"}
          </a>
        ))}
        {state.variants?.map((v) => (
          <a
            key={v.id}
            href={href(state.id, host, variant === v.id ? null : v.id)}
            className={link}
          >
            {variant === v.id ? `Back from: ${v.title}` : `Variant: ${v.title}`}
          </a>
        ))}
        {prev ? (
          <a href={href(prev.id)} className={link}>
            Previous: {prev.title}
          </a>
        ) : null}
        {next ? (
          <a href={href(next.id)} className={link}>
            Next: {next.title}
          </a>
        ) : null}
      </nav>
    </header>
  );
}

function ChatIndex({ unknown }: { unknown: string | null | undefined }) {
  return (
    <main data-orvix-preview="" className="mx-auto grid max-w-[60ch] gap-4 px-6 py-16">
      <h1 className="display text-page-title">Chat states (1.8a)</h1>
      {unknown ? <p className="text-danger-text">No state called “{unknown}”.</p> : null}
      <p className="text-muted-foreground">
        {CHAT_STATES.length} states, each in the hero slot and the workspace drawer. Sample data
        from the demo seed at a fixed date; never live output.
      </p>
      <ol className="grid gap-2 ps-5">
        {CHAT_STATES.map((s) => (
          <li key={s.id}>
            <span className="font-[600]">{s.title}</span>{" "}
            {CHAT_HOSTS.map((h) => (
              <a
                key={h}
                href={`/__preview/chat/${s.id}?host=${h}`}
                className="ms-2 text-link underline-offset-4 hover:underline"
              >
                {h}
              </a>
            ))}
            {s.variants?.map((v) => (
              <a
                key={v.id}
                href={`/__preview/chat/${s.id}?host=hero&variant=${v.id}`}
                className="ms-2 text-link underline-offset-4 hover:underline"
              >
                {v.title.toLocaleLowerCase()}
              </a>
            ))}
          </li>
        ))}
      </ol>
    </main>
  );
}
