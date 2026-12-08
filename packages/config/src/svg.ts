/**
 * Conservative checks for brand SVGs (ADR-0013). Marks are inlined so they can use
 * `currentColor` and `--link`, which makes a client-supplied SVG a script-injection risk.
 * This is a deny-list for config review, not a sanitizer: anything active or external fails.
 */
const FORBIDDEN: readonly (readonly [RegExp, string])[] = [
  [/<!DOCTYPE|<!ENTITY/i, "DOCTYPE or ENTITY declarations"],
  [/<script\b/i, "<script> elements"],
  [/<style\b/i, "<style> elements (use presentation attributes)"],
  [/<foreignObject\b/i, "<foreignObject> elements"],
  [/<(?:iframe|embed|object|image|audio|video|canvas)\b/i, "embedded content"],
  [/<(?:animate\w*|set)\b/i, "animation elements"],
  [/<(?:text|tspan|textPath)\b/i, "text elements (text stays out of images)"],
  [/\son[a-z]+\s*=/i, "event-handler attributes"],
  [/javascript:|data:/i, "javascript: or data: URLs"],
  [/\b(?:xlink:)?href\s*=\s*(?!["']?#)/i, "links other than same-document #fragments"],
  [/url\(\s*(?!["']?#)/i, "url() references other than #fragments"],
];

export function svgProblems(source: string): string[] {
  const problems: string[] = [];
  if (!/^\s*(?:<\?xml[^>]*\?>\s*)?<svg[\s>]/i.test(source)) {
    problems.push("must start with an <svg> root element");
  }
  const root = /<svg\b[^>]*>/i.exec(source)?.[0] ?? "";
  if (!/\sviewBox\s*=\s*["'][^"']+["']/.test(root))
    problems.push("needs a viewBox on the <svg> root");
  for (const [pattern, what] of FORBIDDEN) {
    if (pattern.test(source)) problems.push(`must not contain ${what}`);
  }
  return problems;
}
