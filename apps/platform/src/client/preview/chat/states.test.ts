import {
  Booking,
  CatalogCard,
  CheckAvailabilityOutput,
  Citation,
  NoticePart,
  SearchCatalogOutput,
  SlotOffer,
} from "@orvix-ai-crm/contracts";
import { verifyApproval } from "@orvix-ai-crm/ui";
import { describe, expect, it } from "vitest";
import { catalogCardView, majorUnits } from "../../chat/format";
import { WITHDRAWN_PHOTO } from "../../mocks/image-cache";
import * as fx from "./fixtures";
import { CHAT_STATES } from "./states";

/**
 * The chat state registry and its fixtures (1.8a; ADR-0018 §9): the 19 states, every state and
 * variant builds, every value on screen parses with its contract, approvals verify against the
 * offers in their own conversation, and the card strings come from the vertical's card spec.
 */

const IDS = [
  "idle",
  "thinking",
  "streaming",
  "stopped",
  "citations",
  "property-cards",
  "slot-picker",
  "approval",
  "approval-busy",
  "booked",
  "declined",
  "slot-taken",
  "replay",
  "replay-budget",
  "rate-limited",
  "turnstile",
  "error",
  "offline",
  "turn-limit",
];

const builds = CHAT_STATES.flatMap((state) =>
  [null, ...(state.variants ?? []).map((v) => v.id)].map((variant) => ({
    state,
    variant,
    name: variant ? `${state.id}?variant=${variant}` : state.id,
    view: state.build(variant),
  })),
);

describe("chat state registry", () => {
  it("has the 19 approved states, in order, with unique IDs and descriptions", () => {
    expect(CHAT_STATES.map((s) => s.id)).toEqual(IDS);
    for (const state of CHAT_STATES) {
      expect(state.title.length, state.id).toBeGreaterThan(0);
      expect(state.description.length, state.id).toBeGreaterThan(20);
    }
  });

  it("builds every state and variant deterministically", () => {
    expect(builds.length).toBe(19 + 6);
    // Message IDs come from a counter; everything else must be identical on a second build.
    const strip = (v: unknown) =>
      JSON.stringify(v, (key, value) =>
        key === "id" && typeof value === "string" && value.startsWith("preview-") ? "" : value,
      );
    for (const { state, variant, name, view } of builds) {
      expect(strip(state.build(variant)) === strip(view), name).toBe(true);
    }
  });

  it("puts only contract-valid values on screen", () => {
    for (const card of fx.contractSamples.cards)
      expect(CatalogCard.safeParse(card).success).toBe(true);
    for (const slot of [...fx.contractSamples.slots, ...fx.contractSamples.takenAlternatives]) {
      expect(SlotOffer.safeParse(slot).success).toBe(true);
    }
    expect(Booking.safeParse(fx.contractSamples.booking).success).toBe(true);
    for (const { name, view } of builds) {
      for (const message of view.messages) {
        for (const part of message.parts) {
          const check = (ok: boolean) => expect(ok, `${name}: ${part.type}`).toBe(true);
          if (part.type === "data-citations") {
            for (const c of part.data.items) check(Citation.safeParse(c).success);
          } else if (part.type === "data-notice") {
            check(NoticePart.safeParse(part.data).success);
          } else if (part.type === "tool-search_catalog" && part.output) {
            check(SearchCatalogOutput.safeParse(part.output).success);
          } else if (part.type === "tool-check_availability" && part.output) {
            check(CheckAvailabilityOutput.safeParse(part.output).success);
          }
        }
      }
    }
  });

  it("offers 6 slots over two days, and three nearby alternatives without the taken one", () => {
    expect(fx.slots.length).toBe(6);
    expect(new Set(fx.slots.map((s) => s.label.split(" · ")[0])).size).toBe(2);
    expect(fx.takenAlternatives.length).toBe(3);
    expect(fx.takenAlternatives.map((s) => s.slotToken)).not.toContain(fx.chosenSlot.slotToken);
  });

  it("verifies model approvals: the offered token passes, the forged one is caught", () => {
    const check = (variant: string) => {
      const view = CHAT_STATES.find((st) => st.id === "approval")?.build(variant);
      const part = view?.messages.at(-1)?.parts[0];
      if (part?.type !== "tool-book_appointment" || !part.input) throw new Error("fixture");
      return verifyApproval(
        { slotToken: part.input.slotToken, itemRef: part.input.itemRef },
        view?.messages ?? [],
      ).problem;
    };
    expect(check("model")).toBeNull();
    expect(check("unverified")).toBe("slot");
  });

  it("only approves what the server offered in that conversation", () => {
    for (const { name, view } of builds) {
      for (const flow of Object.values(view.flows ?? {})) {
        if (flow.phase !== "pending" && flow.phase !== "busy") continue;
        const verified = verifyApproval(
          { slotToken: flow.slotToken, listingId: flow.listingId },
          view.messages,
          view.extraOffers,
        );
        expect(verified.problem, name).toBeNull();
      }
    }
  });

  it("shows a withdrawn photo only in the property-cards state", () => {
    for (const { name, view } of builds) {
      const withdrawn = JSON.stringify(view.messages).includes(WITHDRAWN_PHOTO);
      expect(withdrawn, name).toBe(name === "property-cards");
    }
  });

  it("cites every marker it shows (no unresolved chips once an answer is done)", () => {
    for (const { name, view } of builds) {
      for (const message of view.messages) {
        const handles = new Set(
          message.parts.flatMap((p) =>
            p.type === "data-citations" ? p.data.items.map((c) => c.handle) : [],
          ),
        );
        for (const part of message.parts) {
          if (part.type !== "text" || part.state === "streaming" || message.stopped) continue;
          if (message.parts.some((p) => p.type === "data-notice")) continue;
          for (const m of part.text.matchAll(/\[\[(c\d+)\]\]/g)) {
            expect(handles.has(m[1] as string), `${name}: ${m[1]}`).toBe(true);
          }
        }
      }
    }
  });
});

describe("chat card formatting", () => {
  it("converts minor units with the currency's own exponent", () => {
    expect(majorUnits(74_900_000, "USD", "en-US")).toBe(749_000);
    expect(majorUnits(5000, "JPY", "ja-JP")).toBe(5000);
  });

  it("formats price, up to 3 facts and the location from the vertical's card spec", () => {
    const card = fx.contractSamples.cards[0];
    if (!card) throw new Error("fixture");
    const view = catalogCardView(card, fx.cardSpec);
    expect(view.priceLabel).toMatch(/^\$\d{3},\d{3}$/);
    expect(view.factLabels).toEqual(["3 bedrooms", "2 bathrooms", "1,620 sq ft"]);
    expect(view.locationLabel).toBe("Decatur, GA");
    expect(view.cover?.alt.length).toBeGreaterThan(0);
  });
});
