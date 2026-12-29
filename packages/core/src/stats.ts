/**
 * The nearest-rank percentile, exactly PostgreSQL's `percentile_disc` (ADR-0022): the first value
 * whose position reaches the fraction, so it's always one of the values and never a point between
 * two of them (that's `percentile_cont`). `null` with fewer than `atLeast` values: under 20, the
 * 95th percentile is simply the largest one.
 */
export function percentileDisc(
  values: readonly number[],
  fraction: number,
  atLeast = 1,
): number | null {
  if (!(fraction > 0 && fraction <= 1))
    throw new Error(`fraction must be in (0, 1], got ${fraction}`);
  if (values.length < Math.max(1, atLeast)) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.ceil(fraction * sorted.length) - 1] ?? null;
}
