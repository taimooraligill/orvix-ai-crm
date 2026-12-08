/**
 * @orvix-ai-crm/ui: theme CSS from generated tokens, the appearance runtime and head script, font
 * facts (1.5a); shadcn/Base UI primitives and the craft layer (1.5b). Styles: `./styles/*.css`.
 */
export const PACKAGE_NAME = "@orvix-ai-crm/ui";

export {
  applyAppearance,
  readAppearance,
  resolvedMode,
  setAppearance,
  startAppearance,
  subscribeAppearance,
} from "./appearance/appearance";
export { APPEARANCE_SCRIPT, APPEARANCE_SCRIPT_CSP_HASH } from "./appearance/head-script";
export {
  APPEARANCE_DEFAULTS,
  APPEARANCE_NAMES,
  APPEARANCE_OPTIONS,
  APPEARANCE_STORAGE_KEY,
  type Appearance,
  type AppearanceName,
  appearanceAttributes,
  parseAppearance,
  type ResolvedMode,
  resolveMode,
} from "./appearance/preferences";
export {
  FALLBACK_REFERENCE,
  type FallbackOverrides,
  FONT_LICENSES,
  FONT_PACKAGES,
  FONT_STACKS,
  type FontMetrics,
  fallbackOverrides,
  PRELOAD_FONT_STEMS,
} from "./fonts/fonts";
export {
  HEADING_TOKENS,
  type HeadingStyle,
  scopeCss,
  statusCss,
  type ThemeScope,
  themeCss,
} from "./theme/theme-css";
