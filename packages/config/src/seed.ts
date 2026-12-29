import {
  AvailabilityException,
  Booking,
  CatalogItem,
  citationMarkers,
  DocumentDetail,
  LeadDetail,
  Resource,
  Transcript,
  utf8ByteLength,
} from "@orvix-ai-crm/contracts";
import {
  addDays,
  formatTimeRangeLabel,
  localDateOf,
  minutesOfDay,
  uuidV5,
  weekdayOf,
  zonedTimeToEpochMs,
} from "@orvix-ai-crm/core";
import type * as z from "zod";
import { fairHousingProblems } from "./fair-housing";
import { compileAttributes, compileQualification, duplicates } from "./fields";
import type { VerticalConfig } from "./schema";
import {
  type BookingFixture,
  BookingsFixtureFile,
  CatalogFixtureFile,
  type ExceptionFixture,
  headingSlug,
  type LeadFixture,
  LeadsFixtureFile,
  parseSeedDoc,
  type SeedSource,
} from "./seed-files";

/**
 * Builds contract-shaped demo data from a vertical's seed files at a given "now" (ADR-0015).
 * Pure: the browser mocks (MSW), `pnpm fixtures:validate`, the seed script (2.2) and the tests all
 * call it, so they see the same rows. It never throws on bad fixtures: it returns every problem.
 */

/** UUIDv5 namespace for fixture IDs (generated once, 2026-12-08; never change it). */
export const FIXTURE_NAMESPACE = "0743e6d6-5452-4835-9cdd-45c448f4a261";

export type FixtureKind =
  | "tenant"
  | "resource"
  | "catalog"
  | "lead"
  | "booking"
  | "exception"
  | "document"
  | "chunk"
  | "conversation"
  | "message";

/** The stable ID of a fixture row: UUIDv5 of `vertical/kind/key` (U5). */
export function fixtureId(verticalKey: string, kind: FixtureKind, key: string): string {
  return uuidV5(FIXTURE_NAMESPACE, `${verticalKey}/${kind}/${key}`);
}

export interface MaterializedSeed {
  verticalKey: string;
  /** The seed tenant (guests read it until their first write creates a sandbox, C2.3). */
  tenantId: string;
  timeZone: string;
  locale: string;
  currency: string;
  /** The "now" the relative dates were resolved against. */
  now: string;
  resources: Resource[];
  catalog: CatalogItem[];
  /** IDs of the flagship listings (walkthrough clips, landing page). */
  featured: string[];
  leads: LeadDetail[];
  bookings: Booking[];
  exceptions: AvailabilityException[];
  documents: DocumentDetail[];
  conversations: Transcript[];
  /** Stable keys for eval citations and tests: `catalog:<key>`, `doc:<file>`, `chunk:<file>#<heading>`… */
  ids: Record<string, string>;
}

export type SeedResult = { ok: true; seed: MaterializedSeed } | { ok: false; errors: string[] };

const MINUTE = 60_000;
const HOUR = 3_600_000;
const DAY = 86_400_000;
/** How far a booking or exception may roll to find an open (or closed) day. */
const ROLL_DAYS = 14;
const FICTIONAL_EMAIL = /@example\.(?:com|net|org)$/i;
const REF_ALPHABET = "23456789ABCDEFGHJKMNPQRSTVWXYZ";

/** Resolve a vertical's seed files at `nowMs`. */
export function materializeSeed(
  config: VerticalConfig,
  source: SeedSource,
  nowMs: number,
): SeedResult {
  const errors: string[] = [];
  const v = config.key;
  const zone = config.booking.timezone;
  const id = (kind: FixtureKind, key: string) => fixtureId(v, kind, key);
  const iso = (ms: number) => new Date(ms).toISOString();
  const files = config.seed;

  const catalogFile = parseFile(CatalogFixtureFile, source.catalog, files.catalogFile, errors);
  const leadsFile = parseFile(LeadsFixtureFile, source.leads, files.leadsFile, errors);
  const bookingsFile = parseFile(BookingsFixtureFile, source.bookings, files.bookingsFile, errors);
  if (catalogFile === undefined || leadsFile === undefined || bookingsFile === undefined) {
    return { ok: false, errors };
  }
  uniqueKeys(catalogFile.items, `${files.catalogFile}: items`, errors);
  uniqueKeys(leadsFile.leads, `${files.leadsFile}: leads`, errors);
  uniqueKeys(bookingsFile.bookings, `${files.bookingsFile}: bookings`, errors);
  uniqueKeys(bookingsFile.exceptions, `${files.bookingsFile}: exceptions`, errors);

  const digits =
    new Intl.NumberFormat("en", { style: "currency", currency: config.currency }).resolvedOptions()
      .maximumFractionDigits ?? 2;
  const minor = (whole: number) => whole * 10 ** digits;

  // ── Resources (from the config) ──
  const resourceConfigs = new Map(config.booking.resources.map((r) => [r.key, r]));
  const resources: Resource[] = config.booking.resources.map((r) => ({
    id: id("resource", r.key),
    key: r.key,
    name: r.name,
    kind: r.kind,
    roleTitle: r.roleTitle ?? null,
    avatarUrl: r.avatar === undefined ? null : `/media/${v}/${r.avatar.slice("media/".length)}`,
    origin: "inherited",
    services: [...r.services],
    weeklyHours: r.weeklyHours ?? config.booking.weeklyHours,
  }));
  const resourceByKey = new Map(resources.map((r) => [r.key, r]));
  const services = new Map(config.services.map((s) => [s.key, s]));

  const isHoliday = (date: string) =>
    config.booking.holidays.some((h) => h.date === date || h.date === date.slice(5));
  const openIntervals = (resourceKey: string, date: string): [number, number][] => {
    const resource = resourceConfigs.get(resourceKey);
    if (resource === undefined || isHoliday(date)) return [];
    const hours = resource.weeklyHours ?? config.booking.weeklyHours;
    return hours[weekdayOf(date)].map(([from, to]) => [minutesOfDay(from), minutesOfDay(to)]);
  };
  const today = localDateOf(nowMs, zone);

  // ── Catalog ──
  const attributeSchema = compileAttributes(config.catalog.attributes);
  const categories = new Set(config.catalog.categories.map((c) => c.key));
  const catalog: CatalogItem[] = [];
  const catalogByKey = new Map<string, CatalogItem>();
  catalogFile.items.forEach((item, i) => {
    const at = `${files.catalogFile}: items[${i}] (${item.key})`;
    if (!categories.has(item.category)) {
      errors.push(`${at}.category: "${item.category}" is not one of the vertical's categories`);
    }
    const attributes = attributeSchema.safeParse(item.attributes);
    if (!attributes.success) pushIssues(errors, `${at}.attributes`, attributes.error);
    if (item.updatedDaysAgo > item.listedDaysAgo) {
      errors.push(`${at}.updatedDaysAgo: must not be earlier than listedDaysAgo`);
    }
    const texts: [string, string][] = [
      ["title", item.title],
      ["summary", item.summary],
      ["description", item.description],
      ...item.highlights.map((h, n): [string, string] => [`highlights[${n}]`, h]),
    ];
    if (item.subtitle !== null) texts.push(["subtitle", item.subtitle]);
    // Alt text is listing copy too: screen readers announce it and link previews show it (1.4b).
    for (const [n, image] of item.media.images.entries()) {
      texts.push([`media.images[${n}].alt`, image.alt]);
    }
    if (item.media.video !== null) texts.push(["media.video.alt", item.media.video.alt]);
    for (const [field, text] of texts) {
      for (const problem of fairHousingProblems(text)) errors.push(`${at}.${field}: ${problem}`);
    }
    const row: CatalogItem = {
      id: id("catalog", item.key),
      origin: "inherited",
      title: item.title,
      subtitle: item.subtitle,
      category: item.category,
      priceCents: minor(item.priceWholeUnits),
      priceInterval: item.priceInterval,
      summary: item.summary,
      description: item.description,
      highlights: item.highlights,
      location: item.location,
      media: item.media,
      attributes: item.attributes as CatalogItem["attributes"],
      active: item.active,
      currency: config.currency,
      createdAt: iso(nowMs - item.listedDaysAgo * DAY),
      updatedAt: iso(nowMs - item.updatedDaysAgo * DAY),
    };
    catalog.push(row);
    catalogByKey.set(item.key, row);
  });

  // ── Documents (seed/docs/*.md) and their preview chunks ──
  const documents: DocumentDetail[] = [];
  const chunkTargets = new Map<
    string,
    { chunkId: string; documentId: string; title: string; headingPath: string[] }
  >();
  const ids: Record<string, string> = {};
  source.docs.forEach((doc, i) => {
    const at = `${files.docsDir}/${doc.file}`;
    const stem = /^([a-z][a-z0-9]*(?:-[a-z0-9]+)*)\.md$/.exec(doc.file)?.[1];
    if (stem === undefined) {
      errors.push(`${at}: file names must be lowercase slugs ending in .md`);
      return;
    }
    const parsed = parseSeedDoc(doc.content);
    if (typeof parsed === "string") {
      errors.push(`${at}: ${parsed}`);
      return;
    }
    for (const problem of fairHousingProblems(doc.content)) errors.push(`${at}: ${problem}`);
    const documentId = id("document", stem);
    ids[`doc:${stem}`] = documentId;
    const chunks = parsed.sections.map((section, ordinal) => {
      const chunkId = id("chunk", `${stem}#${ordinal}`);
      const heading = section.headingPath[1];
      if (heading !== undefined) {
        const key = `${stem}#${heading}`;
        if (chunkTargets.has(key)) errors.push(`${at}: the heading "${heading}" is repeated`);
        chunkTargets.set(key, {
          chunkId,
          documentId,
          title: parsed.title,
          headingPath: section.headingPath,
        });
        ids[`chunk:${stem}#${headingSlug(heading)}`] = chunkId;
      }
      return {
        id: chunkId,
        ordinal,
        headingPath: section.headingPath,
        content: section.content,
        // A rough preview estimate (about 4 characters a token); the real count comes in 3.2.
        tokenCount: Math.ceil(section.content.length / 4),
      };
    });
    documents.push({
      id: documentId,
      origin: "inherited",
      title: parsed.title,
      sourceType: "seed",
      catalogItemId: null,
      status: "ready",
      chunkCount: chunks.length,
      bytes: utf8ByteLength(doc.content),
      createdAt: iso(nowMs - (60 + i) * DAY),
      updatedAt: iso(nowMs - (14 + i) * DAY),
      content: doc.content,
      chunks,
    });
  });

  // ── Leads (before bookings: bookings name their lead) ──
  const qualificationSchema = compileQualification(config.qualification.fields);
  const qualificationKeys = new Set(config.qualification.fields.map((f) => f.key));
  const leadByKey = new Map<string, LeadFixture>();
  for (const [i, lead] of leadsFile.leads.entries()) {
    const at = `${files.leadsFile}: leads[${i}] (${lead.key})`;
    leadByKey.set(lead.key, lead);
    for (const key of Object.keys(lead.qualification)) {
      if (!qualificationKeys.has(key)) {
        errors.push(`${at}.qualification.${key}: not a qualification field of this vertical`);
      }
    }
    const qualification = qualificationSchema.safeParse(fullQualification(config, lead, today));
    if (!qualification.success) pushIssues(errors, `${at}.qualification`, qualification.error);
    if (lead.budget !== null) {
      const { minWholeUnits: low, maxWholeUnits: high } = lead.budget;
      if (low === null && high === null) errors.push(`${at}.budget: set min, max or both`);
      if (low !== null && high !== null && low > high) {
        errors.push(`${at}.budget.minWholeUnits: must not exceed maxWholeUnits`);
      }
    }
    fictionalContact(errors, at, lead);
    if (lead.updatedHoursAgo > lead.createdHoursAgo) {
      errors.push(`${at}.updatedHoursAgo: must not be earlier than createdHoursAgo`);
    }
  }

  // The details a demo's booking form opens with (1.13): the same rules as a seed client's, and an
  // address of their own, because bookings match clients by email.
  const sample = config.sampleContact;
  if (sample !== undefined) {
    fictionalContact(errors, "sampleContact", sample);
    const same = leadsFile.leads.find(
      (lead) => lead.email?.toLowerCase() === sample.email.toLowerCase(),
    );
    if (same) {
      errors.push(
        `sampleContact.email: the seed client "${same.key}" has this address, so a visitor's booking would become theirs`,
      );
    }
  }

  // ── Bookings ──
  const bookings: Booking[] = [];
  const bookingKeys = new Map<string, string>();
  const refCodes = new Set<string>();
  for (const [i, fixture] of bookingsFile.bookings.entries()) {
    const at = `${files.bookingsFile}: bookings[${i}] (${fixture.key})`;
    const resource = resourceByKey.get(fixture.resource);
    const service = services.get(fixture.service);
    const lead = leadByKey.get(fixture.lead);
    const property = fixture.property === null ? null : catalogByKey.get(fixture.property);
    if (resource === undefined) errors.push(`${at}.resource: no resource "${fixture.resource}"`);
    if (service === undefined) errors.push(`${at}.service: no service "${fixture.service}"`);
    if (lead === undefined) errors.push(`${at}.lead: no lead "${fixture.lead}"`);
    if (property === undefined) errors.push(`${at}.property: no listing "${fixture.property}"`);
    if (resource === undefined || service === undefined || lead === undefined) continue;
    if (property === undefined) continue;
    if (!resource.services.includes(service.key)) {
      errors.push(`${at}.service: ${resource.key} doesn't take "${service.key}"`);
    }
    if (lead.name === null) errors.push(`${at}.lead: a lead with bookings needs a name`);

    const placed = placeBooking(fixture, service.durationMin, today, openIntervals, zone);
    if (placed === undefined) {
      errors.push(`${at}: no open ${fixture.time} slot within ${ROLL_DAYS} days of the offset`);
      continue;
    }
    const { startMs, endMs } = placed;
    if (fixture.dayOffset > 0 && startMs > nowMs + config.booking.horizonDays * DAY) {
      errors.push(`${at}.dayOffset: beyond the ${config.booking.horizonDays}-day booking horizon`);
    }
    if (fixture.dayOffset > 0 && property !== null && !property.active) {
      errors.push(`${at}.property: upcoming showings need an active listing`);
    }
    const createdMs = nowMs - fixture.createdHoursAgo * HOUR;
    if (createdMs >= startMs) errors.push(`${at}.createdHoursAgo: must be before the start time`);
    const bookingId = id("booking", fixture.key);
    const refCode = bookingReference(config.brand.name, bookingId);
    if (refCodes.has(refCode)) errors.push(`${at}: reference ${refCode} repeats; rename the key`);
    refCodes.add(refCode);
    bookingKeys.set(bookingId, fixture.key);
    bookings.push({
      id: bookingId,
      refCode,
      status: fixture.status,
      start: iso(startMs),
      end: iso(endMs),
      label: formatTimeRangeLabel(startMs, endMs, zone, config.locale),
      timeZone: zone,
      service: { key: service.key, name: service.name, durationMin: service.durationMin },
      resource: {
        id: resource.id,
        key: resource.key,
        name: resource.name,
        kind: resource.kind,
        roleTitle: resource.roleTitle,
        avatarUrl: resource.avatarUrl,
      },
      lead: { id: id("lead", lead.key), name: lead.name ?? "Unknown" },
      catalogItem: property === null ? null : { id: property.id, title: property.title },
      channel: fixture.channel,
      version: fixture.status === "cancelled" ? 2 : 1,
      createdAt: iso(createdMs),
      updatedAt: iso(
        fixture.status === "cancelled"
          ? createdMs + Math.floor((Math.min(nowMs, startMs) - createdMs) / 2)
          : createdMs,
      ),
    });
  }
  bookings.sort((a, b) => a.start.localeCompare(b.start));

  // No two confirmed bookings of one resource overlap, buffers included (the exclusion
  // constraint's rule, ADR-0003: `[start, end + buffer)`).
  const occupied = (booking: Booking) => {
    const buffer = services.get(booking.service.key)?.bufferMin ?? 0;
    return [Date.parse(booking.start), Date.parse(booking.end) + buffer * MINUTE] as const;
  };
  const confirmed = bookings.filter((b) => b.status === "confirmed");
  for (const [n, a] of confirmed.entries()) {
    for (const b of confirmed.slice(n + 1)) {
      if (a.resource.key !== b.resource.key) continue;
      const [aStart, aEnd] = occupied(a);
      const [bStart, bEnd] = occupied(b);
      if (aStart < bEnd && bStart < aEnd) {
        errors.push(
          `${files.bookingsFile}: bookings "${bookingKeys.get(a.id)}" and "${bookingKeys.get(b.id)}" overlap for ${a.resource.key} on ${a.label}`,
        );
      }
    }
  }

  // ── Availability exceptions ──
  const exceptions: AvailabilityException[] = [];
  for (const [i, fixture] of bookingsFile.exceptions.entries()) {
    const at = `${files.bookingsFile}: exceptions[${i}] (${fixture.key})`;
    const resource = resourceByKey.get(fixture.resource);
    if (resource === undefined) {
      errors.push(`${at}.resource: no resource "${fixture.resource}"`);
      continue;
    }
    const date = placeException(fixture, today, openIntervals, isHoliday);
    if (date === undefined) {
      errors.push(`${at}: no suitable day within ${ROLL_DAYS} days of the offset`);
      continue;
    }
    const startMs = zonedTimeToEpochMs(date, fixture.from, zone);
    const endMs = zonedTimeToEpochMs(date, fixture.to, zone);
    if (fixture.kind === "blackout") {
      for (const booking of confirmed) {
        const [bStart, bEnd] = occupied(booking);
        if (booking.resource.key === resource.key && bStart < endMs && startMs < bEnd) {
          errors.push(`${at}: blocks booking "${bookingKeys.get(booking.id)}" (${booking.label})`);
        }
      }
    }
    exceptions.push({
      id: id("exception", fixture.key),
      resourceId: resource.id,
      kind: fixture.kind,
      start: iso(startMs),
      end: iso(endMs),
      note: fixture.note,
    });
  }

  // ── Leads and their Replay transcripts ──
  const leads: LeadDetail[] = [];
  const conversations: Transcript[] = [];
  for (const [i, lead] of leadsFile.leads.entries()) {
    const at = `${files.leadsFile}: leads[${i}] (${lead.key})`;
    const leadId = id("lead", lead.key);
    const own = bookings.filter((b) => b.lead?.id === leadId);
    if (own.length > 20) errors.push(`${at}: at most 20 bookings per lead`);
    const upcoming = own.some((b) => b.status === "confirmed" && Date.parse(b.start) > nowMs);
    if (lead.stage === "booked" && !upcoming) {
      errors.push(`${at}.stage: "booked" leads need an upcoming confirmed booking`);
    }
    let conversationId: string | null = null;
    if (lead.conversation !== null) {
      conversationId = id("conversation", lead.key);
      const transcript = buildTranscript(
        lead,
        conversationId,
        leadId,
        nowMs,
        at,
        { catalogByKey, chunkTargets, id },
        errors,
      );
      if (transcript !== undefined) conversations.push(transcript);
    }
    leads.push({
      id: leadId,
      name: lead.name,
      email: lead.email,
      phone: lead.phone,
      stage: lead.stage,
      urgency: lead.urgency,
      intent: lead.intent,
      score: lead.score,
      budgetMinCents: lead.budget?.minWholeUnits == null ? null : minor(lead.budget.minWholeUnits),
      budgetMaxCents: lead.budget?.maxWholeUnits == null ? null : minor(lead.budget.maxWholeUnits),
      budgetInterval: lead.budget?.interval ?? null,
      currency: config.currency,
      source: "seed",
      createdAt: iso(nowMs - lead.createdHoursAgo * HOUR),
      updatedAt: iso(nowMs - lead.updatedHoursAgo * HOUR),
      qualification: fullQualification(config, lead, today) as LeadDetail["qualification"],
      conversationId,
      bookings: own,
    });
  }

  // ── Stable keys ──
  for (const item of catalogFile.items) ids[`catalog:${item.key}`] = id("catalog", item.key);
  for (const lead of leadsFile.leads) ids[`lead:${lead.key}`] = id("lead", lead.key);
  for (const b of bookingsFile.bookings) ids[`booking:${b.key}`] = id("booking", b.key);
  for (const r of resources) ids[`resource:${r.key}`] = r.id;

  const seed: MaterializedSeed = {
    verticalKey: v,
    tenantId: id("tenant", "seed"),
    timeZone: zone,
    locale: config.locale,
    currency: config.currency,
    now: iso(nowMs),
    resources,
    catalog,
    featured: catalogFile.items.filter((i) => i.featured).map((i) => id("catalog", i.key)),
    leads,
    bookings,
    exceptions,
    documents,
    conversations,
    ids,
  };
  errors.push(...seedContractProblems(seed));
  return errors.length > 0 ? { ok: false, errors } : { ok: true, seed };
}

/**
 * Every materialized row checked against its contract schema. Used by `materializeSeed` and by
 * tests of anything that changes rows (the MSW store).
 */
export function seedContractProblems(seed: MaterializedSeed): string[] {
  const problems: string[] = [];
  const check = (label: string, schema: z.ZodType, rows: readonly { id: string }[]) => {
    for (const row of rows) {
      const result = schema.safeParse(row);
      if (!result.success) pushIssues(problems, `${label} ${row.id}`, result.error);
    }
  };
  check("resource", Resource, seed.resources);
  check("catalog item", CatalogItem, seed.catalog);
  check("lead", LeadDetail, seed.leads);
  check("booking", Booking, seed.bookings);
  check("exception", AvailabilityException, seed.exceptions);
  check("document", DocumentDetail, seed.documents);
  check("transcript", Transcript, seed.conversations);
  return problems;
}

// ── Helpers ───────────────────────────────────────────────────────────────────────────────────

function parseFile<T>(
  schema: z.ZodType<T>,
  value: unknown,
  file: string,
  errors: string[],
): T | undefined {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  pushIssues(errors, file, result.error);
  return undefined;
}

function pushIssues(errors: string[], at: string, error: z.ZodError) {
  for (const issue of error.issues) {
    const path = issue.path
      .map((segment) => (typeof segment === "number" ? `[${segment}]` : `.${String(segment)}`))
      .join("");
    errors.push(`${at}${path}: ${issue.message}`);
  }
}

function uniqueKeys(rows: readonly { key: string }[], at: string, errors: string[]) {
  for (const [index, key] of duplicates(rows.map((row) => row.key))) {
    errors.push(`${at}[${index}].key: "${key}" is used twice`);
  }
}

const RELATIVE_DAY = /^([+-])(\d{1,3})d$/;

/**
 * Every qualification key present, `null` when the fixture doesn't say (LeadDetail rule). Date
 * fields may be written relative to today, e.g. `"+45d"`, so they never go stale (U6).
 */
function fullQualification(
  config: VerticalConfig,
  lead: LeadFixture,
  today: string,
): Record<string, unknown> {
  return Object.fromEntries(
    config.qualification.fields.map((field) => {
      const value = lead.qualification[field.key] ?? null;
      const relative =
        field.type === "date" && typeof value === "string" ? RELATIVE_DAY.exec(value) : null;
      if (relative === null) return [field.key, value];
      const days = Number(relative[2]) * (relative[1] === "-" ? -1 : 1);
      return [field.key, addDays(today, days)];
    }),
  );
}

/** Contacts in a demo reach nobody: reserved email domains and phone numbers only. */
function fictionalContact(
  errors: string[],
  at: string,
  { email, phone }: { email: string | null; phone: string | null },
): void {
  if (email !== null && !FICTIONAL_EMAIL.test(email)) {
    errors.push(`${at}.email: demo emails must use example.com, example.net or example.org`);
  }
  if (phone !== null && !isFictionalPhone(phone)) {
    errors.push(`${at}.phone: demo phones must use a 555-0100 to 555-0199 number`);
  }
}

/** NANP numbers reserved for fiction: 555-0100 to 555-0199 (any area code). US only until 4.5. */
function isFictionalPhone(phone: string): boolean {
  let digits = phone.replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("1")) digits = digits.slice(1);
  if (digits.length !== 10) return false;
  const line = Number(digits.slice(6));
  return digits.slice(3, 6) === "555" && line >= 100 && line <= 199;
}

/**
 * A booking reference such as `CR-7K3M9Q`: the brand's initials (never a hard-coded brand
 * literal) and six unambiguous characters derived from the booking ID. Shared by the fixtures and
 * the mocks; the booking service (2.5) may reuse it.
 */
export function bookingReference(brandName: string, bookingId: string): string {
  return `${brandInitials(brandName)}-${refSuffix(bookingId)}`;
}

/** `Cairnfield Realty` → `CR`. */
function brandInitials(name: string): string {
  const initials = name
    .split(/\s+/)
    .map((word) => word.normalize("NFKD").replace(/[^A-Za-z0-9]/g, "")[0] ?? "")
    .join("")
    .toUpperCase()
    .slice(0, 4);
  return initials.padEnd(2, "X");
}

/** Six characters from an unambiguous alphabet (no 0/O, 1/I/L, U), derived from the booking ID. */
function refSuffix(bookingId: string): string {
  const hex = bookingId.replaceAll("-", "");
  let out = "";
  for (let i = 0; i < 6; i++) {
    const value = Number.parseInt(hex.slice(i * 4, i * 4 + 4), 16);
    out += REF_ALPHABET[value % REF_ALPHABET.length];
  }
  return out;
}

type OpenIntervals = (resourceKey: string, date: string) => [number, number][];

/** Roll away from today until the resource is open for the whole appointment. */
function placeBooking(
  fixture: BookingFixture,
  durationMin: number,
  today: string,
  openIntervals: OpenIntervals,
  zone: string,
): { startMs: number; endMs: number } | undefined {
  const startMin = minutesOfDay(fixture.time);
  const endMin = startMin + durationMin;
  const step = fixture.dayOffset > 0 ? 1 : -1;
  for (let k = 0; k < ROLL_DAYS; k++) {
    const date = addDays(today, fixture.dayOffset + k * step);
    const fits = openIntervals(fixture.resource, date).some(
      ([from, to]) => startMin >= from && endMin <= to,
    );
    if (fits) {
      const startMs = zonedTimeToEpochMs(date, fixture.time, zone);
      return { startMs, endMs: startMs + durationMin * MINUTE };
    }
  }
  return undefined;
}

/** A blackout lands on an open day inside its hours; an `extra` opening on a closed day. */
function placeException(
  fixture: ExceptionFixture,
  today: string,
  openIntervals: OpenIntervals,
  isHoliday: (date: string) => boolean,
): string | undefined {
  const from = minutesOfDay(fixture.from);
  const to = minutesOfDay(fixture.to);
  for (let k = 0; k < ROLL_DAYS; k++) {
    const date = addDays(today, fixture.dayOffset + k);
    const open = openIntervals(fixture.resource, date);
    if (fixture.kind === "blackout" && open.some(([a, b]) => from >= a && to <= b)) return date;
    if (fixture.kind === "extra" && open.length === 0 && !isHoliday(date)) return date;
  }
  return undefined;
}

interface TranscriptRefs {
  catalogByKey: Map<string, CatalogItem>;
  chunkTargets: Map<
    string,
    { chunkId: string; documentId: string; title: string; headingPath: string[] }
  >;
  id: (kind: FixtureKind, key: string) => string;
}

function buildTranscript(
  lead: LeadFixture,
  conversationId: string,
  leadId: string,
  nowMs: number,
  at: string,
  refs: TranscriptRefs,
  errors: string[],
): Transcript | undefined {
  const conversation = lead.conversation;
  if (conversation === null) return undefined;
  const startMs = nowMs - conversation.startedHoursAgo * HOUR;
  const handleTargets = new Map<string, string>();
  let previousMinute = 0;
  const messages: Transcript["messages"] = [];
  for (const [n, message] of conversation.messages.entries()) {
    const where = `${at}.conversation.messages[${n}]`;
    if (message.atMinute < previousMinute) errors.push(`${where}.atMinute: must not go back`);
    previousMinute = message.atMinute;
    if (startMs + message.atMinute * MINUTE > nowMs) {
      errors.push(`${where}.atMinute: lies in the future; raise startedHoursAgo`);
    }
    if (message.role === "user" && (message.citations.length > 0 || message.toolCalls.length > 0)) {
      errors.push(`${where}: only assistant messages carry citations and tool calls`);
    }
    const markers = new Set([...message.text.matchAll(citationMarkers())].map((m) => m[1]));
    const cited = new Set(message.citations.map((c) => c.handle));
    if (markers.size !== cited.size || [...markers].some((h) => !cited.has(h as string))) {
      errors.push(`${where}: [[cN]] markers in the text must match the citations list`);
    }
    const citations: Transcript["messages"][number]["citations"] = [];
    for (const citation of message.citations) {
      const targetKey =
        citation.target.kind === "catalogItem"
          ? `catalog:${citation.target.item}`
          : `chunk:${citation.target.doc}#${citation.target.heading}`;
      const known = handleTargets.get(citation.handle);
      if (known !== undefined && known !== targetKey) {
        errors.push(`${where}: handle ${citation.handle} points at two different targets`);
      }
      handleTargets.set(citation.handle, targetKey);
      if (citation.target.kind === "catalogItem") {
        const item = refs.catalogByKey.get(citation.target.item);
        if (item === undefined) {
          errors.push(`${where}: no listing "${citation.target.item}"`);
          continue;
        }
        citations.push({
          handle: citation.handle,
          target: { kind: "catalogItem", catalogItemId: item.id, title: item.title },
        });
      } else {
        const chunk = refs.chunkTargets.get(`${citation.target.doc}#${citation.target.heading}`);
        if (chunk === undefined) {
          errors.push(
            `${where}: no section "## ${citation.target.heading}" in ${citation.target.doc}.md`,
          );
          continue;
        }
        citations.push({ handle: citation.handle, target: { kind: "chunk", ...chunk } });
      }
    }
    messages.push({
      id: refs.id("message", `${lead.key}#${n}`),
      role: message.role,
      text: message.text,
      citations,
      toolCalls: message.toolCalls,
      createdAt: new Date(startMs + message.atMinute * MINUTE).toISOString(),
    });
  }
  const targets = [...handleTargets.values()];
  if (new Set(targets).size !== targets.length) {
    errors.push(`${at}.conversation: one target has two handles; reuse the first handle`);
  }
  return {
    id: conversationId,
    mode: "replay",
    leadId,
    turnCount: messages.filter((m) => m.role === "user").length,
    messages,
    createdAt: new Date(startMs).toISOString(),
  };
}
