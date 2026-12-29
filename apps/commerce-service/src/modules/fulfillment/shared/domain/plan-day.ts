import type { DeliveryShift } from '@app/contracts';
import type { RoadPoint } from '../../../shared/roads/road-point';
import { searchRoutes, type RouteDraft } from './search-routes';
import { STORE, TravelTimes } from './travel-times';

export const TRIP_SHIFTS = ['MORNING', 'AFTERNOON'] as const;
/** A trip is one of the two; ALL_DAY of a customer means either, ALL_DAY of a shipper means both. */
export type TripShift = (typeof TRIP_SHIFTS)[number];

/** From leaving the store to being back (plan, section 1): 08:10 to 11:30 and 13:10 to 17:30. */
const ROAD_MINUTES: Readonly<Record<TripShift, number>> = {
  MORNING: 200,
  AFTERNOON: 260,
};

export interface DayStop {
  readonly orderId: string;
  readonly shift: DeliveryShift;
  readonly point: RoadPoint;
}

export interface PlannedStop<T> {
  readonly stop: T;
  /** After leaving the store. */
  readonly arrivesAfterMinutes: number;
}

export interface PlannedRoute<T> {
  readonly shift: TripShift;
  readonly stops: readonly PlannedStop<T>[];
  /** Until the shipper is back in the store. */
  readonly minutes: number;
}

export interface DayPlan<T> {
  readonly routes: readonly PlannedRoute<T>[];
  /** What nobody has the time for. */
  readonly unplaced: readonly T[];
}

export interface DayToPlan<T extends DayStop> {
  readonly stops: readonly T[];
  /** How many work in each shift: at most that many routes. */
  readonly shippers: Readonly<Record<TripShift, number>>;
  readonly stopMinutes: number;
  readonly store: RoadPoint;
  /** Driving time. Null: no road. */
  readonly secondsBetween: (from: RoadPoint, to: RoadPoint) => number | null;
}

/**
 * Which stop goes on which route, in which order. Whether a day has room, whether a schedule may change
 * and what the trips are is all this one function, so a day that was sold as free is planned the same way
 * at its cutoff. It depends on nothing but its input: no clock, no chance, not the order of `stops`.
 */
export function planDay<T extends DayStop>(day: DayToPlan<T>): DayPlan<T> {
  const stops = [...day.stops].sort(byOrder);
  const times = new TravelTimes(
    [day.store, ...stops.map((stop) => stop.point)],
    day.stopMinutes * 60,
    day.secondsBetween,
  );
  const { routes, unplaced } = searchRoutes({
    times,
    routes: TRIP_SHIFTS.flatMap((shift) =>
      Array.from({ length: day.shippers[shift] }, () => ({
        shift,
        seconds: ROAD_MINUTES[shift] * 60,
      })),
    ),
    shifts: stops.map((stop) => stop.shift),
  });
  const stopAt = (place: number) => stops[place - 1];
  return {
    routes: routes
      .filter((route) => route.path.length)
      .map((route) => ({
        shift: route.shift,
        stops: arrivals(route, times, day.stopMinutes * 60).map(
          ({ place, seconds }) => ({
            stop: stopAt(place),
            arrivesAfterMinutes: Math.ceil(seconds / 60),
          }),
        ),
        minutes: Math.ceil(route.seconds / 60),
      })),
    unplaced: unplaced.map(stopAt),
  };
}

/** An order can have a booking and a hold on the same day. */
function byOrder(a: DayStop, b: DayStop): number {
  const [first, second] = [a, b].map(({ orderId, shift }) => orderId + shift);
  if (first === second) return 0;
  return first < second ? -1 : 1;
}

function arrivals(route: RouteDraft, times: TravelTimes, stopSeconds: number) {
  let left = 0;
  let at = STORE;
  return route.path.map((place) => {
    left += times.between(at, place);
    at = place;
    return { place, seconds: left - stopSeconds };
  });
}
