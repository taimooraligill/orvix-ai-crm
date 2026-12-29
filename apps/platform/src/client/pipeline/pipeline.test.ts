import { fixtureId } from "@orvix-ai-crm/config";
import { type LeadCard, LeadDetail, LeadListResponse, Transcript } from "@orvix-ai-crm/contracts";
import { LEAD_SORTS, LEAD_STAGES } from "@orvix-ai-crm/contracts/values";
import realEstate from "@orvix-ai-crm/vertical-real-estate";
import { MutationObserver, QueryClient } from "@tanstack/react-query";
import * as fc from "fast-check";
import { setupServer } from "msw/node";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ApiError } from "../api/client";
import { createHandlers } from "../mocks/handlers";
import { MockStore } from "../mocks/store";
import {
  PIPELINE_STATES,
  previewApi,
  previewSetup,
  previewStore,
} from "../preview/pipeline/states";
import type { OrvixBrand } from "../shell/brand-types";
import type { PipelineApi, PipelineEnv } from "./api";
import { applyCard, cardOfDetail, type ListFilter, matchesFilter, type Pages } from "./cache";
import {
  budgetLabel,
  countLabel,
  leadName,
  qualificationValue,
  relativeTime,
  sourceLabel,
  stageLabel,
} from "./format";
import { compareLeads, nameCollator } from "./order";
import { qualificationSpecOf } from "./qualification-spec";
import {
  type AddToast,
  leadDetailQuery,
  leadKeys,
  leadListQuery,
  type MoveRequest,
  moveLeadOptions,
  writeCard,
} from "./queries";
import {
  CLEARED,
  cleanQuery,
  filtersOf,
  isFiltered,
  PIPELINE_KEYS,
  parsePipelineSearch,
  patchSearch,
} from "./search";
import { toolActionLabel, transcriptEntries } from "./transcript";

/**
 * The pipeline's pure parts (1.9a; ADR-0019) and its move flow against the real MSW handlers: URL
 * params, the shared sort, the optimistic cache (fast-check), display strings, the transcript
 * mapping, the state registry, and an optimistic move that lands where the server puts it, rolls
 * back on a forced error, and undoes.
 */

const BRAND: OrvixBrand = {
  key: realEstate.key,
  name: realEstate.brand.name,
  site: "demo",
  sampleContact: null,
  locale: realEstate.locale,
  dir: "ltr",
  logo: { name: realEstate.brand.name, mark: "<svg></svg>", wordmark: { lead: "A" } },
  terminology: realEstate.terminology,
  stages: realEstate.pipeline.stages,
  chat: null,
  qualification: qualificationSpecOf(realEstate),
};
const LOCALE = realEstate.locale;
const lead = (key: string) => fixtureId(realEstate.key, "lead", key);

describe("search params (ADR-0019 §11)", () => {
  it("keeps valid values, drops defaults, unknown and malformed ones", () => {
    expect(
      parsePipelineSearch({
        view: "table",
        q: "  Nadia   Brooks ",
        urgency: "high",
        source: "seed",
        stage: "won",
        sort: "score",
        lead: "25A26638-00A6-5997-9CB9-E888211D212C",
        panel: "ai",
      }),
    ).toEqual({
      view: "table",
      q: "Nadia Brooks",
      urgency: "high",
      source: "seed",
      stage: "won",
      sort: "score",
      lead: "25a26638-00a6-5997-9cb9-e888211d212c",
    });
    expect(
      parsePipelineSearch({
        view: "board",
        q: "   ",
        urgency: "urgent",
        source: 3,
        stage: "closed",
        sort: "recent",
        lead: "nadia",
      }),
    ).toEqual({});
  });

  it("caps the search at 80 characters, counting code points", () => {
    const long = "é".repeat(100);
    expect(Array.from(cleanQuery(long) ?? "")).toHaveLength(80);
    expect(cleanQuery("🏠".repeat(81))).toBe("🏠".repeat(80));
  });

  it("never throws, returns only its own keys, and is idempotent (fast-check)", () => {
    fc.assert(
      fc.property(
        fc.dictionary(fc.string({ maxLength: 8 }), fc.anything({ maxDepth: 1 })),
        (raw) => {
          const once = parsePipelineSearch(raw);
          expect(
            Object.keys(once).every((k) => (PIPELINE_KEYS as readonly string[]).includes(k)),
          ).toBe(true);
          expect(parsePipelineSearch({ ...once })).toEqual(once);
        },
      ),
      { numRuns: 300 },
    );
  });

  it("patches keep every other param, and a removed key stays present as undefined", () => {
    const prev = { view: "table" as const, urgency: "high" as const, panel: "ai", lead: "x" };
    const closed = patchSearch(prev, { lead: undefined });
    expect(closed).toEqual({ view: "table", urgency: "high", panel: "ai", lead: undefined });
    // `retainSearchParams` re-adds absent keys: the key must stay present.
    expect("lead" in closed).toBe(true);
    expect(patchSearch(prev, CLEARED)).toMatchObject({ view: "table", panel: "ai", lead: "x" });
    expect(filtersOf(parsePipelineSearch({ q: "a", urgency: "low", stage: "won" }))).toEqual({
      q: "a",
      urgency: "low",
    });
    expect(isFiltered({ stage: "won" })).toBe(false);
    expect(isFiltered({ view: "table", stage: "won" })).toBe(true);
  });
});

// ── Cards for the property tests ──

const arbCard = (id: string) =>
  fc.record({
    id: fc.constant(id),
    name: fc.option(fc.constantFrom("Ana", "Ben", "Cleo", "dana", "Émile", "Zoë"), { nil: null }),
    email: fc.constant(null),
    phone: fc.constant(null),
    stage: fc.constantFrom(...LEAD_STAGES),
    urgency: fc.option(fc.constantFrom("low", "med", "high" as const), { nil: null }),
    intent: fc.option(fc.constantFrom("Buy a house", "Rent a flat"), { nil: null }),
    score: fc.option(fc.integer({ min: 0, max: 100 }), { nil: null }),
    budgetMinCents: fc.constant(null),
    budgetMaxCents: fc.constant(null),
    budgetInterval: fc.constant(null),
    currency: fc.constant("USD"),
    source: fc.constantFrom("seed", "agent" as const),
    createdAt: fc.constant("2026-12-01T00:00:00.000Z"),
    updatedAt: fc
      .integer({ min: 0, max: 20 })
      .map((d) => new Date(Date.UTC(2026, 11, 1 + d)).toISOString()),
    nextBooking: fc.option(
      fc.integer({ min: 0, max: 20 }).map((d) => ({
        id: "00000000-0000-4000-8000-000000000001",
        start: new Date(Date.UTC(2026, 11, 10 + d)).toISOString(),
        label: "Soon",
      })),
      { nil: null },
    ),
  }) as fc.Arbitrary<LeadCard>;

const arbCards = fc
  .integer({ min: 1, max: 14 })
  .chain((n) =>
    fc.tuple(
      ...Array.from({ length: n }, (_, i) =>
        arbCard(`00000000-0000-4000-8000-${String(100 + i).padStart(12, "0")}`),
      ),
    ),
  );
const arbFilter: fc.Arbitrary<ListFilter> = fc.record(
  {
    stage: fc.constantFrom(...LEAD_STAGES),
    urgency: fc.constantFrom("low", "med", "high" as const),
    q: fc.constantFrom("an", "rent"),
    sort: fc.constantFrom(...LEAD_SORTS),
  },
  { requiredKeys: [] },
);

/** The server's view of a filter: complete, sorted, paged by `size`. */
function serverPages(cards: readonly LeadCard[], filter: ListFilter, size: number): Pages {
  const rows = cards
    .filter((c) => matchesFilter(c, filter))
    .sort(compareLeads(filter.sort ?? "recent", nameCollator(LOCALE)));
  const pages: LeadListResponse[] = [];
  for (let i = 0; i < Math.max(rows.length, 1); i += size) {
    pages.push({
      items: rows.slice(i, i + size),
      nextCursor: i + size < rows.length ? `o${i + size}` : null,
    });
  }
  return { pages, pageParams: pages.map((_, i) => (i === 0 ? null : `o${i * size}`)) };
}

const flat = (data: Pages) => data.pages.flatMap((p) => p.items);

describe("sort orders (ADR-0014 rev. 1.9)", () => {
  it("are total orders: antisymmetric, ties broken by recency then ID", () => {
    fc.assert(
      fc.property(arbCards, fc.constantFrom(...LEAD_SORTS), (cards, sort) => {
        const compare = compareLeads(sort, nameCollator(LOCALE));
        for (const a of cards)
          for (const b of cards) {
            expect(Math.sign(compare(a, b)) + Math.sign(compare(b, a))).toBe(0);
            if (a.id !== b.id) expect(compare(a, b)).not.toBe(0);
          }
      }),
      { numRuns: 200 },
    );
  });

  it("put missing values last in every order", () => {
    const compare = compareLeads("score", nameCollator(LOCALE));
    const base = { id: "a", name: null, updatedAt: "2026-12-01T00:00:00Z", nextBooking: null };
    expect(compare({ ...base, score: null }, { ...base, id: "b", score: 0 })).toBeGreaterThan(0);
  });
});

describe("the optimistic cache (ADR-0019 D7)", () => {
  it("puts a changed card exactly where the next fetch will, and nowhere else (fast-check)", () => {
    fc.assert(
      fc.property(
        arbCards,
        arbFilter,
        fc.nat(),
        fc.constantFrom(...LEAD_STAGES),
        fc.integer({ min: 1, max: 5 }),
        (cards, filter, pick, to, size) => {
          const before = serverPages(cards, filter, size);
          const card = cards[pick % cards.length] as LeadCard;
          const moved: LeadCard = { ...card, stage: to, updatedAt: "2026-12-30T00:00:00.000Z" };
          const after = applyCard(before, filter, moved, LOCALE);
          const items = flat(after);
          const others = cards.map((c) => (c.id === card.id ? moved : c));
          const expected = flat(serverPages(others, filter, size));
          // Never twice; present exactly when it matches and its place is within the loaded pages.
          expect(items.filter((c) => c.id === card.id).length).toBeLessThanOrEqual(1);
          expect(items.some((c) => c.id === card.id)).toBe(expected.some((c) => c.id === card.id));
          // The loaded order equals the server's order.
          expect(items.map((c) => c.id)).toEqual(expected.map((c) => c.id));
        },
      ),
      { numRuns: 400 },
    );
  });

  it("restores the original lists when the original card is written back", () => {
    fc.assert(
      fc.property(
        arbCards,
        arbFilter,
        fc.nat(),
        fc.constantFrom(...LEAD_STAGES),
        (cards, filter, pick, to) => {
          const before = serverPages(cards, filter, 50);
          const card = cards[pick % cards.length] as LeadCard;
          const moved = applyCard(before, filter, { ...card, stage: to }, LOCALE);
          expect(flat(applyCard(moved, filter, card, LOCALE))).toEqual(flat(before));
        },
      ),
      { numRuns: 300 },
    );
  });

  it("turns a drawer's detail into a list card with its next upcoming booking", () => {
    const store = new MockStore({ now: () => Date.parse("2026-12-08T15:00:00Z") });
    const detail = store.leadDetail(lead("nadia-brooks"));
    if (!detail) throw new Error("no seed lead");
    const card = cardOfDetail(detail, store.now());
    expect(Object.keys(card)).not.toContain("qualification");
    expect(card.nextBooking?.start).toBe(
      detail.bookings.find((b) => b.status === "confirmed" && Date.parse(b.start) > store.now())
        ?.start,
    );
  });
});

describe("display strings", () => {
  const card = (over: Partial<LeadCard>) =>
    ({
      budgetMinCents: null,
      budgetMaxCents: null,
      budgetInterval: null,
      currency: "USD",
      ...over,
    }) as LeadCard;

  it("formats budgets: compact purchases, monthly rents, open ends, none", () => {
    expect(
      budgetLabel(
        BRAND,
        card({
          budgetMinCents: 100_000_000,
          budgetMaxCents: 125_000_000,
          budgetInterval: "one_time",
        }),
      ),
    ).toBe("$1–1.25M");
    expect(
      budgetLabel(
        BRAND,
        card({ budgetMinCents: 280_000, budgetMaxCents: 320_000, budgetInterval: "month" }),
      ),
    ).toMatch(/^\$2,800\s?–\s?\$?3,200 a month$/);
    expect(
      budgetLabel(BRAND, card({ budgetMaxCents: 35_000_000, budgetInterval: "one_time" })),
    ).toBe("Up to $350K");
    expect(budgetLabel(BRAND, card({ budgetMinCents: 190_000, budgetInterval: "month" }))).toBe(
      "From $1,900 a month",
    );
    expect(budgetLabel(BRAND, card({}))).toBeNull();
  });

  it("names leads, counts them and labels stages in the vertical's words", () => {
    expect(leadName(BRAND, { name: null, email: "a@example.com" })).toBe("a@example.com");
    expect(leadName(BRAND, { name: null, email: null })).toBe("Unnamed client");
    expect(countLabel(BRAND, 1, false)).toBe("1 client");
    expect(countLabel(BRAND, 50, true)).toBe("50 or more clients");
    expect(LEAD_STAGES.map((s) => stageLabel(BRAND, s))).toEqual([
      "New inquiry",
      "Qualified",
      "Showing booked",
      "Deal agreed",
      "Closed lost",
    ]);
    expect(sourceLabel("agent")).toBe("Via the assistant");
  });

  it("formats relative times and qualification values without shifting dates", () => {
    const now = Date.parse("2026-12-10T15:00:00Z");
    expect(relativeTime(LOCALE, "2026-12-10T13:00:00Z", now)).toBe("2 hr. ago");
    expect(relativeTime(LOCALE, "2026-12-09T12:00:00Z", now)).toBe("yesterday");
    expect(relativeTime(LOCALE, "2026-12-10T15:00:20Z", now)).toBe("this minute");
    const spec = Object.fromEntries((BRAND.qualification ?? []).map((f) => [f.key, f]));
    const value = (key: string, v: Parameters<typeof qualificationValue>[2]) =>
      qualificationValue(LOCALE, spec[key] as NonNullable<OrvixBrand["qualification"]>[number], v);
    expect(value("lookingTo", "either")).toBe("Buy or rent");
    expect(value("propertyTypes", ["condo", "townhouse"])).toBe("Condo and Townhouse");
    expect(value("firstTimeBuyer", false)).toBe("No");
    expect(value("bedroomsMin", 3)).toBe("3");
    expect(value("moveBy", "2027-03-01")).toBe("March 1, 2027");
    expect(value("areas", "  ")).toBeNull();
    expect(value("financing", null)).toBeNull();
  });

  it("describes tool calls in plain words", () => {
    expect(toolActionLabel(BRAND, "search_catalog", "completed")).toBe("Searched properties");
    expect(toolActionLabel(BRAND, "book_appointment", "completed")).toBe("Booked a showing");
    expect(toolActionLabel(BRAND, "book_appointment", "denied")).toBe(
      "A showing was offered and declined",
    );
    expect(toolActionLabel(BRAND, "check_availability", "failed")).toBe(
      "Couldn't check available times",
    );
  });
});

describe("the state registry (ADR-0019 §12)", () => {
  it("lists 26 unique states (19 from 1.9a, 7 live ones from 1.9b), each titled and described", () => {
    expect(PIPELINE_STATES).toHaveLength(26);
    expect(new Set(PIPELINE_STATES.map((s) => s.id)).size).toBe(26);
    for (const s of PIPELINE_STATES)
      expect(s.title.length * s.description.length).toBeGreaterThan(0);
  });

  it("the live states (1.9b) change the store as their toast and tint say", () => {
    const outcome = (id: string) => {
      const state = PIPELINE_STATES.find((s) => s.id === id);
      if (!state) throw new Error(`no state ${id}`);
      const view = state.build();
      const { store, change } = previewSetup(view);
      const tinted = change?.tinted[0];
      return {
        status: view.status ?? null,
        toast: change?.toast?.kind ?? null,
        stage: tinted ? store.leads.get(tinted)?.stage : null,
        command: view.command?.query ?? null,
      };
    };
    expect(outcome("live")).toEqual({ status: "live", toast: null, stage: null, command: null });
    expect(outcome("reconnecting").status).toBe("reconnecting");
    expect(outcome("arrival")).toMatchObject({ toast: "new-client", stage: "new" });
    expect(outcome("booked-elsewhere")).toMatchObject({ toast: "booking", stage: "booked" });
    expect(outcome("moved-elsewhere")).toMatchObject({ toast: null, stage: "qualified" });
    expect(outcome("client-search").command).toBe("ma");
    expect(outcome("client-search-pending").command).toBe("ma");
    // Every 1.9a state keeps its page unchanged: no capsule, no live change.
    for (const state of PIPELINE_STATES.slice(0, 19)) {
      const view = state.build();
      expect(view.status ?? view.live ?? view.command, state.id).toBeUndefined();
    }
  });

  it("answers every state's reads with contract-valid data, or fails as the state says", async () => {
    for (const state of PIPELINE_STATES) {
      const view = state.build();
      const api = previewApi(previewStore(view), view);
      if (view.api?.listLeads) continue;
      const list = LeadListResponse.parse(
        await api.listLeads({ ...view.search, stage: "new" } as never),
      );
      if (state.id === "empty" || state.id === "no-results") expect(list.items).toEqual([]);
      if (view.search.lead && !view.api?.getLead) {
        const read = api.getLead(view.search.lead);
        if (state.id === "drawer-not-found") {
          await expect(read).rejects.toMatchObject({ code: "NOT_FOUND" });
          continue;
        }
        const detail = LeadDetail.parse(await read);
        if (detail.conversationId) {
          const transcript = Transcript.parse(await api.getTranscript(detail.conversationId));
          const entries = transcriptEntries(BRAND, transcript);
          expect(entries.some((e) => e.citations.length > 0)).toBe(true);
        }
      }
    }
    // 26 mock stores, each materializing the seed: ~1.2 s alone, up to ~7 s with every package's
    // tests (and the ui browser tests) running in parallel (1.10a; the 1.5a and 1.9a precedent).
  }, 30_000);
});

// ── The move flow against the real MSW handlers ──

const ORIGIN = "http://localhost";
const T0 = Date.parse("2026-12-10T15:00:00Z");
const store = new MockStore({ now: () => T0 });
const server = setupServer(...createHandlers(store));
beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
afterAll(() => server.close());
beforeEach(() => {
  store.reset();
  store.clearScenarios();
});

async function json<T>(response: Response): Promise<T> {
  const body = (await response.json()) as { code?: string; title?: string };
  if (!response.ok) throw new ApiError(response.status, body.code ?? "", body.title ?? "");
  return body as T;
}
const api: PipelineApi = {
  listLeads: async (query) => {
    const url = new URL("/api/leads", ORIGIN);
    for (const [k, v] of Object.entries(query))
      if (v !== undefined) url.searchParams.set(k, String(v));
    return json(await fetch(url));
  },
  getLead: async (id) => json(await fetch(new URL(`/api/leads/${id}`, ORIGIN))),
  getTranscript: async (id) => json(await fetch(new URL(`/api/conversations/${id}`, ORIGIN))),
  moveLead: async (id, stage) =>
    json(
      await fetch(new URL(`/api/leads/${id}`, ORIGIN), {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ stage }),
      }),
    ),
};
const env: PipelineEnv = { api, now: () => T0 };

async function boardClient() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  for (const stage of LEAD_STAGES) await client.fetchInfiniteQuery(leadListQuery(env, { stage }));
  await client.fetchInfiniteQuery(leadListQuery(env, { sort: "score" }));
  return client;
}
const lists = (client: QueryClient) =>
  Object.fromEntries(
    client
      .getQueriesData<Pages>({ queryKey: leadKeys.lists })
      .map(([key, data]) => [JSON.stringify(key[2]), data ? flat(data).map((c) => c.id) : []]),
  );

describe("moving a lead through the real mock API", () => {
  it("the optimistic lists equal the server's after the PATCH", async () => {
    const client = await boardClient();
    const card = (await api.listLeads({ stage: "new" })).items[0] as LeadCard;
    writeCard(
      client,
      { ...card, stage: "qualified", updatedAt: new Date(T0).toISOString() },
      LOCALE,
    );
    const optimistic = lists(client);
    const saved = await api.moveLead(card.id, "qualified");
    writeCard(client, saved, LOCALE);
    await client.invalidateQueries({ queryKey: leadKeys.all });
    expect(lists(client)).toEqual(optimistic);
    expect(store.leads.get(card.id)?.stage).toBe("qualified");
  });

  /** The real move options, run by TanStack's observer outside React, with recorded toasts. */
  function mover(client: QueryClient) {
    const toasts: Parameters<AddToast>[0][] = [];
    const applied: MoveRequest[] = [];
    const observer: MutationObserver<LeadCard, Error, MoveRequest, unknown> = new MutationObserver(
      client,
      moveLeadOptions({
        client,
        env,
        brand: BRAND,
        toast: {
          add: (options) => {
            toasts.push(options);
            return String(toasts.length);
          },
        },
        onApplied: (request) => applied.push(request),
        again: (request) => void observer.mutate(request).catch(() => undefined),
      }) as never,
    );
    return { observer, toasts, applied };
  }
  /** Clicks a recorded toast's action button. */
  const press = (toast: Parameters<AddToast>[0] | undefined) => {
    const onClick = toast?.actionProps?.onClick;
    if (typeof onClick !== "function") throw new Error("the toast has no action");
    (onClick as () => void)();
  };
  const settled = (client: QueryClient) =>
    new Promise<void>((resolve) => {
      const check = () => (client.isMutating() === 0 ? resolve() : setTimeout(check, 10));
      check();
    });

  it("a move: optimistic, saved, a toast with Undo that moves it back", async () => {
    const client = await boardClient();
    const card = (await api.listLeads({ stage: "new" })).items[0] as LeadCard;
    const { observer, toasts, applied } = mover(client);
    await observer.mutate({ card, to: "qualified", via: "menu" });
    expect(applied.map((r) => r.via)).toEqual(["menu"]);
    expect(lists(client)[JSON.stringify({ stage: "qualified" })]?.[0]).toBe(card.id);
    expect(store.leads.get(card.id)?.stage).toBe("qualified");
    const toast = toasts[0];
    expect(toast?.title).toBe(`Moved ${leadName(BRAND, card)} to Qualified`);
    expect(toast?.timeout).toBe(10_000);
    expect(toast?.actionProps?.children).toBe("Undo");
    press(toast);
    await settled(client);
    expect(store.leads.get(card.id)?.stage).toBe("new");
    expect(toasts[1]?.title).toBe(`Moved ${leadName(BRAND, card)} back to New inquiry`);
    expect(toasts[1]?.actionProps).toBeUndefined();
  });

  it("a forced error: every list is restored, and the toast's Retry tries again", async () => {
    const client = await boardClient();
    const original = lists(client);
    store.force("leads.update", "INTERNAL");
    const card = (await api.listLeads({ stage: "new" })).items[0] as LeadCard;
    const { observer, toasts } = mover(client);
    await expect(observer.mutate({ card, to: "won", via: "drag" })).rejects.toMatchObject({
      code: "INTERNAL",
    });
    expect(lists(client)).toEqual(original);
    expect(store.leads.get(card.id)?.stage).toBe("new");
    expect(toasts[0]?.type).toBe("error");
    expect(toasts[0]?.actionProps?.children).toBe("Retry");
    store.force("leads.update", null);
    press(toasts[0]);
    await settled(client);
    expect(store.leads.get(card.id)?.stage).toBe("won");
  });

  it("the detail cache follows a move", async () => {
    const client = await boardClient();
    const card = (await api.listLeads({ stage: "qualified" })).items[0] as LeadCard;
    await client.fetchQuery(leadDetailQuery(env, card.id));
    await mover(client).observer.mutate({ card, to: "booked", via: "drawer" });
    expect(client.getQueryData<{ stage: string }>(leadKeys.detail(card.id))?.stage).toBe("booked");
  });
});
