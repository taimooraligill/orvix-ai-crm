import {
  Contact,
  Currency,
  InsightsScope,
  LeadStage,
  ResourceKind,
  TimeZone,
  WeeklyHours,
} from "@orvix-ai-crm/contracts";
import * as z from "zod";
import { duplicates, FieldSpec, filterKind } from "./fields";
import {
  copyText,
  FieldKey,
  HexColor,
  PLURAL_FORMS,
  PluralLabel,
  relativePath,
  Slug,
} from "./primitives";
import { countWords, isCanonicalLocale, pluralCategories } from "./text";

/**
 * VerticalConfig and AgencyConfig (PLAN C2.6, ADR-0012, ADR-0013).
 * Field shapes are checked first; cross-field rules (word counts, plural forms, references
 * between services, resources and fields) run once the shapes are valid.
 */

// ── Copy (design-system §12, U6) ────────────────────────────────────────────────────────────

/** Copy limits: characters are graphemes, words are `Intl.Segmenter` words in the config's locale. */
export const COPY_LIMITS = {
  heroEyebrow: { chars: 32 },
  heroHeadline: { chars: 60, words: 8 },
  heroSubhead: { chars: 160 },
  valueProps: { min: 3, max: 4 },
  valuePropTitle: { chars: 32 },
  valuePropBody: { chars: 90 },
  faqs: { min: 3, max: 8 },
  faqQuestion: { chars: 80 },
  faqAnswer: { chars: 280 },
  ctaHeadline: { chars: 60, words: 8 },
  button: { chars: 24, words: 3 },
} as const;

const L = COPY_LIMITS;
const Button = copyText(L.button.chars);

export const CopySchema = z.strictObject({
  hero: z.strictObject({
    eyebrow: copyText(L.heroEyebrow.chars).optional(),
    headline: copyText(L.heroHeadline.chars),
    subhead: copyText(L.heroSubhead.chars),
    primaryAction: Button,
    secondaryAction: Button.optional(),
  }),
  valueProps: z
    .array(
      z.strictObject({
        title: copyText(L.valuePropTitle.chars),
        body: copyText(L.valuePropBody.chars),
      }),
    )
    .min(L.valueProps.min)
    .max(L.valueProps.max),
  faq: z
    .array(
      z.strictObject({
        question: copyText(L.faqQuestion.chars),
        answer: copyText(L.faqAnswer.chars),
      }),
    )
    .min(L.faqs.min)
    .max(L.faqs.max),
  cta: z.strictObject({ headline: copyText(L.ctaHeadline.chars), action: Button }),
});
export type Copy = z.infer<typeof CopySchema>;

/** Every copy string with its path, for word limits and voice warnings. */
export function copyEntries(copy: Copy): { path: (string | number)[]; text: string }[] {
  const entries: { path: (string | number)[]; text: string }[] = [];
  const add = (path: (string | number)[], text: string | undefined) => {
    if (text !== undefined) entries.push({ path, text });
  };
  add(["hero", "eyebrow"], copy.hero.eyebrow);
  add(["hero", "headline"], copy.hero.headline);
  add(["hero", "subhead"], copy.hero.subhead);
  add(["hero", "primaryAction"], copy.hero.primaryAction);
  add(["hero", "secondaryAction"], copy.hero.secondaryAction);
  copy.valueProps.forEach((prop, i) => {
    add(["valueProps", i, "title"], prop.title);
    add(["valueProps", i, "body"], prop.body);
  });
  copy.faq.forEach((item, i) => {
    add(["faq", i, "question"], item.question);
    add(["faq", i, "answer"], item.answer);
  });
  add(["cta", "headline"], copy.cta.headline);
  add(["cta", "action"], copy.cta.action);
  return entries;
}

const WORD_LIMITS: { match: (path: (string | number)[]) => boolean; words: number }[] = [
  { match: (p) => p[0] === "hero" && p[1] === "headline", words: L.heroHeadline.words },
  { match: (p) => p[0] === "cta" && p[1] === "headline", words: L.ctaHeadline.words },
  { match: (p) => /Action$/.test(String(p[1])) || p[1] === "action", words: L.button.words },
];

function checkCopy(copy: Copy, locale: string, ctx: z.RefinementCtx, base: (string | number)[]) {
  for (const { path, text } of copyEntries(copy)) {
    const limit = WORD_LIMITS.find((rule) => rule.match(path));
    if (limit === undefined) continue;
    const words = countWords(text, locale);
    if (words > limit.words) {
      ctx.addIssue({
        code: "custom",
        path: [...base, ...path],
        message: `must be at most ${limit.words} words (has ${words})`,
      });
    }
  }
  unique(
    ctx,
    [...base, "valueProps"],
    "title",
    copy.valueProps.map((p) => p.title.toLowerCase()),
  );
  unique(
    ctx,
    [...base, "faq"],
    "question",
    copy.faq.map((f) => f.question.toLowerCase()),
  );
}

// ── Brand (ADR-0012) ────────────────────────────────────────────────────────────────────────

export const BrandSchema = z
  .strictObject({
    name: copyText(40),
    logo: z.strictObject({
      /** Inline SVG mark, relative to the config folder. Text stays out of images. */
      mark: relativePath(".svg"),
      /** Favicon / app-icon variant. */
      tile: relativePath(".svg").optional(),
      /** The visible name next to the mark, as text (bold lead, regular trail). */
      wordmark: z.strictObject({ lead: copyText(24), trail: copyText(24).optional() }),
    }),
    tokens: z.strictObject({
      primary: HexColor,
      secondary: HexColor,
      tint: HexColor,
      /** Optional dark-mode source; the generator falls back to `primary`. */
      primaryDark: HexColor.optional(),
      roundness: z.number().min(0).max(1),
      heading: z.enum(["sans", "serif"]),
    }),
  })
  .superRefine((brand, ctx) => {
    const { lead, trail } = brand.logo.wordmark;
    const visible = trail === undefined ? lead : `${lead} ${trail}`;
    if (visible !== brand.name) {
      ctx.addIssue({
        code: "custom",
        path: ["logo", "wordmark"],
        message: `must spell the brand name "${brand.name}" (WCAG 2.5.3 label in name), got "${visible}"`,
      });
    }
  });
export type Brand = z.infer<typeof BrandSchema>;

// ── Locale, currency, terminology ───────────────────────────────────────────────────────────

export const Locale = z
  .string()
  .refine(isCanonicalLocale, "must be a canonical BCP 47 locale tag such as `en-US`");

export const TERMS = ["lead", "booking", "resource", "catalogItem"] as const;
export const TerminologySchema = z.strictObject({
  lead: PluralLabel,
  booking: PluralLabel,
  resource: PluralLabel,
  catalogItem: PluralLabel,
});

/** Labels for the fixed lead stages (U2): verticals rename stages, never add or remove them. */
export const PipelineSchema = z.strictObject({ stages: z.record(LeadStage, copyText(24)) });

// ── Services and booking rules ──────────────────────────────────────────────────────────────

export const ServiceSchema = z.strictObject({
  key: Slug,
  name: copyText(48),
  description: copyText(160),
  durationMin: z.int().min(5).max(480).multipleOf(5),
  bufferMin: z.int().min(0).max(120).multipleOf(5),
  /** Minor units of the vertical's `currency` (the DB's `price_cents`). 0 = free; omitted = not shown. */
  priceCents: z.int().min(0).optional(),
});

// Moved to `@orvix-ai-crm/contracts` in 1.3 (U7), unchanged; re-exported so config's API is stable.
export {
  Currency,
  dayHoursProblems,
  TimeZone,
  WEEKDAYS,
  type WeeklyHours,
} from "@orvix-ai-crm/contracts";
/** The contracts' `WeeklyHours` under config's schema naming. */
export const WeeklyHoursSchema = WeeklyHours;

const DAYS_IN_MONTH = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const;
const oneOffDate = z.iso.date();

/** `YYYY-MM-DD` (one-off) or `MM-DD` (every year). */
export const HolidayDate = z.string().superRefine((value, ctx) => {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    if (!oneOffDate.safeParse(value).success) {
      ctx.addIssue({ code: "custom", message: "is not a real calendar date" });
    }
    return;
  }
  const recurring = /^(\d{2})-(\d{2})$/.exec(value);
  const month = Number(recurring?.[1]);
  const day = Number(recurring?.[2]);
  const maxDay = DAYS_IN_MONTH[month - 1];
  if (recurring === null || maxDay === undefined || day < 1 || day > maxDay) {
    ctx.addIssue({
      code: "custom",
      message: "must be YYYY-MM-DD (one-off) or MM-DD (every year), and a real date",
    });
  }
});

/** An avatar photo inside the vertical's `media/` folder (served at `/media/<key>/…`). */
const AvatarPath = relativePath().superRefine((value, ctx) => {
  if (!value.startsWith("media/")) {
    ctx.addIssue({ code: "custom", message: "must be inside the media/ folder" });
  }
  if (!/\.(?:avif|webp|jpe?g|png)$/.test(value)) {
    ctx.addIssue({ code: "custom", message: "must be an .avif, .webp, .jpg or .png image" });
  }
});

export const ResourceSchema = z.strictObject({
  key: Slug,
  name: copyText(48),
  kind: ResourceKind,
  /** Shown on slot pickers and approval cards, e.g. "Senior Buyer's Agent" (`resources.role_title`). */
  roleTitle: copyText(48).optional(),
  /**
   * A consented photo of a real team member (`resources.avatar_url`). Without one the UI draws a
   * monogram from the name and brand tokens (owner, 2026-12-08: demo agents use monograms).
   */
  avatar: AvatarPath.optional(),
  /** Service keys this resource can take. */
  services: z.array(Slug).min(1),
  /** Overrides `booking.weeklyHours` for this resource. */
  weeklyHours: WeeklyHoursSchema.optional(),
});

export const BookingSchema = z.strictObject({
  timezone: TimeZone,
  /** Slot starts align to the hour, so the step must divide 60. */
  slotStepMin: z.literal([5, 10, 15, 20, 30, 60]),
  leadTimeHours: z.int().min(0).max(168),
  /** Bounded to keep slot generation cheap. */
  horizonDays: z.int().min(1).max(60),
  weeklyHours: WeeklyHoursSchema,
  resources: z.array(ResourceSchema).min(1).max(20),
  holidays: z.array(z.strictObject({ date: HolidayDate, name: copyText(48) })).max(40),
});

// ── Catalog, qualification, agent ───────────────────────────────────────────────────────────

/** Fixed `catalog_items` columns (PLAN C2.1) that attribute keys must not shadow. */
export const RESERVED_CATALOG_KEYS = [
  "id",
  "tenantId",
  "title",
  "subtitle",
  "category",
  "price",
  "priceCents",
  "currency",
  "attributes",
  "summary",
  "description",
  "highlights",
  "location",
  "media",
  "priceInterval",
  "origin",
  "active",
  "createdAt",
  "updatedAt",
] as const;

/** Fixed `leads` columns (PLAN C2.1) that qualification keys must not shadow. */
export const RESERVED_LEAD_KEYS = [
  "id",
  "tenantId",
  "name",
  "email",
  "phone",
  "stage",
  "intent",
  "urgency",
  "budget",
  "budgetMin",
  "budgetMax",
  "budgetMinCents",
  "budgetMaxCents",
  "budgetMinWholeUnits",
  "budgetMaxWholeUnits",
  "budgetInterval",
  "currency",
  "score",
  "qualification",
  "source",
  "conversationId",
  "createdAt",
  "updatedAt",
] as const;

export const CatalogSchema = z.strictObject({
  categories: z
    .array(z.strictObject({ key: Slug, label: copyText(32) }))
    .min(1)
    .max(12),
  attributes: z.array(FieldSpec).min(1).max(24),
  /** Attribute keys shown on catalog cards, in order. */
  cardFields: z.array(FieldKey).min(1).max(4),
  /** Filterable keys: `price` (a fixed column) or number/integer/enum/multiEnum/boolean attributes. */
  filterFields: z.array(FieldKey).max(6),
  /**
   * Labels of the two price intervals (`PRICE_INTERVALS`), as the catalog's filters, sorts, table
   * and editor show them, e.g. "For sale" / "For rent" (ADR-0013 "Revision 1.10", ADR-0020 U2).
   */
  priceIntervals: z.strictObject({ one_time: copyText(24), month: copyText(24) }),
});

export const QualificationSchema = z.strictObject({ fields: z.array(FieldSpec).min(1).max(12) });

export const AgentSchema = z.strictObject({
  persona: copyText(60),
  /** Shown when the assistant opens (EU AI Act Art. 50(1); U5). */
  disclosure: copyText(80),
  escalationMessage: copyText(200),
  outOfScopeTopics: z.array(copyText(48)).min(1).max(12),
  /** Persona, scope and policy; placeholders such as `{{brand.name}}` are allowed (see prompt.ts). */
  systemPromptPath: relativePath(".md"),
});

export const SeedSchema = z.strictObject({
  docsDir: relativePath(),
  catalogFile: relativePath(".json"),
  leadsFile: relativePath(".json"),
  bookingsFile: relativePath(".json"),
});

export const EvalsSchema = z.strictObject({ casesFile: relativePath(".yaml") });

// ── Roots ───────────────────────────────────────────────────────────────────────────────────

// ── Landing page (1.7, ADR-0013 "Revision 1.7") ─────────────────────────────────────────────

export const SHOWCASE_LIMITS = {
  scenarios: { min: 1, max: 3 },
  scenarioLabel: { chars: 24, words: 3 },
  messages: { min: 2, max: 4 },
  listings: { min: 0, max: 2 },
} as const;

/**
 * What a vertical shows on the agency landing page (1.7): 1–3 scenario chips, each replaying the
 * opening of a seed lead's conversation, and up to 2 featured listings whose walkthrough clip
 * supplies a self-hosted still (no hotlinked photo on the landing page, D4). Keys are checked against the
 * seed by `white-label:validate` and `fixtures:validate`.
 */
export const ShowcaseSchema = z.strictObject({
  scenarios: z
    .array(
      z.strictObject({
        label: copyText(SHOWCASE_LIMITS.scenarioLabel.chars),
        lead: Slug,
        messages: z.int().min(SHOWCASE_LIMITS.messages.min).max(SHOWCASE_LIMITS.messages.max),
      }),
    )
    .min(SHOWCASE_LIMITS.scenarios.min)
    .max(SHOWCASE_LIMITS.scenarios.max),
  listings: z.array(Slug).min(SHOWCASE_LIMITS.listings.min).max(SHOWCASE_LIMITS.listings.max),
});
export type Showcase = z.infer<typeof ShowcaseSchema>;

export const LANDING_LIMITS = {
  seoTitle: { chars: 60 },
  seoDescription: { chars: 160 },
  trust: { min: 2, max: 3, chars: 32 },
  sectionLabel: { chars: 24, words: 3 },
  sectionHeadline: { chars: 60, words: 8 },
  sectionLede: { chars: 160 },
  steps: { min: 3, max: 4 },
  stepTitle: { chars: 32 },
  stepBody: { chars: 90 },
  verticals: { min: 1, max: 6 },
} as const;

const LL = LANDING_LIMITS;

/** The site's public origin: `https:`, a dotted host name, no path, query or trailing slash. */
export const SiteOrigin = z
  .string()
  .regex(
    /^https:\/\/(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,63}$/,
    "must be an https: origin such as `https://example.com` (no path or trailing slash)",
  );

const SectionHead = z.strictObject({
  /** The nav link and the section's eyebrow. */
  label: copyText(LL.sectionLabel.chars),
  headline: copyText(LL.sectionHeadline.chars),
  lede: copyText(LL.sectionLede.chars).optional(),
});

export const LANDING_SECTIONS = ["proof", "how", "demo", "faq"] as const;

export const LandingSchema = z.strictObject({
  seo: z.strictObject({
    title: copyText(LL.seoTitle.chars),
    description: copyText(LL.seoDescription.chars),
    siteUrl: SiteOrigin,
  }),
  trust: z.array(copyText(LL.trust.chars)).min(LL.trust.min).max(LL.trust.max),
  sections: z.strictObject({
    proof: SectionHead,
    how: SectionHead,
    demo: SectionHead,
    faq: SectionHead,
  }),
  steps: z
    .array(
      z.strictObject({ title: copyText(LL.stepTitle.chars), body: copyText(LL.stepBody.chars) }),
    )
    .min(LL.steps.min)
    .max(LL.steps.max),
  /** Featured demo verticals in display order (one today; the switcher arrives in 4.6). */
  verticals: z.array(Slug).min(LL.verticals.min).max(LL.verticals.max),
});
export type Landing = z.infer<typeof LandingSchema>;

/** Every landing string with its path (for word limits and voice warnings). */
export function landingEntries(landing: Landing): { path: (string | number)[]; text: string }[] {
  const entries: { path: (string | number)[]; text: string }[] = [
    { path: ["seo", "title"], text: landing.seo.title },
    { path: ["seo", "description"], text: landing.seo.description },
  ];
  landing.trust.forEach((text, i) => {
    entries.push({ path: ["trust", i], text });
  });
  for (const key of LANDING_SECTIONS) {
    const head = landing.sections[key];
    entries.push({ path: ["sections", key, "label"], text: head.label });
    entries.push({ path: ["sections", key, "headline"], text: head.headline });
    if (head.lede !== undefined) entries.push({ path: ["sections", key, "lede"], text: head.lede });
  }
  landing.steps.forEach((step, i) => {
    entries.push({ path: ["steps", i, "title"], text: step.title });
    entries.push({ path: ["steps", i, "body"], text: step.body });
  });
  return entries;
}

export const VerticalConfigSchema = z
  .strictObject({
    key: Slug,
    /**
     * A demo or a client's own site (1.13, ADR-0023). Required, so nobody ships a client's site as
     * a demo or the other way round by forgetting it. The notice about personal data, the booking
     * form's sample details and the Insights totals' words follow it.
     */
    site: InsightsScope,
    /** What a demo's booking form opens with; the seed validator checks it like a seed client. */
    sampleContact: Contact.optional(),
    locale: Locale,
    currency: Currency,
    brand: BrandSchema,
    copy: CopySchema,
    terminology: TerminologySchema,
    pipeline: PipelineSchema,
    services: z.array(ServiceSchema).min(1).max(12),
    booking: BookingSchema,
    catalog: CatalogSchema,
    qualification: QualificationSchema,
    agent: AgentSchema,
    seed: SeedSchema,
    evals: EvalsSchema,
    showcase: ShowcaseSchema,
  })
  .superRefine(checkVertical);
export type VerticalConfig = z.infer<typeof VerticalConfigSchema>;

/** The agency (Orvix Systems) layer: brand, landing copy and landing page (1.7). */
export const AgencyConfigSchema = z
  .strictObject({ locale: Locale, brand: BrandSchema, copy: CopySchema, landing: LandingSchema })
  .superRefine(checkAgency);
export type AgencyConfig = z.infer<typeof AgencyConfigSchema>;

/** Identity helpers: full type checking and autocompletion in config files, no runtime cost. */
export const defineVertical = (config: VerticalConfig): VerticalConfig => config;
export const defineAgency = (config: AgencyConfig): AgencyConfig => config;

/**
 * Cross-field rules. Zod still runs these when a field refinement (not a shape check) has
 * failed, so every rule must tolerate refined-invalid values: locale-dependent rules are
 * skipped when the locale itself is invalid (it is reported by `Locale`).
 */
function checkVertical(config: VerticalConfig, ctx: z.RefinementCtx) {
  if (isCanonicalLocale(config.locale)) checkLocaleRules(config, ctx);
  checkReferences(config, ctx);
  if (config.site === "demo" && config.sampleContact === undefined) {
    issue(ctx, ["sampleContact"], "is required on a demo: the booking form opens with it");
  }
  if (config.site === "business" && config.sampleContact !== undefined) {
    issue(
      ctx,
      ["sampleContact"],
      "must be left out on a business site: its customers would book with sample details",
    );
  }
}

function checkAgency(config: AgencyConfig, ctx: z.RefinementCtx) {
  if (isCanonicalLocale(config.locale)) {
    checkCopy(config.copy, config.locale, ctx, ["copy"]);
    const limits: [(p: (string | number)[]) => boolean, number][] = [
      [(p) => p[0] === "sections" && p[2] === "headline", LL.sectionHeadline.words],
      [(p) => p[0] === "sections" && p[2] === "label", LL.sectionLabel.words],
    ];
    for (const { path, text } of landingEntries(config.landing)) {
      const limit = limits.find(([match]) => match(path))?.[1];
      if (limit === undefined) continue;
      const count = countWords(text, config.locale);
      if (count > limit) {
        issue(ctx, ["landing", ...path], `must be at most ${limit} words (has ${count})`);
      }
    }
  }
  unique(ctx, ["landing", "verticals"], undefined, config.landing.verticals);
  unique(
    ctx,
    ["landing", "steps"],
    "title",
    config.landing.steps.map((step) => lower(step.title)),
  );
}

function checkLocaleRules(config: VerticalConfig, ctx: z.RefinementCtx) {
  checkCopy(config.copy, config.locale, ctx, ["copy"]);
  config.showcase.scenarios.forEach((scenario, i) => {
    const count = countWords(scenario.label, config.locale);
    if (count > SHOWCASE_LIMITS.scenarioLabel.words) {
      issue(
        ctx,
        ["showcase", "scenarios", i, "label"],
        `must be at most ${SHOWCASE_LIMITS.scenarioLabel.words} words (has ${count})`,
      );
    }
  });

  // Terminology, and every field's count noun, carry exactly the plural forms the locale uses.
  const needed = new Set(pluralCategories(config.locale));
  const checkForms = (label: PluralLabel, path: (string | number)[]) => {
    for (const form of PLURAL_FORMS) {
      const present = label[form] !== undefined;
      if (needed.has(form) && !present) {
        issue(ctx, [...path, form], `is required: ${config.locale} uses the "${form}" plural form`);
      } else if (!needed.has(form) && present) {
        issue(ctx, [...path, form], `is not a plural form ${config.locale} uses; remove it`);
      }
    }
  };
  for (const term of TERMS) checkForms(config.terminology[term], ["terminology", term]);
  config.catalog.attributes.forEach((field, i) => {
    if ("countNoun" in field && field.countNoun) {
      checkForms(field.countNoun, ["catalog", "attributes", i, "countNoun"]);
    }
  });
  config.qualification.fields.forEach((field, i) => {
    if ("countNoun" in field && field.countNoun) {
      checkForms(field.countNoun, ["qualification", "fields", i, "countNoun"]);
    }
  });
}

function checkReferences(config: VerticalConfig, ctx: z.RefinementCtx) {
  const scenarios = config.showcase.scenarios;
  unique(
    ctx,
    ["showcase", "scenarios"],
    "label",
    scenarios.map((s) => lower(s.label)),
  );
  unique(
    ctx,
    ["showcase", "scenarios"],
    "lead",
    scenarios.map((s) => s.lead),
  );
  unique(ctx, ["showcase", "listings"], undefined, config.showcase.listings);
  const stages = Object.entries(config.pipeline.stages);
  for (const [index, label] of duplicates(stages.map(([, label]) => lower(label)))) {
    issue(ctx, ["pipeline", "stages", stages[index]?.[0] ?? index], `duplicate label "${label}"`);
  }
  unique(
    ctx,
    ["services"],
    "key",
    config.services.map((s) => s.key),
  );
  unique(
    ctx,
    ["booking", "resources"],
    "key",
    config.booking.resources.map((r) => r.key),
  );
  unique(
    ctx,
    ["booking", "holidays"],
    "date",
    config.booking.holidays.map((h) => h.date),
  );
  unique(ctx, ["agent", "outOfScopeTopics"], undefined, config.agent.outOfScopeTopics.map(lower));

  // Resources reference real services, and every service can actually be booked.
  const serviceKeys = new Set(config.services.map((s) => s.key));
  const bookable = new Set<string>();
  config.booking.resources.forEach((resource, r) => {
    const base = ["booking", "resources", r];
    unique(ctx, [...base, "services"], undefined, resource.services);
    const hours = resource.weeklyHours ?? config.booking.weeklyHours;
    const open = Object.values(hours).some((day) => day.length > 0);
    if (!open) issue(ctx, base, "has no opening hours on any day");
    resource.services.forEach((key, s) => {
      if (!serviceKeys.has(key)) issue(ctx, [...base, "services", s], `unknown service "${key}"`);
      else if (open) bookable.add(key);
    });
  });
  config.services.forEach((service, s) => {
    if (!bookable.has(service.key)) {
      issue(
        ctx,
        ["services", s],
        `"${service.key}" has no resource with opening hours that offers it`,
      );
    }
  });

  if (config.booking.leadTimeHours >= config.booking.horizonDays * 24) {
    issue(ctx, ["booking", "leadTimeHours"], "must be shorter than the booking horizon");
  }

  // Catalog fields.
  const { catalog } = config;
  unique(
    ctx,
    ["catalog", "categories"],
    "key",
    catalog.categories.map((c) => c.key),
  );
  checkFieldList(
    ctx,
    ["catalog", "attributes"],
    catalog.attributes,
    RESERVED_CATALOG_KEYS,
    "catalog_items",
  );
  const attributes = new Map(catalog.attributes.map((field) => [field.key, field]));
  unique(ctx, ["catalog", "cardFields"], undefined, catalog.cardFields);
  catalog.cardFields.forEach((key, i) => {
    if (!attributes.has(key))
      issue(ctx, ["catalog", "cardFields", i], `unknown attribute "${key}"`);
  });
  unique(ctx, ["catalog", "filterFields"], undefined, catalog.filterFields);
  catalog.filterFields.forEach((key, i) => {
    if (key === "price") return;
    const field = attributes.get(key);
    if (field === undefined) {
      issue(ctx, ["catalog", "filterFields", i], `unknown attribute "${key}" (or use "price")`);
    } else if (filterKind(field) === undefined) {
      issue(
        ctx,
        ["catalog", "filterFields", i],
        `"${key}" is a ${field.type} field and can't be a filter`,
      );
    }
  });

  // Word counts need a valid locale (an invalid one is reported by the locale rules).
  if (isCanonicalLocale(config.locale)) {
    for (const interval of ["one_time", "month"] as const) {
      const label = catalog.priceIntervals?.[interval];
      if (typeof label === "string" && countWords(label, config.locale) > 3) {
        issue(ctx, ["catalog", "priceIntervals", interval], "must be at most 3 words");
      }
    }
  }
  if (
    catalog.priceIntervals !== undefined &&
    catalog.priceIntervals.one_time === catalog.priceIntervals.month
  ) {
    issue(ctx, ["catalog", "priceIntervals", "month"], "must differ from the one_time label");
  }

  // Qualification fields: always nullable, so `optional` is meaningless there.
  const qualification = config.qualification.fields;
  checkFieldList(ctx, ["qualification", "fields"], qualification, RESERVED_LEAD_KEYS, "leads");
  qualification.forEach((field, i) => {
    if (field.optional) {
      issue(
        ctx,
        ["qualification", "fields", i, "optional"],
        "qualification fields are always nullable; remove it",
      );
    }
  });
}

function checkFieldList(
  ctx: z.RefinementCtx,
  base: (string | number)[],
  fields: readonly FieldSpec[],
  reserved: readonly string[],
  table: string,
) {
  unique(
    ctx,
    base,
    "key",
    fields.map((f) => f.key),
  );
  fields.forEach((field, i) => {
    if (reserved.includes(field.key)) {
      issue(
        ctx,
        [...base, i, "key"],
        `"${field.key}" is a fixed ${table} column; pick another key`,
      );
    }
  });
}

function unique(
  ctx: z.RefinementCtx,
  base: (string | number)[],
  property: string | undefined,
  values: readonly string[],
) {
  for (const [index, value] of duplicates(values)) {
    issue(
      ctx,
      property === undefined ? [...base, index] : [...base, index, property],
      `duplicate "${value}"`,
    );
  }
}

function issue(ctx: z.RefinementCtx, path: (string | number)[], message: string) {
  ctx.addIssue({ code: "custom", path, message });
}

const lower = (value: string) => value.toLowerCase();
