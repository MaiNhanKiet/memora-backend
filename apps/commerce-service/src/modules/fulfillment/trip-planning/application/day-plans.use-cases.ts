import { Inject, Injectable, Logger } from '@nestjs/common';
import { parseVerifiedActor, requireUserActor } from '@app/common';
import {
  TRIP_REASONS,
  type TripPlanRequest,
  type TripPlanResponse,
} from '@app/contracts';
import { addDays, cutoffOf } from '../../../shared/deliveries/delivery-days';
import { codeOf } from '../../../shared/experience-grpc/asset-files';
import { PlatformSettings } from '../../../shared/experience-grpc/platform-settings';
import { StaffDirectory } from '../../../shared/iam-grpc/staff-directory';
import { Refusal } from '../../../shared/refusal';
import { DrivingTimes } from '../../../shared/roads/driving-times';
import { vietnamDate } from '../../../shared/vietnam-day';
import { requireDay } from '../../shared/application/fulfillment-input';
import { shiftsToCome } from '../../shared/domain/trip-times';
import { daysToPlan, holdsSettledBy } from '../domain/day-trips';
import {
  DAY_PLAN_REPOSITORY,
  type DayPlanned,
  type DayPlanRepository,
} from './day-plan.repository';
import { TripNotices } from './trip-notices';
import { answerTrips } from './trip-refusals';
import { TripViews } from './trip-views';

/** Bookings can change while OSRM is asked: then everything is looked at again. */
const TRIES = 3;

/** The trips of a whole day. The sweep makes them once, after that the Manager asks for it. */
@Injectable()
export class DayPlansUseCases {
  private readonly logger = new Logger(DayPlansUseCases.name);

  constructor(
    @Inject(DAY_PLAN_REPOSITORY) private readonly plans: DayPlanRepository,
    private readonly settings: PlatformSettings,
    private readonly staff: StaffDirectory,
    private readonly drivingTimes: DrivingTimes,
    private readonly views: TripViews,
    private readonly notices: TripNotices,
  ) {}

  /** The Gateway has checked `delivery.manage`. */
  async plan(
    { actor, date }: TripPlanRequest,
    clock = () => new Date(),
  ): Promise<TripPlanResponse> {
    const { userId: actorUserId } = requireUserActor(parseVerifiedActor(actor));
    const day = requireDay('date', date, TRIP_REASONS.DATA_INVALID);
    return answerTrips(async () => {
      const cutoffTime = await this.settings.get('delivery_cutoff_time');
      if (clock() < cutoffOf(day, cutoffTime)) {
        throw new Refusal(TRIP_REASONS.DAY_OPEN);
      }
      if (!shiftsToCome(day, clock()).length) {
        throw new Refusal(TRIP_REASONS.SHIFT_LEFT);
      }
      const { leftOut } = await this.planDay(
        { date: day, cutoffTime, actorUserId },
        clock,
      );
      const { items, unassigned } = await this.views.day(day, {}, clock());
      return { leftOutCount: leftOut.size, items, unassigned };
    });
  }

  /** Safe at any time and in several processes at once. */
  async sweep(clock = () => new Date()): Promise<void> {
    const cutoffTime = await this.settings.get('delivery_cutoff_time');
    for (const date of daysToPlan(clock(), cutoffTime)) {
      // A day that cannot be planned now does not hold up the other one.
      try {
        const settledBy = holdsSettledBy(date, cutoffTime);
        if (await this.plans.isDue(date, settledBy, clock())) {
          await this.planDay({ date, cutoffTime }, clock);
        }
      } catch (error: unknown) {
        this.logger.warn(`${date} was not planned (${codeOf(error)})`);
      }
    }
    const tomorrow = addDays(vietnamDate(clock()), 1);
    for (const untold of await this.plans.takeUntold(tomorrow, clock)) {
      this.notices.withoutTrip(untold);
    }
  }

  /** Everything outside the database is asked before the lock, so nobody waits for OSRM or IAM. */
  private async planDay(
    {
      date,
      cutoffTime,
      actorUserId,
    }: { date: string; cutoffTime: string; actorUserId?: string },
    clock: () => Date,
  ): Promise<DayPlanned> {
    const [shipperUserIds, stopMinutes] = await Promise.all([
      this.staff.activeUserIds('DELIVERY_STAFF'),
      this.settings.get('delivery_stop_minutes'),
    ]);
    for (let tries = 0; tries < TRIES; tries += 1) {
      const roads = await this.drivingTimes.within([
        await this.plans.points(date),
      ]);
      const planned = await this.plans.plan({
        date,
        shipperUserIds,
        stopMinutes,
        roads,
        actorUserId,
        holdsSettledBy: holdsSettledBy(date, cutoffTime),
        clock,
      });
      if (planned) {
        this.notices.withoutTrip(planned.untold);
        return planned;
      }
    }
    throw new Refusal(TRIP_REASONS.TRY_AGAIN);
  }
}
