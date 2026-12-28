export interface PriceSpan {
  readonly id: string;
  readonly amountVnd: bigint;
  /** Inclusive. */
  readonly effectiveFrom: Date;
  /** Exclusive; `null`: no end. */
  readonly effectiveTo: Date | null;
}

export type PriceChange =
  | {
      /** The price was scheduled and never used, so its amount may change (PRI-13). */
      readonly kind: 'REPLACE';
      readonly versionId: string;
      readonly previousAmountVnd: bigint;
    }
  | {
      readonly kind: 'INSERT';
      readonly effectiveFrom: Date;
      readonly effectiveTo: Date | null;
      /** The version in effect at `effectiveFrom`, which ends there. */
      readonly endsVersionId: string | null;
      readonly previousAmountVnd: bigint | null;
    };

export class PriceDateInPastError extends Error {}

/** A start this far in the past is a clock difference and means now. */
const CLOCK_TOLERANCE_MS = 60_000;

/**
 * What a new price does to the versions of its item. `versions` holds at least every version that
 * has not ended at `now`; without `requestedStart` the price starts now.
 */
export function planPriceChange(
  versions: readonly PriceSpan[],
  requestedStart: Date | undefined,
  now: Date,
): PriceChange {
  const start = startOf(versions, requestedStart, now);
  const at = start.getTime();

  const sameStart = versions.find(
    ({ effectiveFrom }) => effectiveFrom.getTime() === at,
  );
  if (sameStart) {
    return {
      kind: 'REPLACE',
      versionId: sameStart.id,
      previousAmountVnd: sameStart.amountVnd,
    };
  }

  const current = versions.find((version) => isInEffect(version, start));
  const laterStarts = versions
    .map(({ effectiveFrom }) => effectiveFrom.getTime())
    .filter((from) => from > at);
  return {
    kind: 'INSERT',
    effectiveFrom: start,
    effectiveTo:
      laterStarts.length > 0 ? new Date(Math.min(...laterStarts)) : null,
    endsVersionId: current?.id ?? null,
    previousAmountVnd: current?.amountVnd ?? null,
  };
}

/** `effective_from <= at < effective_to`, the same rule as `PriceBook`. */
export function isInEffect(
  span: Pick<PriceSpan, 'effectiveFrom' | 'effectiveTo'>,
  at: Date,
): boolean {
  return (
    span.effectiveFrom <= at &&
    (span.effectiveTo === null || span.effectiveTo > at)
  );
}

function startOf(
  versions: readonly PriceSpan[],
  requestedStart: Date | undefined,
  now: Date,
): Date {
  if (requestedStart !== undefined && requestedStart > now) {
    return requestedStart;
  }
  if (
    requestedStart !== undefined &&
    now.getTime() - requestedStart.getTime() > CLOCK_TOLERANCE_MS
  ) {
    throw new PriceDateInPastError();
  }
  // Two changes in the same millisecond: the first is in effect and must keep a period of its own.
  const startedNow = versions.some(
    ({ effectiveFrom }) => effectiveFrom.getTime() === now.getTime(),
  );
  return startedNow ? new Date(now.getTime() + 1) : now;
}
