import {
  TRIP_SHIFTS,
  type DeliveryShift,
  type NoTripCause,
  type TripShift,
} from '@app/contracts';
import { addDays, cutoffOf } from '../../../shared/deliveries/delivery-days';
import { vietnamDate } from '../../../shared/vietnam-day';
import type { PlannedRoute } from '../../shared/domain/plan-day';
import { minutesLater, shiftsToCome } from '../../shared/domain/trip-times';

/** PayOS has this long to say whether the last holds were paid. */
const HOLDS_WAIT_MINUTES = 60;
/** The day itself is one of them. */
export const RECENT_DAYS = 7;

/** The days that are planned now, if nobody has done it: past the cutoff, and not all has left. */
export function daysToPlan(now: Date, cutoffTime: string): string[] {
  const today = vietnamDate(now);
  return [today, addDays(today, 1)].filter(
    (day) =>
      now >= cutoffOf(day, cutoffTime) && shiftsToCome(day, now).length > 0,
  );
}

/** Until then the plan of the day waits for its holds. */
export function holdsSettledBy(date: string, cutoffTime: string): Date {
  return minutesLater(cutoffOf(date, cutoffTime), HOLDS_WAIT_MINUTES);
}

export interface GivenRoute<T> extends PlannedRoute<T> {
  readonly shipperUserId: string;
}

/**
 * Who drives which route: the one with the fewest trips of the last days, then the first id. `free` has at
 * least as many shippers as there are routes in a shift.
 */
export function shareOut<T>(
  routes: readonly PlannedRoute<T>[],
  free: Readonly<Record<TripShift, readonly string[]>>,
  recentTrips: ReadonlyMap<string, number>,
): GivenRoute<T>[] {
  const counts = new Map(recentTrips);
  const countOf = (id: string) => counts.get(id) ?? 0;
  const given: GivenRoute<T>[] = [];
  for (const route of routes) {
    const [shipperUserId] = free[route.shift]
      .filter(
        (id) =>
          !given.some(
            (other) =>
              other.shift === route.shift && other.shipperUserId === id,
          ),
      )
      .sort((a, b) => countOf(a) - countOf(b) || (a < b ? -1 : 1));
    if (!shipperUserId) throw new Error('More routes than shippers');
    counts.set(shipperUserId, countOf(shipperUserId) + 1);
    given.push({ ...route, shipperUserId });
  }
  return given;
}

export interface DraftTrip {
  readonly shift: TripShift;
  readonly shipperUserId: string;
}

/**
 * A new plan keeps the trips and their codes: the one its shipper has already, else one of a shipper who
 * does not drive any more. No draft gets a shipper who has another one in the shift.
 */
export function reuseDrafts<T, D extends DraftTrip>(
  routes: readonly GivenRoute<T>[],
  drafts: readonly D[],
): {
  readonly trips: readonly {
    readonly route: GivenRoute<T>;
    readonly draft?: D;
  }[];
  readonly unused: readonly D[];
} {
  const isOwn = (route: GivenRoute<T>, draft: D) =>
    draft.shift === route.shift && draft.shipperUserId === route.shipperUserId;
  const left = drafts.filter(
    (draft) => !routes.some((route) => isOwn(route, draft)),
  );
  const takeOther = (shift: TripShift) => {
    const index = left.findIndex((draft) => draft.shift === shift);
    return index < 0 ? undefined : left.splice(index, 1)[0];
  };
  const trips = routes.map((route) => ({
    route,
    draft:
      drafts.find((draft) => isOwn(route, draft)) ?? takeOther(route.shift),
  }));
  return { trips, unused: left };
}

export function takesShift(chosen: DeliveryShift, trip: TripShift): boolean {
  return chosen === 'ALL_DAY' || chosen === trip;
}

/** Why the plan has no place for it. */
export function leftOutCause(
  chosen: DeliveryShift,
  toCome: readonly TripShift[],
  hasShipper: (shift: TripShift) => boolean,
): NoTripCause {
  if (isTooLate(chosen, toCome)) return 'TOO_LATE';
  const isDriven = toCome.some(
    (shift) => takesShift(chosen, shift) && hasShipper(shift),
  );
  return isDriven ? 'NO_ROOM' : 'NO_SHIPPER';
}

export function isTooLate(
  chosen: DeliveryShift,
  toCome: readonly TripShift[],
): boolean {
  return !TRIP_SHIFTS.some(
    (shift) => takesShift(chosen, shift) && toCome.includes(shift),
  );
}
