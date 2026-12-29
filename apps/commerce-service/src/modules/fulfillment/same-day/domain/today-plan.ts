import type { TripShift } from '@app/contracts';
import type { DayPlan, DayStop } from '../../shared/domain/plan-day';
import { planStops, type PlanBasis } from '../../shared/domain/plan-stops';

export interface BookedToday extends DayStop {
  readonly deliveryId: string;
}

/** The bookings of today that are not on a published trip, before anybody else gets a place. */
export interface Today<T extends BookedToday> {
  readonly date: string;
  readonly toCome: readonly TripShift[];
  readonly basis: PlanBasis;
  /** They keep their place. */
  readonly kept: readonly T[];
  /** They have none, with or without the requests: the Manager knows already. */
  readonly leftOut: readonly T[];
}

export function todayOf<T extends BookedToday>(
  stops: readonly T[],
  /** Stops of DRAFT trips that have not left. */
  onTrip: ReadonlySet<string>,
  day: Pick<Today<T>, 'date' | 'toCome' | 'basis'>,
): Today<T> {
  const { date, toCome, basis } = day;
  const unplaced = new Set(planStops(date, stops, basis, toCome).unplaced);
  // A person can have found a place where the plan finds none.
  const isLeftOut = (stop: T) =>
    unplaced.has(stop) && !onTrip.has(stop.deliveryId);
  return {
    ...day,
    kept: stops.filter((stop) => !isLeftOut(stop)),
    leftOut: stops.filter(isLeftOut),
  };
}

/** The trips with these stops too. Undefined: one of them, or one that was booked, has no place. */
export function planWith<T extends BookedToday, A extends DayStop>(
  { date, toCome, basis, kept }: Today<T>,
  asked: readonly A[],
  rounds?: number,
): DayPlan<T | A> | undefined {
  const plan = planStops<T | A>(
    date,
    [...kept, ...asked],
    { ...basis, rounds },
    toCome,
  );
  return plan.unplaced.length ? undefined : plan;
}
