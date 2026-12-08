/**
 * `@orvix-ai-crm/ui/build`: the DOM-free, build-time half of the package (Node: the platform's
 * theme plugin, scripts, tests). The browser runtime is the main entry.
 */
export { APPEARANCE_SCRIPT, APPEARANCE_SCRIPT_CSP_HASH } from "./appearance/head-script";
export {
  APPEARANCE_DEFAULTS,
  APPEARANCE_OPTIONS,
  APPEARANCE_STORAGE_KEY,
  type Appearance,
  appearanceAttributes,
  parseAppearance,
} from "./appearance/preferences";
export {
  FALLBACK_REFERENCE,
  FONT_LICENSES,
  FONT_PACKAGES,
  FONT_STACKS,
  fallbackOverrides,
  PRELOAD_FONT_STEMS,
} from "./fonts/fonts";
export { HEADING_TOKENS, scopeCss, statusCss, type ThemeScope, themeCss } from "./theme/theme-css";
