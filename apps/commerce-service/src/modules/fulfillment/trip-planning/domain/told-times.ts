const MOVED_MS = 30 * 60_000;

/**
 * Whether a customer hears of an arrival time, and how. `told`: what they heard last. Less than half an
 * hour is not worth a notice.
 */
export function timeNotice(
  arrivesAt: Date,
  told: Date | undefined,
): 'FIRST' | 'MOVED' | undefined {
  if (!told) return 'FIRST';
  const movedMs = Math.abs(arrivesAt.getTime() - told.getTime());
  return movedMs >= MOVED_MS ? 'MOVED' : undefined;
}
