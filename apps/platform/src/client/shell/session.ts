/** Guest-session wording (C2.3: a private sandbox is created on the first write). Pure. */

/**
 * "Your copy · resets in 5 h" after the first write; the sample-data note before it. Not "private":
 * other visitors don't see it, but outside AI services read what's typed (1.13).
 */
export function sandboxStatus(
  expiresAt: string | null,
  isSandbox: boolean,
  now = Date.now(),
): string {
  if (!isSandbox || !expiresAt) return "Sample data · your own copy";
  const hours = Math.max(1, Math.ceil((Date.parse(expiresAt) - now) / 3_600_000));
  return `Your copy · resets in ${hours} h`;
}
