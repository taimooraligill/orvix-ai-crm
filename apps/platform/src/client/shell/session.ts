/** Guest-session wording (C2.3: a private sandbox is created on the first write). Pure. */

/** "Private copy · resets in 5 h" after the first write; the sample-data note before it. */
export function sandboxStatus(
  expiresAt: string | null,
  isSandbox: boolean,
  now = Date.now(),
): string {
  if (!isSandbox || !expiresAt) return "Sample data · private to you";
  const hours = Math.max(1, Math.ceil((Date.parse(expiresAt) - now) / 3_600_000));
  return `Private copy · resets in ${hours} h`;
}
