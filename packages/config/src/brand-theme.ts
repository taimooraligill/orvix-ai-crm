import { type BrandThemeResult, describeCheck, generateBrandTheme } from "@orvix-ai-crm/core";
import type { Brand } from "./schema";

/**
 * The WCAG 2.2 AA brand gate (ADR-0012 §4): one error per pair the generator can't fit, naming
 * the mode, the pair and the measured ratio. Empty when the brand fits. `white-label:validate`
 * and the agency test run it; the platform's theme plugin fails the build on the same result.
 */
export function brandContrastProblems(
  tokens: Brand["tokens"],
  generate: (seeds: Brand["tokens"]) => BrandThemeResult = generateBrandTheme,
): string[] {
  const result = generate(tokens);
  if (result.ok) return [];
  return result.failures.map(
    (failure) =>
      `brand.tokens: ${describeCheck(failure)}; choose a different primary, secondary or tint seed`,
  );
}
