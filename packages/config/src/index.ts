/**
 * @orvix-ai-crm/config: VerticalConfig schema, loader, and validator CLI.
 * This entry point has no Node APIs, so the Worker, the DO and the SPA can import it.
 * Node-only file checks live in `@orvix-ai-crm/config/node`.
 */
export const PACKAGE_NAME = "@orvix-ai-crm/config";

export { type BrandSeeds, type PalettePreset, PRESETS } from "@orvix-ai-crm/core";
export { brandContrastProblems } from "./brand-theme";
export { fairHousingProblems } from "./fair-housing";
export {
  compileAttributes,
  compileQualification,
  FieldSpec,
  filterKind,
  qualificationJsonSchema,
} from "./fields";
export { promptPlaceholders, type RenderedPrompt, renderSystemPrompt } from "./prompt";
export {
  type AgencyConfig,
  AgencyConfigSchema,
  type Brand,
  BrandSchema,
  COPY_LIMITS,
  type Copy,
  CopySchema,
  copyEntries,
  dayHoursProblems,
  defineAgency,
  defineVertical,
  LANDING_LIMITS,
  LANDING_SECTIONS,
  type Landing,
  LandingSchema,
  landingEntries,
  RESERVED_CATALOG_KEYS,
  RESERVED_LEAD_KEYS,
  SHOWCASE_LIMITS,
  type Showcase,
  ShowcaseSchema,
  SiteOrigin,
  TERMS,
  type VerticalConfig,
  VerticalConfigSchema,
  WEEKDAYS,
  type WeeklyHours,
} from "./schema";
export {
  bookingReference,
  FIXTURE_NAMESPACE,
  type FixtureKind,
  fixtureId,
  type MaterializedSeed,
  materializeSeed,
  type SeedResult,
  seedContractProblems,
} from "./seed";
export {
  BookingFixture,
  BookingsFixtureFile,
  CatalogFixture,
  CatalogFixtureFile,
  type DocSection,
  ExceptionFixture,
  headingSlug,
  LeadFixture,
  LeadsFixtureFile,
  type ParsedDoc,
  parseSeedDoc,
  type SeedSource,
} from "./seed-files";
export {
  buildShowcase,
  type ShowcaseBooking,
  type ShowcaseFact,
  type ShowcaseListing,
  type ShowcaseMessage,
  type ShowcasePart,
  type ShowcaseResult,
  type ShowcaseScenario,
  type ShowcaseView,
  showcaseProblems,
} from "./showcase";
export { svgProblems } from "./svg";
export {
  copyTextProblems,
  copyVoiceWarnings,
  countGraphemes,
  countWords,
  isCanonicalLocale,
  localeDirection,
  pluralCategories,
} from "./text";
