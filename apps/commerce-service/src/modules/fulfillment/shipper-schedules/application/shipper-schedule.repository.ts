import type { KnownRoads } from '../../../shared/roads/driving-times';
import type { RoadPoint } from '../../../shared/roads/road-point';
import type {
  ScheduleChange,
  WorkSchedules,
} from '../../shared/domain/work-schedule';

export const SHIPPER_SCHEDULE_REPOSITORY = Symbol(
  'SHIPPER_SCHEDULE_REPOSITORY',
);

export interface Shipper {
  readonly id: string;
  readonly fullName: string;
}

export interface ShipperScheduleRepository {
  /** By name. */
  shippers(ids: readonly string[]): Promise<Shipper[]>;
  /** Who works from this day on. */
  schedules(
    shipperUserIds: readonly string[],
    from: string,
  ): Promise<WorkSchedules>;
  /** Where to go on each day with bookings that would lose a trip. */
  pointsAtRisk(change: ScheduleChange): Promise<(readonly RoadPoint[])[]>;
  /**
   * With the plan locked: every one of those days is planned again and has to fit. False: a way is
   * needed that `roads` does not know, because bookings or schedules changed meanwhile.
   */
  save(input: {
    readonly change: ScheduleChange;
    readonly shipperUserIds: readonly string[];
    readonly stopMinutes: number;
    readonly roads: KnownRoads;
    readonly actorUserId: string;
  }): Promise<boolean>;
}
