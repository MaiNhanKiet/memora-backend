import type { TripShift, TripState } from '@app/contracts';
import {
  closedBy,
  leavesAt,
  minutesLater,
} from '../../shared/domain/trip-times';

/** Published later than this before it leaves, nobody can get ready for it any more. */
const PUBLISHED_BEFORE_MINUTES = 30;

/** NOT_PUBLISHED: neither the shipper nor the customers know of it. NOT_CLOSED: also one that never left. */
export type LateCause = 'NOT_PUBLISHED' | 'NOT_CLOSED';

/** Why the Manager has to look at this trip now. */
export function lateCause(
  {
    date,
    shift,
    status,
  }: {
    readonly date: string;
    readonly shift: TripShift;
    readonly status: TripState;
  },
  now: Date,
): LateCause | undefined {
  if (status === 'CLOSED' || status === 'CANCELLED') return undefined;
  if (now >= closedBy(date, shift)) return 'NOT_CLOSED';
  const publishedBy = minutesLater(
    leavesAt(date, shift),
    -PUBLISHED_BEFORE_MINUTES,
  );
  return status === 'DRAFT' && now >= publishedBy ? 'NOT_PUBLISHED' : undefined;
}
