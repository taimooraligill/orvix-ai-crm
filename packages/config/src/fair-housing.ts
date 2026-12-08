/**
 * Fair-housing copy scan for demo listings and documents (ADR-0015, U8).
 *
 * Phrases that describe *who* should live somewhere, or describe an area by its people or
 * safety, can signal a preference the US Fair Housing Act (§ 804(c)) forbids in advertising. The
 * list follows the categories in 24 CFR Part 109 and HUD's advertising guidance (memo of
 * 1995-01-09): race, color, religion, sex, handicap, familial status, national origin, plus
 * source-of-income terms (protected by many states and cities) and the
 * industry's "primary bedroom" convention.
 *
 * Context decides whether wording is discriminatory, and no list is authoritative, so this is a
 * conservative guard for synthetic copy, not legal review. It flags; a person rewrites.
 */

interface Rule {
  pattern: RegExp;
  reason: string;
}

const rule = (words: string, reason: string): Rule => ({
  // Word boundaries on both sides; flexible spaces and hyphens inside the phrase.
  pattern: new RegExp(`\\b${words.replaceAll(" ", "[\\s-]+")}\\b`, "iu"),
  reason,
});

const FAMILY = "familial status: describe the property, not who should live there";
const AREA = "describes an area by safety or its residents: use objective facts instead";
const RELIGION = "religion: name the place only as a neutral landmark, if at all";
const ABILITY = "disability: describe accessibility features instead";

const RULES: readonly Rule[] = [
  rule("family friendly", FAMILY),
  rule("kid friendly", FAMILY),
  rule(
    "(?:perfect|ideal|great|good) for (?:a )?(?:families|family|kids|children|couples|singles|retirees|seniors)",
    FAMILY,
  ),
  rule("no (?:kids|children|students)", FAMILY),
  rule("adults? only", FAMILY),
  rule("(?:singles|couples) only", FAMILY),
  rule("bachelor pad", FAMILY),
  rule("empty nesters?", FAMILY),
  rule("mature (?:couple|person|individual|tenants?|buyers?)", FAMILY),
  rule("safe (?:neighborhood|area|street|community|place)", AREA),
  rule("(?:low|no) crime", AREA),
  rule("crime free", AREA),
  rule("exclusive (?:neighborhood|community|area|enclave)", AREA),
  rule("restricted (?:community|neighborhood)", AREA),
  rule("integrated (?:neighborhood|community|area)", AREA),
  rule("(?:ethnic|diverse) (?:neighborhood|community|area)", AREA),
  rule("good (?:neighborhood|neighbors)", AREA),
  rule("walking distance (?:to|from) (?:a |the )?(?:church|synagogue|mosque|temple)", RELIGION),
  rule("(?:christian|jewish|muslim|catholic) (?:home|neighborhood|community|family)", RELIGION),
  rule("english (?:only|speaking)", "national origin"),
  rule("(?:able[\\s-]bodied|physically fit|no wheelchairs?|handicapped)", ABILITY),
  rule(
    "no (?:section 8|vouchers|housing vouchers)",
    "source of income: every lawful source is accepted",
  ),
  rule("master (?:bedroom|suite|bath|closet)", 'industry style: say "primary" instead of "master"'),
];

/** Problems in one piece of copy: `"<phrase>": <reason>`. Empty when the copy is clean. */
export function fairHousingProblems(text: string): string[] {
  const problems: string[] = [];
  for (const { pattern, reason } of RULES) {
    const match = pattern.exec(text);
    if (match !== null) problems.push(`"${match[0]}": ${reason}`);
  }
  return problems;
}
