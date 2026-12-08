import {
  BookingChannel,
  BookingStatus,
  CatalogMedia,
  CitationHandle,
  Email,
  ExceptionKind,
  LeadStage,
  LeadUrgency,
  LIMITS,
  Location,
  multiLine,
  PersonName,
  Phone,
  PriceInterval,
  Slug,
  singleLine,
  TimeOfDay,
  ToolName,
} from "@orvix-ai-crm/contracts";
import * as z from "zod";

/**
 * Seed fixture files (ADR-0015): `seed/catalog.json`, `seed/leads.json`, `seed/bookings.json` and
 * `seed/docs/*.md` in each vertical folder. They are authoring formats, not wire shapes:
 *
 * - **Keys, not IDs.** Rows have a stable slug `key`; IDs are UUIDv5 of `vertical/kind/key`, so a
 *   copied vertical never collides and eval cases can cite `catalog:<key>` (U5).
 * - **Relative time.** Dates are offsets from "now" in the tenant's zone (`dayOffset` + `time`,
 *   `createdHoursAgo`), so the demo never goes stale (U6).
 * - **Whole currency units** for prices and budgets; the builder converts to minor units.
 * - Vertical-specific `attributes` and `qualification` are checked against the vertical's field
 *   lists by the builder (they depend on the config).
 */

const DaysAgo = z.int().min(0).max(3650);
const HoursAgo = z.int().min(0).max(87_600);
const WholeUnits = z.int().min(0).max(1_000_000_000);

/** A dictionary checked later against the vertical's field list. */
const FieldValues = z.record(z.string(), z.unknown());

// ── seed/catalog.json ─────────────────────────────────────────────────────────────────────────

export const CatalogFixture = z.strictObject({
  key: Slug,
  title: singleLine(120),
  subtitle: singleLine(120).nullable(),
  category: Slug,
  /** Whole units of the tenant's currency: a sale price, or a monthly rent with `month`. */
  priceWholeUnits: WholeUnits,
  priceInterval: PriceInterval,
  summary: singleLine(280),
  description: multiLine(4000),
  highlights: z.array(singleLine(80)).max(8),
  location: Location.nullable(),
  /** Cover image first (1.4b: hotlinked photos, self-hosted clips; files checked by `checkMedia`). */
  media: CatalogMedia,
  attributes: FieldValues,
  active: z.boolean(),
  /** A flagship listing: leads the landing page; the only kind that may carry a walkthrough clip. */
  featured: z.boolean(),
  listedDaysAgo: DaysAgo,
  updatedDaysAgo: DaysAgo,
});
export type CatalogFixture = z.infer<typeof CatalogFixture>;

export const CatalogFixtureFile = z.strictObject({
  items: z.array(CatalogFixture).min(1).max(200),
});

// ── seed/leads.json ───────────────────────────────────────────────────────────────────────────

const FixtureCitationTarget = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("catalogItem"), item: Slug }),
  /** A section of a seed document: the file name without `.md`, and the `##` heading. */
  z.strictObject({ kind: z.literal("chunk"), doc: Slug, heading: singleLine(80) }),
]);

const FixtureMessage = z.strictObject({
  role: z.enum(["user", "assistant"]),
  /** `[[c1]]` markers must match `citations` exactly. */
  text: z.string().min(1).max(8000),
  citations: z
    .array(z.strictObject({ handle: CitationHandle, target: FixtureCitationTarget }))
    .max(20),
  toolCalls: z
    .array(z.strictObject({ name: ToolName, outcome: z.enum(["completed", "denied", "failed"]) }))
    .max(8),
  /** Minutes after the conversation started. */
  atMinute: z.int().min(0).max(1440),
});

export const LeadFixture = z.strictObject({
  key: Slug,
  name: PersonName.nullable(),
  email: Email.nullable(),
  phone: Phone.nullable(),
  stage: LeadStage,
  urgency: LeadUrgency.nullable(),
  intent: singleLine(200).nullable(),
  score: z.int().min(0).max(100).nullable(),
  budget: z
    .strictObject({
      minWholeUnits: WholeUnits.nullable(),
      maxWholeUnits: WholeUnits.nullable(),
      interval: PriceInterval,
    })
    .nullable(),
  /**
   * Any subset of the vertical's qualification fields; the rest are `null`. Date fields may be
   * relative to today (`"+45d"`, `"-3d"`).
   */
  qualification: FieldValues,
  createdHoursAgo: HoursAgo,
  updatedHoursAgo: HoursAgo,
  /** The conversation that produced the lead, shown as a labelled Replay transcript (U7). */
  conversation: z
    .strictObject({
      startedHoursAgo: HoursAgo,
      messages: z
        .array(FixtureMessage)
        .min(2)
        .max(LIMITS.turnsPerConversation * 4),
    })
    .nullable(),
});
export type LeadFixture = z.infer<typeof LeadFixture>;

export const LeadsFixtureFile = z.strictObject({ leads: z.array(LeadFixture).min(1).max(500) });

// ── seed/bookings.json ────────────────────────────────────────────────────────────────────────

/** Days from today in the tenant's zone. Never 0: a booking is upcoming (> 0) or past (< 0). */
const DayOffset = z
  .int()
  .min(-60)
  .max(60)
  .refine((offset) => offset !== 0, "must be positive (upcoming) or negative (past), not 0");

export const BookingFixture = z.strictObject({
  key: Slug,
  lead: Slug,
  resource: Slug,
  service: Slug,
  /** The listing the showing is for, if any. */
  property: Slug.nullable(),
  /** Rolled away from today to the nearest day the resource is open at `time`. */
  dayOffset: DayOffset,
  time: TimeOfDay,
  status: BookingStatus,
  channel: BookingChannel,
  createdHoursAgo: HoursAgo,
});
export type BookingFixture = z.infer<typeof BookingFixture>;

export const ExceptionFixture = z
  .strictObject({
    key: Slug,
    resource: Slug,
    /** `blackout` rolls to the nearest open day; `extra` to the nearest fully closed day. */
    kind: ExceptionKind,
    dayOffset: z.int().min(0).max(60),
    from: TimeOfDay,
    to: TimeOfDay,
    note: singleLine(80).nullable(),
  })
  .refine((exception) => exception.from < exception.to, {
    message: "must end after it starts",
    path: ["to"],
  });
export type ExceptionFixture = z.infer<typeof ExceptionFixture>;

export const BookingsFixtureFile = z.strictObject({
  bookings: z.array(BookingFixture).max(100),
  exceptions: z.array(ExceptionFixture).max(50),
});

// ── seed/docs/*.md ────────────────────────────────────────────────────────────────────────────

/** Raw seed files as read from a vertical folder (Node) or bundled by Vite (browser mocks). */
export interface SeedSource {
  catalog: unknown;
  leads: unknown;
  bookings: unknown;
  /** `seed/docs/<file>.md`, sorted by file name. */
  docs: readonly { file: string; content: string }[];
}

export interface DocSection {
  /** `[document title]` for the intro, `[title, "## heading"]` for a section. */
  headingPath: string[];
  content: string;
}

export interface ParsedDoc {
  title: string;
  sections: DocSection[];
}

/**
 * Split a seed document into its intro and `##` sections. This is the fixture and mock preview
 * chunker only; the real chunker (token windows, deeper heading paths) arrives in step 3.2.
 */
export function parseSeedDoc(content: string): ParsedDoc | string {
  const lines = content.replaceAll("\r\n", "\n").split("\n");
  const first = lines[0] ?? "";
  if (!first.startsWith("# ")) return "must start with a `# Title` line";
  const title = first.slice(2).trim();
  if (title === "") return "must have a title after `# `";

  const sections: DocSection[] = [];
  let heading: string | null = null;
  let buffer: string[] = [];
  const flush = () => {
    const text = buffer.join("\n").trim();
    if (text !== "") {
      sections.push({
        headingPath: heading === null ? [title] : [title, heading],
        content: heading === null ? text : `## ${heading}\n\n${text}`,
      });
    }
    buffer = [];
  };
  for (const line of lines.slice(1)) {
    if (line.startsWith("## ")) {
      flush();
      heading = line.slice(3).trim();
    } else if (line.startsWith("# ")) {
      return "must have only one `# Title` line";
    } else {
      buffer.push(line);
    }
  }
  flush();
  return { title, sections };
}

/** `Rescheduling and cancellation` → `rescheduling-and-cancellation` (eval citation keys). */
export function headingSlug(heading: string): string {
  return heading
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}
