/**
 * @orvix-ai-crm/config: VerticalConfig schema, loader, and validator CLI.
 * This entry point has no Node APIs, so the Worker, the DO and the SPA can import it.
 * Node-only file checks live in `@orvix-ai-crm/config/node`.
 */
export const PACKAGE_NAME = "@orvix-ai-crm/config";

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
  RESERVED_CATALOG_KEYS,
  RESERVED_LEAD_KEYS,
  TERMS,
  type VerticalConfig,
  VerticalConfigSchema,
  WEEKDAYS,
  type WeeklyHours,
} from "./schema";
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
