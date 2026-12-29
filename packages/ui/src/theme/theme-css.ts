import { type BrandTheme, DATA_COLORS, STATUS_COLORS, type TokenMap } from "@orvix-ai-crm/core";

/**
 * Generated theme → CSS (ADR-0012 revision 1.5). Each brand scope is a `data-preset` block that
 * defines the complete token set for light and dark, plus its roundness and heading tokens, so a
 * nested scope re-themes exactly its subtree and nothing leaks from an outer scope. Runs at build
 * time (the platform's theme plugin) and in tests; no colour maths ships to the browser.
 */

export type HeadingStyle = "sans" | "serif";

export interface ThemeScope {
  /** `data-preset` value: `agency`, a vertical key, or a preset key (preview builds only). */
  readonly key: string;
  readonly theme: BrandTheme;
  /** 0–1 (brand.tokens.roundness). */
  readonly roundness: number;
  readonly heading: HeadingStyle;
}

const SCOPE_KEY = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const TOKEN_NAME = /^--[a-z0-9]+(?:-[a-z0-9]+)*$/;
const TOKEN_VALUE = /^(?:#[0-9a-f]{6}|rgba\(\d{1,3},\d{1,3},\d{1,3},(?:0?\.\d+|0|1)\))$/;

/** Classic (serif) or Modern (sans) headings (design-system §7). */
export const HEADING_TOKENS: Readonly<Record<HeadingStyle, Readonly<Record<string, string>>>> = {
  serif: {
    "--heading-font": "var(--font-serif)",
    "--heading-weight": "560",
    "--heading-tracking": "-0.014em",
    "--hero-size": "clamp(2.9rem, 5.2vw, 4.7rem)",
  },
  sans: {
    "--heading-font": "var(--font-sans)",
    "--heading-weight": "680",
    "--heading-tracking": "-0.035em",
    "--hero-size": "clamp(2.6rem, 4.3vw, 3.9rem)",
  },
};

function block(selector: string, tokens: Readonly<Record<string, string>>): string {
  const lines = Object.entries(tokens).map(([name, value]) => {
    if (!TOKEN_NAME.test(name)) throw new Error(`Unsafe token name ${JSON.stringify(name)}`);
    return `  ${name}: ${value};`;
  });
  return `${selector} {\n${lines.join("\n")}\n}`;
}

function colourTokens(tokens: TokenMap): TokenMap {
  for (const [name, value] of Object.entries(tokens)) {
    if (!TOKEN_VALUE.test(value)) throw new Error(`Unexpected value for ${name}: ${value}`);
  }
  return tokens;
}

/**
 * CSS for the colours every brand shares: status (design-system §4) and data (§14). `--danger-text`
 * and the data colours follow the mode.
 */
export function statusCss(): string {
  return [
    block(":root", {
      "--success": STATUS_COLORS.success,
      "--danger": STATUS_COLORS.danger,
      "--warning": STATUS_COLORS.warning,
      "--replay": STATUS_COLORS.replay,
      "--live": STATUS_COLORS.live,
      "--danger-text": STATUS_COLORS.danger,
      "--data-1": DATA_COLORS.light[1],
      "--data-2": DATA_COLORS.light[2],
    }),
    block('[data-mode="dark"]', {
      "--danger-text": STATUS_COLORS.dangerTextDark,
      "--data-1": DATA_COLORS.dark[1],
      "--data-2": DATA_COLORS.dark[2],
    }),
  ].join("\n");
}

/** One scope's light block (also the default) and dark block. */
export function scopeCss(scope: ThemeScope): string {
  if (!SCOPE_KEY.test(scope.key)) throw new Error(`Unsafe scope key ${JSON.stringify(scope.key)}`);
  if (!(scope.roundness >= 0 && scope.roundness <= 1)) {
    throw new Error(`roundness must be 0–1 (got ${scope.roundness})`);
  }
  const s = `[data-preset="${scope.key}"]`;
  return [
    block(s, {
      "--round": String(scope.roundness),
      ...HEADING_TOKENS[scope.heading],
      ...colourTokens(scope.theme.light),
    }),
    block(`[data-mode="dark"]${s}, [data-mode="dark"] ${s}`, colourTokens(scope.theme.dark)),
  ].join("\n");
}

/** The whole generated stylesheet: status colours, then every scope in the given order. */
export function themeCss(scopes: readonly ThemeScope[]): string {
  const keys = new Set<string>();
  for (const { key } of scopes) {
    if (keys.has(key)) throw new Error(`Duplicate scope key "${key}"`);
    keys.add(key);
  }
  return `/* Generated from brand config by @orvix-ai-crm/core + @orvix-ai-crm/ui (ADR-0012). Do not edit. */\n${[statusCss(), ...scopes.map(scopeCss)].join("\n")}\n`;
}
