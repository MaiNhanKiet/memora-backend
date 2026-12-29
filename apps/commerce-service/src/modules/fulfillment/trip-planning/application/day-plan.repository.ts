import type { NoTripCause } from '@app/contracts';
import type { KnownRoads } from '../../../shared/roads/driving-times';
import type { RoadPoint } from '../../../shared/roads/road-point';

export const DAY_PLAN_REPOSITORY = Symbol('DAY_PLAN_REPOSITORY');

/** Bookings without a trip that the Manager has not heard of, each one is told once. */
export interface UntoldBookings {
  /** `YYYY-MM-DD` */
  readonly date: string;
  readonly deliveryIds: readonly string[];
  readonly orderCodes: readonly string[];
}

export interface DayPlanned {
  readonly leftOut: ReadonlyMap<string, NoTripCause>;
  readonly untold: UntoldBookings;
}

export interface DayPlanRepository {
  /**
   * There are bookings, nobody has planned the day, and its holds are settled or `holdsSettledBy` has
   * come.
   */
  isDue(date: string, holdsSettledBy: Date, now: Date): Promise<boolean>;
  /** Where to go on that day, without the trips that are not planned again. */
  points(date: string): Promise<RoadPoint[]>;
  /**
   * In one transaction with the plan locked: DRAFT trips are replaced, the others stay. Undefined: a way
   * is needed that `roads` does not know, because bookings changed meanwhile.
   */
  plan(input: {
    readonly date: string;
    readonly shipperUserIds: readonly string[];
    readonly stopMinutes: number;
    readonly roads: KnownRoads;
    /** Absent for the sweep, which plans only what is still due. */
    readonly actorUserId?: string;
    readonly holdsSettledBy: Date;
    readonly clock: () => Date;
  }): Promise<DayPlanned | undefined>;
  /** Of the days up to `lastDay` that are planned or over. */
  takeUntold(lastDay: string, clock: () => Date): Promise<UntoldBookings[]>;
}
