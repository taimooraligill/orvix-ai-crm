import type { VerticalConfig } from "./schema";
import { bookingReference, fixtureId } from "./seed";
import {
  type BookingFixture,
  BookingsFixtureFile,
  type CatalogFixture,
  CatalogFixtureFile,
  type LeadFixture,
  LeadsFixtureFile,
  type SeedSource,
} from "./seed-files";

/**
 * The landing-page showcase of a vertical (1.7, ADR-0013 "Revision 1.7", ADR-0017 "Revision 1.7"
 * §3): checked against the seed, and projected to display fields only. The projection carries no
 * email, phone or lead name, and listing media are the self-hosted clip stills (D4).
 */

export type ShowcasePart = { text: string } | { cite: number };

export interface ShowcaseBooking {
  service: string;
  resource: string;
  /** Local time of day, `HH:MM` (no date: the prerendered page must not depend on the build day). */
  time: string;
  reference: string;
}

export interface ShowcaseMessage {
  role: "user" | "assistant";
  parts: ShowcasePart[];
  /** A showcased listing this message cites (rendered as a card under it). */
  listing?: string;
  /** Set when the message completed a booking (rendered as the confirmation card). */
  booking?: ShowcaseBooking;
}

export interface ShowcaseScenario {
  label: string;
  messages: ShowcaseMessage[];
  /** Citation `n` (1-based, in order of first use) → its label. */
  citations: string[];
}

export interface ShowcaseFact {
  label: string;
  value: number | string;
  unit?: string;
  /** The noun after a count, in the locale's plural forms (1.10a). */
  countNoun?: Partial<Record<"zero" | "one" | "two" | "few" | "many", string>> & { other: string };
}

export interface ShowcaseListing {
  key: string;
  title: string;
  /** Whole units of the vertical's currency. */
  price: number;
  priceInterval: CatalogFixture["priceInterval"];
  place: string;
  facts: ShowcaseFact[];
  still: { webp: string; avif: string; alt: string };
  credit: { sourceName: string; sourceUrl: string; authorName: string | null } | null;
}

export interface ShowcaseView {
  key: string;
  locale: string;
  currency: string;
  scenarios: ShowcaseScenario[];
  listings: ShowcaseListing[];
}

export type ShowcaseResult = { ok: true; view: ShowcaseView } | { ok: false; errors: string[] };

const HANDLE = /\[\[(c\d+)\]\]/g;

/** Check `config.showcase` against the raw seed and build its display projection. */
export function buildShowcase(config: VerticalConfig, source: SeedSource): ShowcaseResult {
  const errors: string[] = [];
  const catalog = CatalogFixtureFile.safeParse(source.catalog);
  const leads = LeadsFixtureFile.safeParse(source.leads);
  const bookings = BookingsFixtureFile.safeParse(source.bookings);
  // Shape errors are reported by the seed check itself; the showcase needs parsed files.
  if (!catalog.success || !leads.success || !bookings.success) {
    return { ok: false, errors: ["showcase: the seed files must parse first"] };
  }
  const items = new Map(catalog.data.items.map((item) => [item.key, item]));
  const showcased = new Set(config.showcase.listings);

  const listings: ShowcaseListing[] = [];
  for (const [i, key] of config.showcase.listings.entries()) {
    const at = `showcase.listings[${i}]`;
    const item = items.get(key);
    if (item === undefined) {
      errors.push(`${at}: no seed listing "${key}"`);
      continue;
    }
    if (!item.active) {
      errors.push(`${at}: "${key}" is inactive`);
      continue;
    }
    const video = item.media.video;
    if (!video?.posterUrl?.startsWith(`/media/${config.key}/`)) {
      errors.push(
        `${at}: "${key}" needs a walkthrough clip with a self-hosted poster (/media/${config.key}/…)`,
      );
      continue;
    }
    listings.push({
      key,
      title: item.title,
      price: item.priceWholeUnits,
      priceInterval: item.priceInterval,
      place: item.location?.label ?? "",
      facts: cardFacts(config, item),
      still: {
        webp: video.posterUrl,
        avif: video.posterUrl.replace(/\.webp$/, ".avif"),
        alt: video.alt,
      },
      credit: video.credit
        ? {
            sourceName: video.credit.sourceName,
            sourceUrl: video.credit.sourceUrl,
            authorName: video.credit.authorName,
          }
        : null,
    });
  }

  const leadByKey = new Map(leads.data.leads.map((lead) => [lead.key, lead]));
  const scenarios: ShowcaseScenario[] = [];
  for (const [i, scenario] of config.showcase.scenarios.entries()) {
    const at = `showcase.scenarios[${i}]`;
    const lead = leadByKey.get(scenario.lead);
    if (lead === undefined) {
      errors.push(`${at}.lead: no seed lead "${scenario.lead}"`);
      continue;
    }
    const all = lead.conversation?.messages ?? [];
    if (all.length < scenario.messages) {
      errors.push(
        `${at}.messages: "${scenario.lead}" has ${all.length} message(s), fewer than ${scenario.messages}`,
      );
      continue;
    }
    const shown = all.slice(0, scenario.messages);
    if (shown[0]?.role !== "user") {
      errors.push(`${at}: the conversation must open with the visitor's message`);
      continue;
    }
    const handles: string[] = [];
    const citations: string[] = [];
    const messages: ShowcaseMessage[] = [];
    for (const message of shown) {
      const labels = new Map(
        message.citations.map((c) => [c.handle, citationLabel(config, c.target)]),
      );
      const parts: ShowcasePart[] = [];
      let last = 0;
      for (const match of message.text.matchAll(HANDLE)) {
        const handle = match[1] as string;
        if (match.index > last) parts.push({ text: message.text.slice(last, match.index) });
        let n = handles.indexOf(handle);
        if (n < 0) {
          handles.push(handle);
          citations.push(labels.get(handle) ?? "Source");
          n = handles.length - 1;
        }
        parts.push({ cite: n + 1 });
        last = match.index + match[0].length;
      }
      if (last < message.text.length) parts.push({ text: message.text.slice(last) });
      const out: ShowcaseMessage = { role: message.role, parts };
      const cited = message.citations.find(
        (c) => c.target.kind === "catalogItem" && showcased.has(c.target.item),
      );
      if (cited?.target.kind === "catalogItem") out.listing = cited.target.item;
      const booked = message.toolCalls.some(
        (t) => t.name === "book_appointment" && t.outcome === "completed",
      );
      if (booked) {
        const booking = bookingFor(config, lead, bookings.data.bookings);
        if (booking === undefined) {
          errors.push(
            `${at}: a shown message books a showing, but "${scenario.lead}" has no booking`,
          );
        } else out.booking = booking;
      }
      messages.push(out);
    }
    scenarios.push({ label: scenario.label, messages, citations });
  }

  if (errors.length > 0) return { ok: false, errors };
  return {
    ok: true,
    view: {
      key: config.key,
      locale: config.locale,
      currency: config.currency,
      scenarios,
      listings,
    },
  };
}

/** Problems only (for `white-label:validate` and `fixtures:validate`). */
export function showcaseProblems(config: VerticalConfig, source: SeedSource): string[] {
  const result = buildShowcase(config, source);
  return result.ok ? [] : result.errors;
}

type Target = NonNullable<
  LeadFixture["conversation"]
>["messages"][number]["citations"][number]["target"];

function citationLabel(config: VerticalConfig, target: Target): string {
  if (target.kind === "chunk") return target.heading ?? "Policy";
  return `${config.terminology.catalogItem.one ?? config.terminology.catalogItem.other} details`;
}

function cardFacts(config: VerticalConfig, item: CatalogFixture): ShowcaseFact[] {
  const facts: ShowcaseFact[] = [];
  const attributes = (item.attributes ?? {}) as Record<string, unknown>;
  for (const key of config.catalog.cardFields) {
    const spec = config.catalog.attributes.find((field) => field.key === key);
    const value = attributes[key];
    if (spec === undefined || value === undefined || value === null) continue;
    if (spec.type === "enum") {
      const option = spec.options.find((o) => o.value === value);
      if (option) facts.push({ label: spec.label, value: option.label });
    } else if (typeof value === "number" || typeof value === "string") {
      facts.push({
        label: spec.label,
        value,
        ...("unit" in spec && spec.unit ? { unit: spec.unit } : {}),
        ...("countNoun" in spec && spec.countNoun ? { countNoun: spec.countNoun } : {}),
      });
    }
  }
  return facts;
}

function bookingFor(
  config: VerticalConfig,
  lead: LeadFixture,
  bookings: readonly BookingFixture[],
): ShowcaseBooking | undefined {
  const fixture = bookings.find((b) => b.lead === lead.key && b.status === "confirmed");
  if (fixture === undefined) return undefined;
  const service = config.services.find((s) => s.key === fixture.service);
  const resource = config.booking.resources.find((r) => r.key === fixture.resource);
  if (service === undefined || resource === undefined) return undefined;
  return {
    service: service.name,
    resource: resource.name,
    time: fixture.time,
    reference: bookingReference(config.brand.name, fixtureId(config.key, "booking", fixture.key)),
  };
}
