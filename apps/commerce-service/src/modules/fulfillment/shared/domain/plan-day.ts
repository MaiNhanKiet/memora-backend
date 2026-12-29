import {
  TRIP_SHIFTS,
  type DeliveryShift,
  type TripShift,
} from '@app/contracts';
import type { RoadPoint } from '../../../shared/roads/road-point';
import { searchRoutes } from './search-routes';
import { STORE, TravelTimes } from './travel-times';
import { ROAD_MINUTES } from './trip-times';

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

export interface TimedRoute<T> {
  readonly stops: readonly PlannedStop<T>[];
  /** Until the shipper is back in the store. */
  readonly minutes: number;
}

export interface PlannedRoute<T> extends TimedRoute<T> {
  readonly shift: TripShift;
}

export interface DayPlan<T> {
  readonly routes: readonly PlannedRoute<T>[];
  /** What nobody has the time for. */
  readonly unplaced: readonly T[];
}

export interface Driving {
  readonly stopMinutes: number;
  readonly store: RoadPoint;
  /** Driving time. Null: no road. */
  readonly secondsBetween: (from: RoadPoint, to: RoadPoint) => number | null;
}

export interface DayToPlan<T extends DayStop> extends Driving {
  readonly stops: readonly T[];
  /** How many can drive in each shift: at most that many routes. */
  readonly shippers: Readonly<Record<TripShift, number>>;
  /** See `RoutesToFill`. */
  readonly rounds?: number;
}

/**
 * Which stop goes on which route, in which order. Whether a day has room, whether a schedule may change
 * and what the trips are is all this one function, so a day that was sold as free is planned the same way
 * at its cutoff. It depends on nothing but its input: no clock, no chance, not the order of `stops`.
 */
export function planDay<T extends DayStop>(day: DayToPlan<T>): DayPlan<T> {
  const stops = [...day.stops].sort(byOrder);
  const times = timesBetween(stops, day);
  const { routes, unplaced } = searchRoutes({
    times,
    routes: TRIP_SHIFTS.flatMap((shift) =>
      Array.from({ length: day.shippers[shift] }, () => ({
        shift,
        seconds: ROAD_MINUTES[shift] * 60,
      })),
    ),
    shifts: stops.map((stop) => stop.shift),
    rounds: day.rounds,
  });
  return {
    routes: routes
      .filter(({ path }) => path.length)
      .map(({ shift, path }) => ({
        shift,
        ...timePath(path, stops, times, day.stopMinutes),
      })),
    unplaced: unplaced.map((place) => stops[place - 1]),
  };
}

/** These stops in this order. It can take longer than a shift has. */
export function timeRoute<T extends Pick<DayStop, 'point'>>(
  stops: readonly T[],
  driving: Driving,
): TimedRoute<T> {
  const path = stops.map((_, index) => index + 1);
  const times = timesBetween(stops, driving);
  return timePath(path, stops, times, driving.stopMinutes);
}

/** Whether somebody who drives only there is back in time. Otherwise no day ever has room for it. */
export function fitsAlone(stop: DayStop, driving: Driving): boolean {
  const { minutes } = timeRoute([stop], driving);
  return TRIP_SHIFTS.some(
    (shift) =>
      (stop.shift === 'ALL_DAY' || stop.shift === shift) &&
      minutes <= ROAD_MINUTES[shift],
  );
}

/** An order can have a booking and a hold on the same day. */
function byOrder(a: DayStop, b: DayStop): number {
  const [first, second] = [a, b].map(({ orderId, shift }) => orderId + shift);
  if (first === second) return 0;
  return first < second ? -1 : 1;
}

function timesBetween(
  stops: readonly Pick<DayStop, 'point'>[],
  { store, stopMinutes, secondsBetween }: Driving,
): TravelTimes {
  const points = stops.map(({ point }) => point);
  return new TravelTimes([store, ...points], stopMinutes * 60, secondsBetween);
}

/** `path`: places of `stops`, the first one is 1. */
function timePath<T>(
  path: readonly number[],
  stops: readonly T[],
  times: TravelTimes,
  stopMinutes: number,
): TimedRoute<T> {
  let left = 0;
  let at = STORE;
  const planned = path.map((place) => {
    left += times.between(at, place);
    at = place;
    return {
      stop: stops[place - 1],
      arrivesAfterMinutes: Math.ceil(left / 60) - stopMinutes,
    };
  });
  return { stops: planned, minutes: Math.ceil(times.ofPath(path) / 60) };
}
