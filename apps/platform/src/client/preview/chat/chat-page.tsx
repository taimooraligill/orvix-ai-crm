import type { SlotOffer } from "@orvix-ai-crm/contracts";
import {
  type BookingFlow,
  BrandScope,
  ChatPanel,
  type ChatPanelProps,
  type ComposerHandle,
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
import type { OrvixBrand } from "../../shell/brand-types";
import { ASSISTANT_WIDTH, HERO_GRID, PUBLIC_COLUMN, WORKSPACE_STICKY } from "../../shell/frame";
import { MEDIA, useMediaQuery } from "../../shell/hooks";
import { bookingContact, demoNotice } from "../../shell/site";
import { waitFor } from "../actions";
import type { Look } from "../gallery";
import { during } from "../ready";
import {
  previewBrand,
  StateCanvas,
  type StateProps,
  VERTICAL,
  WorkspaceColumn,
} from "../state-page";
import * as fx from "./fixtures";
import type { ChatState } from "./states";

/**
 * A chat state in either host: the landing page's hero, or the workspace's assistant (beside the
 * page from 1280 px, a sheet below that). Light local interactions (pick a time, Book, Not now, Undo,
 * send, new conversation) let the review click through the booking flow.
 */

const formatCard = (card: Parameters<typeof catalogCardView>[0]) =>
  catalogCardView(card, fx.cardSpec);

/** The booking forms of a state, with the details this site's form opens with. */
const withContact = (
  flows: Record<string, BookingFlow>,
  contact: ContactDraft,
): Record<string, BookingFlow> =>
  Object.fromEntries(
    Object.entries(flows).map(([id, flow]) => [
      id,
      "contact" in flow ? { ...flow, contact } : flow,
    ]),
  );

export function ChatPreview({
  state,
  site,
  ...page
}: StateProps & { state: Pick<ChatState, "build">; site?: "business" }) {
  const { host } = page.look;
  const [brand] = useState(() => previewBrand(site));
  const [view] = useState(() => state.build(page.look.variant));
  const [messages, setMessages] = useState(view.messages);
  const [flows, setFlows] = useState<Record<string, BookingFlow>>(() =>
    withContact(view.flows ?? {}, bookingContact(brand)),
  );
  const extraOffers: SlotOffer[] = view.extraOffers ?? [];
  const timers = useRef<number[]>([]);
  useEffect(
    () => () => {
      for (const t of timers.current) clearTimeout(t);
    },
    [],
  );

  useEffect(() => {
    if (view.open !== "source") return;
    void during(
      waitFor('[data-slot="citation-chip"]:not([data-pending])').then((chip) => chip.click()),
    );
  }, [view.open]);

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
    demoNotice: demoNotice(brand, "chat"),
    contactNotice: demoNotice(brand, "booking"),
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
        contact: previous && "contact" in previous ? previous.contact : bookingContact(brand),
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
    <StateCanvas {...page}>
      {host === "hero" ? (
        <HeroHost title={page.entry.title} panel={panel} brand={brand} look={page.look} />
      ) : (
        <DrawerHost title={page.entry.title} panel={panel} look={page.look} />
      )}
    </StateCanvas>
  );
}

/** The widget where the landing page's hero has it. */
function HeroHost({
  title,
  panel,
  brand,
  look,
}: {
  title: string;
  panel: ChatPanelProps;
  brand: OrvixBrand;
  look: Look;
}) {
  return (
    <main data-view="" dir={look.dir} className={PUBLIC_COLUMN}>
      <h1 className="sr-only">{title}</h1>
      <div className={HERO_GRID}>
        <div aria-hidden="true" className="max-lg:hidden" />
        <BrandScope preset={VERTICAL} dir={look.dir} className="grid min-w-0">
          <ChatPanel {...panel} brandTile={<Logo brand={brand.logo} variant="tile" size={28} />} />
        </BrandScope>
      </div>
    </main>
  );
}

function DrawerHost({ title, panel, look }: { title: string; panel: ChatPanelProps; look: Look }) {
  const desktop = useMediaQuery(MEDIA.desktop);
  const phone = !useMediaQuery(MEDIA.rail);
  const composer = useRef<ComposerHandle>(null);
  const footer = (
    <p className="m-0 text-center text-caption text-muted-foreground">
      Bookings always wait for your approval.
    </p>
  );
  const orb = <span aria-hidden="true" className="assistant-orb size-8" />;
  const newButton =
    panel.messages.length > 0 && panel.onNewConversation ? (
      <NewConversationButton onClick={panel.onNewConversation} />
    ) : null;
  if (desktop) {
    return (
      <WorkspaceColumn
        look={look}
        panel={
          <SidePanel
            open
            onOpenChange={() => {}}
            side="start"
            width={ASSISTANT_WIDTH}
            title="Assistant"
            description={`${panel.brandName} · Demo`}
            icon={orb}
            closeLabel="Close the assistant"
            footer={footer}
            headerActions={newButton}
            bodyClassName="gap-0 overflow-hidden p-0"
            className={WORKSPACE_STICKY}
          >
            <ChatPanel {...panel} demo={false} />
          </SidePanel>
        }
      >
        <h1 className="sr-only">{title}</h1>
        <PlaceholderBoard />
      </WorkspaceColumn>
    );
  }
  return (
    <WorkspaceColumn look={look}>
      <h1 className="sr-only">{title}</h1>
      <PlaceholderBoard />
      <Sheet open onOpenChange={() => {}}>
        <SheetContent
          side={phone ? "bottom" : "end"}
          closeLabel="Close the assistant"
          initialFocus={phone ? () => composer.current?.element ?? true : undefined}
          className={`gap-0 overflow-hidden p-0 ${phone ? "h-[85dvh]" : ""}`}
        >
          <SheetHeader className="flex items-center gap-2.5 border-hairline border-b ps-4 pe-14 pt-3.5 pb-3">
            {orb}
            <div className="grid min-w-0 flex-1 gap-0.5">
              <SheetTitle>Assistant</SheetTitle>
              <SheetDescription>{panel.brandName} · Demo</SheetDescription>
            </div>
            {newButton}
          </SheetHeader>
          <ChatPanel
            {...panel}
            demo={false}
            composerHandle={composer}
            footer={footer}
            className="min-h-0 flex-1"
          />
        </SheetContent>
      </Sheet>
    </WorkspaceColumn>
  );
}

/** Stand-in for the page beside the assistant. */
function PlaceholderBoard() {
  return (
    <div aria-hidden="true" className="grid min-w-0 flex-1 gap-3">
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
