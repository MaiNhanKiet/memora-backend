import type { KnownRoads } from '../../../shared/roads/driving-times';
import type { ShortenedTrip } from '../../../shared/deliveries/close-gap';
import type { ListedRequest } from '../../delivery-requests/application/staff-request.repository';
import type { DayStop } from '../../shared/domain/plan-day';
import type { WorkSchedules } from '../../shared/domain/work-schedule';
import type { BookedStop } from '../../shared/infrastructure/delivery-stops';
import type { UntoldBookings } from '../../trip-planning/application/day-plan.repository';

export const SAME_DAY_REPOSITORY = Symbol('SAME_DAY_REPOSITORY');

export interface AskedStop extends DayStop {
  readonly requestId: string;
  readonly orderCode: string;
  readonly address: string;
}

export interface AskedToday {
  readonly item: ListedRequest;
  /** Absent: its order cannot come today any more. */
  readonly stop?: AskedStop;
}

/** Today with everything that is not on a published trip. */
export interface StoredToday {
  /** PENDING, oldest first. */
  readonly asked: readonly AskedToday[];
  /** Booked for today. */
  readonly stops: readonly BookedStop[];
  /** Deliveries on a DRAFT trip that has not left. */
  readonly onTrip: ReadonlySet<string>;
  readonly schedules: WorkSchedules;
}

export interface Decided {
  /** Every request of today, oldest first. */
  readonly items: readonly ListedRequest[];
  /** Of these, what this call decided. */
  readonly newIds: ReadonlySet<string>;
  readonly shortenedTrips: readonly ShortenedTrip[];
  readonly untold?: UntoldBookings;
}

export interface SameDayRepository {
  read(
    date: string,
    shipperUserIds: readonly string[],
    now: Date,
  ): Promise<StoredToday>;
  /**
   * All open requests of today at once: those in `approve` move to this afternoon, the others are
   * declined. Again: the same answer. CHANGED: read again, a way is needed that `roads` does not know or
   * somebody asked meanwhile. NOT_FITTING: nothing was saved.
   */
  decide(input: {
    readonly approve: readonly string[];
    readonly replyNote?: string;
    readonly sameDayCutoffTime: string;
    readonly shipperUserIds: readonly string[];
    readonly stopMinutes: number;
    readonly roads: KnownRoads;
    readonly actorUserId: string;
    readonly clock: () => Date;
  }): Promise<Decided | 'CHANGED' | 'NOT_FITTING'>;
}
