import { contrastRatio } from "@orvix-ai-crm/core";
import { type ReactNode, useState } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { ApprovalCard } from "../chat/approval-card";
import { Composer, type ComposerHandle } from "../chat/composer";
import { ChatFrame } from "../chat/frame";
import { ChatPanel, type ChatPanelProps } from "../chat/panel";
import { PropertyCards } from "../chat/property-cards";
import type { BookingFlow, ChatMessage, ChatStatus } from "../chat/types";
import { verifyApproval } from "../chat/verify";
import { Dock, DockItem, DockList } from "../components/dock";
import { Segmented } from "../components/segmented";
import { SidePanel } from "../components/side-panel";
import { Tabs, TabsList, TabsTab } from "../components/tabs";
import { glowViolations } from "../lib/glow";
import {
  booking,
  bookingConversation,
  cards,
  chunkCitation,
  contact,
  formatCard,
  slots,
  terms,
  userMessage,
} from "../test/chat-samples";
import {
  cleanup,
  emulateTouch,
  hexOf,
  hitsCircle,
  html,
  installThemes,
  loadAppFont,
  nextFrame,
  PRESET_KEYS,
  render,
  resetPage,
  seriousAxe,
  style,
  token,
  until,
} from "../test/harness";

/**
 * The chat widget's display parts in a real browser (1.8a; ADR-0018): axe in every preset × mode,
 * keyboard, screen-reader announcements while streaming (U1), citation chips, the missing-photo
 * fallback (owner note), server-verified approval (D3), focus, motion, rings, targets, glow, RTL.
 */

beforeAll(installThemes);
beforeAll(loadAppFont);
beforeEach(() => resetPage());
afterEach(cleanup);

const noop = () => {};

/** Renders `view(state)` and exposes the setter, so a test can drive re-renders like a host would. */
const control: { set: (value: never) => void } = { set: noop };
function Controlled<T>({ initial, view }: { initial: T; view: (state: T) => ReactNode }) {
  const [state, setState] = useState(initial);
  control.set = setState as (value: never) => void;
  return <>{view(state)}</>;
}
const drive = <T,>(value: T) => (control.set as (value: T) => void)(value);

function Panel(props: Partial<ChatPanelProps> & { width?: number; height?: number }) {
  const { width = 400, height = 720, ...rest } = props;
  return (
    <div style={{ inlineSize: width, blockSize: height }} className="flex bg-canvas">
      <ChatPanel
        host="drawer"
        brandName="Sample Homes"
        disclosure="AI assistant. Answers come from our listings and policies."
        intro="Ask about listings or visits."
        suggestions={["Houses near the park", "Book a visit"]}
        composerLabel="Message the assistant"
        placeholder="Ask about listings…"
        messages={[]}
        status="ready"
        locale="en-US"
        terms={terms}
        formatCard={formatCard}
        onNewConversation={noop}
        {...rest}
      />
    </div>
  );
}

const pending = (phase: "pending" | "busy" = "pending"): Record<string, BookingFlow> => ({
  "call-slots": {
    phase,
    slotToken: slots[0]?.slotToken ?? "",
    contact,
    contactMode: "edit",
    listingId: cards[0]?.id ?? null,
  },
});

const streamingConversation = (text: string, state: "streaming" | "done"): ChatMessage[] => [
  userMessage("Do you have houses?"),
  {
    id: "a-stream",
    role: "assistant",
    parts: [
      { type: "text", text, state },
      ...(state === "done"
        ? [{ type: "data-citations" as const, data: { items: [chunkCitation("c1", "Booking")] } }]
        : []),
    ],
  },
];

describe("axe: 0 serious or critical issues", () => {
  for (const preset of PRESET_KEYS) {
    for (const mode of ["light", "dark"] as const) {
      it(`approval, cards, picker and a notice (${preset}, ${mode})`, async () => {
        resetPage(preset, mode);
        await render(
          <Panel
            messages={bookingConversation()}
            flows={pending()}
            notice={{ kind: "rate-limited", retryAfterSec: 42 }}
          />,
        );
        await until(() => document.querySelector('[data-slot="cover-fallback"]'));
        expect(await seriousAxe()).toEqual([]);
      });
      it(`booked, the replay banner and the human check (${preset}, ${mode})`, async () => {
        resetPage(preset, mode);
        await render(
          <Panel
            messages={bookingConversation()}
            flows={{
              "call-slots": { phase: "booked", booking, email: contact.email, undoSecondsLeft: 10 },
            }}
            replay={{ reason: "budget", label: null }}
            notice={{ kind: "turnstile", phase: "failed" }}
          />,
        );
        expect(await seriousAxe()).toEqual([]);
      });
    }
  }

  for (const [name, props] of [
    ["idle", {}],
    [
      "streaming",
      {
        messages: streamingConversation("Visits take 30 minutes [[c1]] and", "streaming"),
        status: "streaming" as ChatStatus,
      },
    ],
    [
      "offline",
      {
        messages: [{ ...userMessage("Hello"), unsent: true }],
        status: "error" as ChatStatus,
        notice: { kind: "offline" as const },
      },
    ],
    [
      "turn limit",
      { messages: bookingConversation(), notice: { kind: "turn-limit" as const, limit: 12 } },
    ],
    [
      "slot taken",
      {
        messages: bookingConversation(),
        flows: {
          "call-slots": {
            phase: "slot_taken" as const,
            alternatives: slots,
            contact,
            contactMode: "edit" as const,
            listingId: null,
          },
        },
      },
    ],
  ] as const) {
    for (const mode of ["light", "dark"] as const) {
      it(`${name} (pine, ${mode})`, async () => {
        resetPage("pine", mode);
        await render(<Panel {...props} />);
        expect(await seriousAxe()).toEqual([]);
      });
    }
  }
});

describe("composer (U2, U4)", () => {
  it("sends on Enter, adds a line on Shift+Enter, and never sends while composing", async () => {
    const onSend = vi.fn();
    const root = await render(<Composer label="Message" placeholder="Ask" onSend={onSend} />);
    const field = root.querySelector("textarea") as HTMLTextAreaElement;
    await userEvent.fill(field, "  hello  ");
    await userEvent.keyboard("{Enter}");
    expect(onSend).toHaveBeenCalledWith("hello");
    expect(field.value).toBe("");

    await userEvent.fill(field, "line one");
    await userEvent.keyboard("{Shift>}{Enter}{/Shift}");
    expect(onSend).toHaveBeenCalledTimes(1);
    expect(field.value).toContain("\n");

    field.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Enter",
        isComposing: true,
        bubbles: true,
        cancelable: true,
      }),
    );
    expect(onSend).toHaveBeenCalledTimes(1);
  });

  it("shows a counter near the 600-character cap and links it", async () => {
    const root = await render(<Composer label="Message" placeholder="Ask" />);
    const field = root.querySelector("textarea") as HTMLTextAreaElement;
    expect(field.maxLength).toBe(600);
    await userEvent.fill(field, "x".repeat(540));
    const counter = await until(() =>
      [...root.querySelectorAll("span")].find((s) => s.textContent === "540 / 600"),
    );
    expect(field.getAttribute("aria-describedby")).toContain(counter.id);
  });

  it("turns Send into Stop while streaming", async () => {
    const onStop = vi.fn();
    const root = await render(
      <Composer label="Message" placeholder="Ask" streaming onStop={onStop} />,
    );
    expect(root.querySelector('[data-slot="send"]')).toBeNull();
    await userEvent.click(root.querySelector('[data-slot="stop"]') as HTMLElement);
    expect(onStop).toHaveBeenCalledTimes(1);
  });

  it("blocks sending with a reason, keeping the draft editable when allowed", async () => {
    const onSend = vi.fn();
    const root = await render(
      <Composer
        label="Message"
        placeholder="Ask"
        defaultValue="draft"
        onSend={onSend}
        blocked={{ reason: "Paused for 42 seconds.", typing: true }}
      />,
    );
    const field = root.querySelector("textarea") as HTMLTextAreaElement;
    expect(field.disabled).toBe(false);
    expect((root.querySelector('[data-slot="send"]') as HTMLButtonElement).disabled).toBe(true);
    const reason = document.getElementById(field.getAttribute("aria-describedby") ?? "");
    expect(reason?.textContent).toBe("Paused for 42 seconds.");
    field.focus();
    await userEvent.keyboard("{Enter}");
    expect(onSend).not.toHaveBeenCalled();
    expect(field.value).toBe("draft");

    await cleanup();
    const locked = await render(
      <Composer
        label="Message"
        placeholder="Ask"
        blocked={{ reason: "Limit reached.", typing: false }}
      />,
    );
    expect((locked.querySelector("textarea") as HTMLTextAreaElement).disabled).toBe(true);
  });
});

describe("screen readers (U1)", () => {
  it("never puts message text in a live region", async () => {
    await render(<Panel messages={bookingConversation()} flows={pending()} />);
    const texts = document.querySelectorAll(
      '[data-slot="assistant-text"], [data-slot="visitor-message"]',
    );
    expect(texts.length).toBeGreaterThan(2);
    for (const el of texts) {
      expect(
        el.closest(
          '[aria-live]:not([aria-live="off"]), [role="log"], [role="status"], [role="alert"]',
        ),
      ).toBeNull();
    }
  });

  it("announces a streamed answer once, when it completes, and not the history", async () => {
    type View = { m: ChatMessage[]; s: ChatStatus };
    const set = (m: ChatMessage[], st: ChatStatus) => drive<View>({ m, s: st });
    await render(
      <Controlled<View>
        initial={{ m: bookingConversation(), s: "ready" }}
        view={(v) => <Panel messages={v.m} status={v.s} />}
      />,
    );
    const region = document.querySelector('[data-slot="chat-announcer"]') as HTMLElement;
    expect(region.getAttribute("role")).toBe("status");
    expect(region.textContent).toBe("");
    const changes: string[] = [];
    const observer = new MutationObserver(() => changes.push(region.textContent ?? ""));
    observer.observe(region, { childList: true, characterData: true, subtree: true });

    const history = bookingConversation();
    const words = "Visits take 30 minutes with an agent [[c1]].".split(/(?<= )/);
    let text = "";
    for (const word of words) {
      text += word;
      set([...history, ...streamingConversation(text, "streaming")], "streaming");
      await nextFrame();
      expect(
        document.querySelector('[data-slot="assistant-message"][aria-busy="true"]'),
      ).not.toBeNull();
    }
    expect(changes).toEqual([]);
    set([...history, ...streamingConversation(text, "done")], "ready");
    await nextFrame();
    await nextFrame();
    observer.disconnect();
    expect(changes.filter(Boolean)).toEqual([
      "Assistant: Visits take 30 minutes with an agent (source 1).",
    ]);
    expect(document.querySelector('[aria-busy="true"]')).toBeNull();
  });

  it("announces booking outcomes", async () => {
    const setFlows = (f: Record<string, BookingFlow>) => drive(f);
    await render(
      <Controlled<Record<string, BookingFlow>>
        initial={pending()}
        view={(flows) => <Panel messages={bookingConversation()} flows={flows} />}
      />,
    );
    setFlows({
      "call-slots": { phase: "booked", booking, email: contact.email, undoSecondsLeft: 10 },
    });
    await nextFrame();
    expect(document.querySelector('[data-slot="chat-announcer"]')?.textContent).toBe(
      "Visit booked. Reference SR-7K3M9Q.",
    );
  });
});

describe("citation chips", () => {
  const answer = (text: string, state: "streaming" | "done" = "done"): ChatMessage[] => [
    {
      id: "a-cite",
      role: "assistant",
      parts: [
        { type: "text", text, state },
        ...(state === "done"
          ? [
              {
                type: "data-citations" as const,
                data: { items: [chunkCitation("c1", "What to bring")] },
              },
            ]
          : []),
      ],
    },
  ];

  it("sit flush with the punctuation after them and on the line of the word before", async () => {
    const root = await render(
      <Panel
        width={260}
        messages={answer("Please bring a photo identification card to every visit [[c1]]. Thanks")}
      />,
    );
    const chip = root.querySelector('[data-slot="citation-chip"]') as HTMLElement;
    expect(style(chip).marginInlineEnd).toBe("0px");
    const glue = chip.parentElement as HTMLElement;
    expect(style(glue).whiteSpace).toBe("nowrap");
    const dot = glue.lastChild as Text;
    expect(dot.textContent).toBe(".");
    const range = document.createRange();
    range.setStart(dot, 0);
    range.setEnd(dot, 1);
    const gap = range.getBoundingClientRect().left - chip.getBoundingClientRect().right;
    expect(gap).toBeGreaterThanOrEqual(-0.5);
    expect(gap).toBeLessThanOrEqual(0.5);
    const word = document.createRange();
    word.selectNodeContents(glue.firstChild as Text);
    expect(
      Math.abs(word.getBoundingClientRect().bottom - chip.getBoundingClientRect().bottom),
    ).toBeLessThan(8);
  });

  it("open their source and return focus on Escape", async () => {
    const root = await render(<Panel messages={answer("Bring an ID [[c1]].")} />);
    const chip = root.querySelector('[data-slot="citation-chip"]') as HTMLElement;
    expect(chip.getAttribute("aria-label")).toBe("Source 1: How visits work");
    await userEvent.click(chip);
    const popup = await until(() => document.querySelector('[data-slot="popover-content"]'));
    expect(popup.textContent).toContain("How visits work › What to bring");
    await userEvent.keyboard("{Escape}");
    await until(() => !document.querySelector('[data-slot="popover-content"]'));
    expect(document.activeElement).toBe(chip);
  });

  it("show a plain number while streaming and drop an unresolved marker when done", async () => {
    const root = await render(
      <Panel messages={answer("Bring an ID [[c1]] and", "streaming")} status="streaming" />,
    );
    const chip = root.querySelector('[data-slot="citation-chip"]') as HTMLElement;
    expect(chip.tagName).toBe("SPAN");
    expect(chip.hasAttribute("data-pending")).toBe(true);
    await cleanup();
    const done: ChatMessage[] = [
      {
        id: "a",
        role: "assistant",
        parts: [{ type: "text", text: "Bring an ID [[c4]].", state: "done" }],
      },
    ];
    const after = await render(<Panel messages={done} />);
    expect(after.querySelector('[data-slot="citation-chip"]')).toBeNull();
  });

  it("render no links from Markdown", async () => {
    const root = await render(
      <Panel messages={answer("See [our site](https://evil.example/x) [[c1]].")} />,
    );
    const text = root.querySelector('[data-slot="assistant-text"]') as HTMLElement;
    expect(text.querySelector("a")).toBeNull();
    expect(text.textContent).toContain("our site");
    expect(text.textContent).not.toContain("evil.example");
  });
});

describe("property cards: the missing-photo fallback (PLAN 1.8 note)", () => {
  it("swaps in a same-size brand-tinted placeholder that keeps the alt text and the credit", async () => {
    const root = await render(
      <div style={{ inlineSize: 600 }}>
        <PropertyCards cards={cards.map(formatCard)} label="2 listings" />
      </div>,
    );
    const fallback = await until(
      () => root.querySelector('[data-slot="cover-fallback"]') as HTMLElement | null,
    );
    const [good, broken] = root.querySelectorAll('[data-slot="property-card"]');
    expect(good?.querySelector('[data-slot="cover-fallback"]')).toBeNull();
    expect(broken?.contains(fallback)).toBe(true);
    const alt = cards[1]?.coverImage?.alt ?? "";
    expect(fallback.getAttribute("role")).toBe("img");
    expect(fallback.getAttribute("aria-label")).toBe(alt);
    expect(fallback.textContent).toContain(alt);
    expect(style(fallback).backgroundColor).not.toBe(
      style(good?.querySelector("img")?.parentElement as Element).backgroundColor,
    );
    const credit = broken?.querySelector('[data-slot="photo-credit"]');
    expect(credit?.textContent).toBe("Photo by Alex Doe on Example Photos");
    expect(credit?.querySelectorAll("a[href^='https://']").length).toBe(2);
    const goodCover = good?.querySelector("img")?.getBoundingClientRect();
    const box = fallback.getBoundingClientRect();
    expect(Math.abs((goodCover?.height ?? 0) - box.height)).toBeLessThan(1);
    expect(Math.abs((goodCover?.width ?? 0) - box.width)).toBeLessThan(1);
  });
});

describe("approval card (D3)", () => {
  it("disables Approve for a slot the server never offered, or an unknown listing", async () => {
    const forged: ChatMessage = {
      id: "a-book",
      role: "assistant",
      parts: [
        {
          type: "tool-book_appointment",
          toolCallId: "call-book",
          state: "approval-requested",
          approval: { id: "approval-1" },
          input: {
            slotToken: "mock.forged",
            name: contact.name,
            email: contact.email,
            phone: null,
            itemRef: null,
          },
        },
      ],
    };
    const root = await render(<Panel messages={[...bookingConversation(), forged]} />);
    const approve = root.querySelector('[data-slot="approve"]') as HTMLButtonElement;
    expect(approve.disabled).toBe(true);
    expect(root.querySelector('[data-slot="approval-problem"]')?.textContent).toContain(
      "couldn't match this time",
    );
    await cleanup();

    const unknownListing: ChatMessage = {
      ...forged,
      parts: [
        {
          ...(forged.parts[0] as Extract<
            ChatMessage["parts"][number],
            { type: "tool-book_appointment" }
          >),
          input: {
            slotToken: slots[0]?.slotToken ?? "",
            name: contact.name,
            email: contact.email,
            phone: null,
            itemRef: "c9",
          },
        },
      ],
    };
    const second = await render(<Panel messages={[...bookingConversation(), unknownListing]} />);
    expect((second.querySelector('[data-slot="approve"]') as HTMLButtonElement).disabled).toBe(
      true,
    );
  });

  it("says a demo's notice once: before the fields, described on the first one only (1.13)", async () => {
    const words = "Demo: these are sample details.";
    const said = (el: Element | null) =>
      (el?.getAttribute("aria-describedby") ?? "")
        .split(" ")
        .map((id) => (id ? document.getElementById(id)?.textContent : ""))
        .join(" ");
    const root = await render(
      <Panel messages={bookingConversation()} flows={pending()} contactNotice={words} />,
    );
    const card = root.querySelector('[data-slot="approval-card"]');
    const notice = card?.querySelector('[data-slot="demo-notice"]');
    expect(notice?.textContent).toBe(words);
    const inputs = [...(card?.querySelectorAll("input") ?? [])];
    expect(inputs).toHaveLength(3);
    const first = inputs[0] as HTMLInputElement;
    expect(notice?.compareDocumentPosition(first)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(inputs.map((input) => said(input).includes(words))).toEqual([true, false, false]);
    // An error joins the notice; neither replaces the other.
    await userEvent.fill(first, "");
    await userEvent.click(root.querySelector('[data-slot="approve"]') as HTMLButtonElement);
    expect(said(first)).toContain(words);
    expect(said(first)).toContain("Enter your name.");
    // Without one, there's nothing.
    await cleanup();
    const plain = await render(<Panel messages={bookingConversation()} flows={pending()} />);
    expect(plain.querySelector('[data-slot="demo-notice"]')).toBeNull();
  });

  it("puts a demo's notice above the message box, described there, and can't be closed (1.13)", async () => {
    const words = "Demo: please don't enter real personal details.";
    const root = await render(<Panel demoNotice={words} />);
    const notice = root.querySelector('[data-slot="chat-foot"] [data-slot="demo-notice"]');
    const box = root.querySelector("textarea") as HTMLTextAreaElement;
    expect(notice?.textContent).toBe(words);
    expect(notice?.querySelector("button")).toBeNull();
    expect(box.getAttribute("aria-describedby")?.split(" ")).toContain(notice?.id);
    const gap = box.getBoundingClientRect().top - (notice?.getBoundingClientRect().bottom ?? 0);
    expect(gap).toBeGreaterThan(0);
    expect(gap).toBeLessThan(24);
    // The normal text colour: the one line that everyone must read isn't grey.
    expect(style(notice as Element).color).toBe(
      style(root.querySelector("textarea") as Element).color,
    );
  });

  it("keeps a time in order on a right-to-left page: the digits, then AM or PM (1.14a)", async () => {
    html.dir = "rtl";
    const flows: BookingFlow[] = [
      pending()["call-slots"] as BookingFlow,
      { phase: "slot_taken", alternatives: slots, contact, contactMode: "edit", listingId: null },
      { phase: "booked", booking, email: contact.email, undoSecondsLeft: null },
    ];
    for (const flow of flows) {
      const root = await render(
        <Panel messages={bookingConversation()} flows={{ "call-slots": flow }} />,
      );
      const card = root.querySelector('[data-slot="approval-card"]') as HTMLElement;
      const wrong: string[] = [];
      const seen = { card: 0, picker: 0 };
      const texts = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let n = texts.nextNode(); n; n = texts.nextNode()) {
        const found = /\d{1,2}:\d{2}.(?:AM|PM)/u.exec((n as Text).data);
        if (!found) continue;
        seen[card.contains(n) ? "card" : "picker"] += 1;
        const left = (at: number) => {
          const range = document.createRange();
          range.setStart(n as Text, at);
          range.setEnd(n as Text, at + 1);
          return range.getBoundingClientRect().left;
        };
        if (left(found.index) > left(found.index + found[0].length - 2)) wrong.push(found[0]);
      }
      expect(seen.card, flow.phase).toBeGreaterThanOrEqual(flow.phase === "slot_taken" ? 3 : 1);
      expect(wrong, flow.phase).toEqual([]);
      cleanup();
    }
  });

  it("books a verified slot only after the click, and checks the details first", async () => {
    const onApprove = vi.fn();
    const root = await render(
      <Panel messages={bookingConversation()} flows={pending()} onApprove={onApprove} />,
    );
    const approve = root.querySelector('[data-slot="approve"]') as HTMLButtonElement;
    expect(approve.disabled).toBe(false);
    expect(root.textContent).toContain(slots[0]?.label);
    const name = root.querySelector('input[name="name"]') as HTMLInputElement;
    await userEvent.fill(name, "");
    await userEvent.click(approve);
    expect(onApprove).not.toHaveBeenCalled();
    expect(root.textContent).toContain("Enter your name.");
    expect(document.activeElement).toBe(name);
    await userEvent.fill(name, "Robin Park");
    await userEvent.click(approve);
    expect(onApprove).toHaveBeenCalledWith("call-slots", {
      name: "Robin Park",
      email: contact.email,
      phone: "",
    });
  });

  it("moves focus to the outcome after Approve, but never steals it from elsewhere", async () => {
    const setFlow = (f: BookingFlow) => drive(f);
    const verified = verifyApproval(
      { slotToken: slots[0]?.slotToken ?? "" },
      bookingConversation(),
    );
    const root = await render(
      <Controlled<BookingFlow>
        initial={pending("busy")["call-slots"] as BookingFlow}
        view={(flow) => (
          <div>
            <button type="button">outside</button>
            <ApprovalCard flow={flow} verified={verified} terms={terms} locale="en-US" />
          </div>
        )}
      />,
    );
    const busy = root.querySelector('[data-slot="approve"]') as HTMLButtonElement;
    busy.focus();
    expect(document.activeElement).toBe(busy);
    expect(busy.getAttribute("aria-busy")).toBe("true");
    setFlow({ phase: "booked", booking, email: contact.email, undoSecondsLeft: 10 });
    await nextFrame();
    expect(document.activeElement?.textContent).toBe("Visit booked");

    (root.querySelector("button") as HTMLButtonElement).focus();
    setFlow({ phase: "undone", booking });
    await nextFrame();
    expect(document.activeElement?.textContent).toBe("outside");
  });
});

describe("gate findings (1.8a)", () => {
  // The Chromium container-query press-scroll (1.8a gate) only reproduced on the full preview
  // page, not in this iframe; the gate checker's "pick then Not now" click is that guard.
  it("declines on a click of Not now without moving a scrolled conversation", async () => {
    const onDecline = vi.fn();
    const root = await render(
      <Panel
        height={520}
        messages={bookingConversation()}
        flows={pending()}
        onDecline={onDecline}
      />,
    );
    const log = root.querySelector('[data-slot="chat"] section') as HTMLElement;
    expect(log.scrollHeight).toBeGreaterThan(log.clientHeight);
    const before = log.scrollTop;
    await userEvent.click(
      root.querySelector('[data-slot="approval-card"] button[type="button"]') as HTMLElement,
      { timeout: 3000 },
    );
    expect(onDecline).toHaveBeenCalledWith("call-slots");
    expect(Math.abs(log.scrollTop - before)).toBeLessThan(2);
  });

  it("hides a citation marker cut off by Stop", async () => {
    const stopped: ChatMessage = {
      id: "a-stopped",
      role: "assistant",
      stopped: true,
      parts: [{ type: "text", text: "Visits take 30 minutes [[c", state: "done" }],
    };
    const root = await render(<Panel messages={[stopped]} />);
    const text = root.querySelector('[data-slot="assistant-text"]')?.textContent ?? "";
    expect(text).toContain("Visits take 30 minutes");
    expect(text).not.toContain("[[");
    expect(root.querySelector('[data-slot="stopped"]')).not.toBeNull();
  });

  for (const preset of PRESET_KEYS) {
    it(`keeps an unsent message readable (${preset}, light)`, async () => {
      resetPage(preset, "light");
      await render(
        <Panel
          host="hero"
          messages={[{ ...userMessage("Do you have houses?"), unsent: true }]}
          status="error"
          notice={{ kind: "offline" }}
        />,
      );
      const bubble = document.querySelector('[data-slot="visitor-message"] p') as Element;
      expect(style(bubble).opacity).toBe("1");
      expect(await seriousAxe()).toEqual([]);
    });
  }
});

describe("motion (design-system §10)", () => {
  it("turns the ring every 0.7 s and pops the medallion, and rests both under reduced motion", async () => {
    await render(<Panel messages={bookingConversation()} flows={pending("busy")} />);
    const ring = document.querySelector('[data-slot="approve"] .chat-ring') as Element;
    expect(style(ring).animationName).toBe("orvix-spin");
    expect(style(ring).animationDuration).toBe("0.7s");
    await cleanup();
    await render(
      <Panel
        messages={bookingConversation()}
        flows={{
          "call-slots": { phase: "booked", booking, email: contact.email, undoSecondsLeft: null },
        }}
      />,
    );
    const medallion = document.querySelector('[data-slot="check-medallion"]') as Element;
    expect(style(medallion).animationName).toBe("orvix-pop");
    html.setAttribute("data-motion", "reduced");
    expect(style(medallion).animationDuration).toBe("0.001s");
    expect(style(medallion.querySelector("path") as Element).animationDuration).toBe("0.001s");
  });
});

describe("focus rings and targets", () => {
  for (const [preset, mode] of [
    ["lagoon", "light"],
    ["lagoon", "dark"],
    ["pine", "light"],
    ["pine", "dark"],
  ] as const) {
    it(`draws a 2 px ring at ≥ 3:1 on every Tab stop (${preset}, ${mode})`, async () => {
      resetPage(preset, mode);
      const root = await render(<Panel messages={bookingConversation()} flows={pending()} />);
      const start = document.createElement("button");
      start.textContent = "start";
      root.prepend(start);
      start.focus();
      const canvas = token(root, "--canvas");
      const seen: string[] = [];
      for (let i = 0; i < 40; i++) {
        await userEvent.tab();
        const el = document.activeElement as HTMLElement | null;
        if (!el || el === document.body || !root.contains(el)) break;
        // The composer's capsule draws the ring for its textarea (the 1.6 command-row pattern).
        const ringed =
          el.tagName === "TEXTAREA" ? (el.closest('[data-slot="composer"]') as HTMLElement) : el;
        const s = style(ringed);
        const label =
          el.getAttribute("aria-label") ?? el.textContent?.trim().slice(0, 16) ?? el.tagName;
        seen.push(label);
        expect(s.outlineStyle, label).toBe("solid");
        expect(Number.parseFloat(s.outlineWidth), label).toBeGreaterThanOrEqual(2);
        expect(contrastRatio(hexOf(s.outlineColor), canvas), label).toBeGreaterThanOrEqual(3);
      }
      expect(seen.length).toBeGreaterThan(12);
    });
  }

  it("gives chips and buttons 24 px targets, 44 px on touch", async () => {
    const pick = () => [
      ...document.querySelectorAll<HTMLElement>(
        '[data-slot="slot-chip"], [data-slot="citation-chip"], [data-slot="send"], [data-slot="approve"]',
      ),
    ];
    await render(<Panel messages={bookingConversation()} flows={pending()} />);
    for (const el of pick()) {
      el.scrollIntoView({ block: "center" });
      expect(hitsCircle(el, 24), el.textContent ?? "").toBe(true);
    }
    await cleanup();
    await emulateTouch(true);
    await render(<Panel messages={[]} />);
    for (const el of document.querySelectorAll<HTMLElement>(
      '[data-slot="suggestion"], [data-slot="send"]',
    )) {
      expect(hitsCircle(el, 44), el.textContent ?? "").toBe(true);
    }
  });
});

describe("restraint and layout", () => {
  it("never glows (the hero keeps the page's one glowing action)", async () => {
    const root = await render(<Panel messages={bookingConversation()} flows={pending()} />);
    expect(root.querySelectorAll("[data-glow]").length).toBe(0);
    expect(glowViolations()).toEqual([]);
  });

  it("mirrors in RTL: visitor messages on the inline end, the assistant on the start", async () => {
    const conversation: ChatMessage[] = [
      userMessage("Hello"),
      { id: "a", role: "assistant", parts: [{ type: "text", text: "Hi there.", state: "done" }] },
    ];
    const ltr = await render(<Panel messages={conversation} />);
    const at = (root: Element) => ({
      visitor: (
        root.querySelector('[data-slot="visitor-message"] p') as Element
      ).getBoundingClientRect(),
      assistant: (
        root.querySelector('[data-slot="assistant-text"]') as Element
      ).getBoundingClientRect(),
    });
    const l = at(ltr);
    expect(l.visitor.right).toBeGreaterThan(l.assistant.right);
    await cleanup();
    const rtl = await render(
      <div dir="rtl">
        <Panel messages={conversation} />
      </div>,
    );
    const r = at(rtl);
    expect(r.visitor.left).toBeLessThan(r.assistant.left);
  });

  it("keeps the hero frame's height whatever the conversation does (D5)", async () => {
    const set = (m: ChatMessage[]) => drive(m);
    const root = await render(
      <Controlled<ChatMessage[]>
        initial={[]}
        view={(m) => <Panel host="hero" messages={m} height={2000} />}
      />,
    );
    const frame = root.querySelector('[data-slot="chat"]') as HTMLElement;
    const before = frame.getBoundingClientRect().height;
    expect(before).toBeGreaterThanOrEqual(512);
    set([
      ...bookingConversation(),
      ...bookingConversation().map((m) => ({ ...m, id: `${m.id}-2` })),
    ]);
    await nextFrame();
    expect(frame.getBoundingClientRect().height).toBe(before);
    const log = frame.querySelector("section") as HTMLElement;
    expect(log.scrollHeight).toBeGreaterThan(log.clientHeight);
  });

  it("lets the side panel's body hand its scrolling to the chat", async () => {
    const root = await render(
      <SidePanel
        open
        onOpenChange={noop}
        title="Assistant"
        bodyClassName="gap-0 overflow-hidden p-0"
      >
        <p>body</p>
      </SidePanel>,
    );
    const body = (root.querySelector("p") as Element).parentElement as Element;
    expect(style(body).paddingTop).toBe("0px");
    expect(style(body).overflowY).toBe("hidden");
  });
});

const lines = (n: number) =>
  Array.from({ length: n }, (_, i) => `Line ${i + 1}`).map((text) => (
    <p key={text} className="m-0 h-10">
      {text}
    </p>
  ));

function Frame({ n, follow, followKey }: { n: number; follow?: boolean; followKey?: number }) {
  return (
    <div style={{ inlineSize: 400, blockSize: 400 }} className="flex flex-col bg-canvas">
      <ChatFrame host="drawer" brandName="Sample Homes" follow={follow} followKey={followKey}>
        {lines(n)}
      </ChatFrame>
    </div>
  );
}

describe("1.8b: the frame, the composer handle and booking errors", () => {
  it("follows new content at the bottom, and leaves a visitor who scrolled up alone", async () => {
    const root = await render(
      <Controlled<number> initial={20} view={(n) => <Frame n={n} followKey={1} />} />,
    );
    const log = root.querySelector("section") as HTMLElement;
    const atBottom = () => log.scrollHeight - log.scrollTop - log.clientHeight < 2;
    await until(atBottom);
    drive(30);
    await until(atBottom);
    log.scrollTop = 0;
    log.dispatchEvent(new Event("scroll"));
    drive(40);
    await nextFrame();
    await nextFrame();
    expect(log.scrollTop).toBe(0);
  });

  it("reads samples from the top (`follow={false}`), then follows once live", async () => {
    const root = await render(
      <Controlled<boolean>
        initial={false}
        view={(f) => <Frame n={30} follow={f} followKey={f ? 1 : 0} />}
      />,
    );
    const log = root.querySelector("section") as HTMLElement;
    await nextFrame();
    expect(log.scrollTop).toBe(0);
    drive(true);
    await until(() => log.scrollHeight - log.scrollTop - log.clientHeight < 2);
  });

  it("lets the host put a refused message back, focus the field, and hear every edit", async () => {
    const handle = { current: null as ComposerHandle | null };
    const drafts: string[] = [];
    const root = await render(
      <Composer
        label="Message"
        placeholder="Ask"
        handle={handle}
        onDraftChange={(t) => drafts.push(t)}
        onSend={noop}
      />,
    );
    const field = root.querySelector("textarea") as HTMLTextAreaElement;
    handle.current?.setDraft("Do you have lofts?");
    expect(field.value).toBe("Do you have lofts?");
    expect(handle.current?.element).toBe(field);
    handle.current?.focus();
    expect(document.activeElement).toBe(field);
    await userEvent.type(field, "!");
    await userEvent.keyboard("{Enter}");
    expect(drafts.at(-2)).toBe("Do you have lofts?!");
    expect(drafts.at(-1)).toBe("");
    expect(field.value).toBe("");
  });

  it("shows why a booking failed, keeps the details, and lets the visitor try again", async () => {
    const flow: BookingFlow = {
      phase: "pending",
      slotToken: slots[0]?.slotToken ?? "",
      contact,
      contactMode: "edit",
      listingId: cards[0]?.id ?? null,
      error: "We couldn't reach the booking service. Check your connection and try again.",
    };
    const onApprove = vi.fn();
    const root = await render(
      <ApprovalCard
        flow={flow}
        verified={verifyApproval(
          { slotToken: flow.slotToken, listingId: flow.listingId },
          bookingConversation(),
        )}
        terms={terms}
        locale="en-US"
        onApprove={onApprove}
      />,
    );
    const error = root.querySelector('[data-slot="approval-error"]') as HTMLElement;
    expect(error.getAttribute("role")).toBe("alert");
    expect(error.textContent).toContain("couldn't reach");
    expect((root.querySelector('input[name="email"]') as HTMLInputElement).value).toBe(
      contact.email,
    );
    await userEvent.click(root.querySelector('[data-slot="approve"]') as HTMLElement);
    expect(onApprove).toHaveBeenCalledWith(contact);
    expect(await seriousAxe(root)).toEqual([]);
  });

  it("draws focus rings at once on the dock, the segmented switcher and the tabs (1.8a gate)", async () => {
    const root = await render(
      <div className="grid gap-4 p-4">
        <Segmented
          label="View"
          value="a"
          onValueChange={noop}
          options={[
            { value: "a", label: "Board" },
            { value: "b", label: "Table" },
          ]}
        />
        <Tabs defaultValue="one">
          <TabsList aria-label="Lead">
            <TabsTab value="one">One</TabsTab>
            <TabsTab value="two">Two</TabsTab>
          </TabsList>
        </Tabs>
        <Dock label="Primary">
          <DockList>
            <li>
              <DockItem icon={<span />} label="Pipeline" render={<a href="#p" />} />
            </li>
          </DockList>
        </Dock>
      </div>,
    );
    const controls = [
      root.querySelector('[data-slot="segmented-item"]'),
      root.querySelector('[data-slot="tabs-tab"]'),
      root.querySelector('a[href="#p"]'),
    ] as HTMLElement[];
    for (const el of controls) {
      const transitions = style(el)
        .transitionProperty.split(",")
        .map((p) => p.trim());
      expect(transitions, el.textContent ?? "").not.toContain("outline-color");
      expect(transitions, el.textContent ?? "").not.toContain("all");
    }
    const start = document.createElement("button");
    root.prepend(start);
    start.focus();
    for (const el of controls) {
      while (document.activeElement !== el) await userEvent.tab();
      // Read in the same frame as the focus: a fading ring would still be transparent here.
      const ring = style(el).outlineColor;
      expect(style(el).outlineStyle).toBe("solid");
      expect(ring).not.toMatch(/rgba\([^)]*,\s*0\)|transparent/);
    }
  });

  it("streams and switches Replay without a single layout shift (CLS 0, D5)", async () => {
    // Each shift's source, so a failure names what moved.
    const entries: string[] = [];
    const observer = new PerformanceObserver((list) => {
      for (const e of list.getEntries()) {
        const shift = e as unknown as {
          value: number;
          sources: { node: Element | null; previousRect: DOMRect; currentRect: DOMRect }[];
        };
        for (const src of shift.sources) {
          const node = src.node;
          entries.push(
            `${shift.value.toExponential(1)} ${node?.nodeName}[${node?.getAttribute?.("data-slot") ?? ""}] ${String(node?.className ?? "").slice(0, 40)} y ${Math.round(src.previousRect.y)}→${Math.round(src.currentRect.y)} x ${Math.round(src.previousRect.x)}→${Math.round(src.currentRect.x)}`,
          );
        }
      }
    });
    observer.observe({ type: "layout-shift" });
    const words = "Here are three homes near the park with gardens and quiet streets".split(" ");
    const view = (n: number) => (
      <Panel
        host="hero"
        // Full width, as in the landing's grid (a flex item would size to its content).
        className="flex-1"
        status={n < words.length ? "streaming" : "ready"}
        replay={n > 4 ? { reason: "scenario" } : null}
        messages={streamingConversation(
          words.slice(0, n).join(" "),
          n < words.length ? "streaming" : "done",
        )}
      />
    );
    await render(<Controlled<number> initial={1} view={view} />);
    await nextFrame();
    for (let n = 2; n <= words.length; n++) {
      drive(n);
      await nextFrame();
      await nextFrame();
    }
    await nextFrame();
    observer.disconnect();
    expect(entries).toEqual([]);
  });
});
