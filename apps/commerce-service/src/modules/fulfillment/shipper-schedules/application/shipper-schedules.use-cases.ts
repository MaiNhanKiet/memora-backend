import { Inject, Injectable } from '@nestjs/common';
import { parseVerifiedActor, requireUserActor } from '@app/common';
import {
  SCHEDULE_REASONS,
  SHIPPER_SCHEDULE_LIMITS,
  WORK_SHIFTS,
  type ShipperSchedule,
  type ShipperScheduleListRequest,
  type ShipperScheduleListResponse,
  type SpecialDayRemoveRequest,
  type SpecialDaySetRequest,
  type WeekdayShift,
  type WeeklyScheduleSetRequest,
  type WorkShift,
} from '@app/contracts';
import { PlatformSettings } from '../../../shared/experience-grpc/platform-settings';
import { StaffDirectory } from '../../../shared/iam-grpc/staff-directory';
import { Refusal } from '../../../shared/refusal';
import { DrivingTimes } from '../../../shared/roads/driving-times';
import { vietnamDate } from '../../../shared/vietnam-day';
import {
  refused,
  requireDay,
  requireId,
} from '../../shared/application/fulfillment-input';
import type { ScheduleChange } from '../../shared/domain/work-schedule';
import { answerSchedule } from './schedule-refusals';
import { toShipperSchedule } from './schedule-view';
import {
  SHIPPER_SCHEDULE_REPOSITORY,
  type ShipperScheduleRepository,
} from './shipper-schedule.repository';

const { DATA_INVALID } = SCHEDULE_REASONS;
const WEEK = 7;
/** Bookings can change while OSRM is asked: then everything is looked at again. */
const TRIES = 3;

/** The Gateway has checked `delivery.manage`. */
@Injectable()
export class ShipperSchedulesUseCases {
  constructor(
    @Inject(SHIPPER_SCHEDULE_REPOSITORY)
    private readonly schedules: ShipperScheduleRepository,
    private readonly settings: PlatformSettings,
    private readonly staff: StaffDirectory,
    private readonly drivingTimes: DrivingTimes,
  ) {}

  async list(
    { actor, from, days = WEEK }: ShipperScheduleListRequest,
    now = new Date(),
  ): Promise<ShipperScheduleListResponse> {
    requireUserActor(parseVerifiedActor(actor));
    const start = from
      ? requireDay('from', from, DATA_INVALID)
      : vietnamDate(now);
    const { DAYS } = SHIPPER_SCHEDULE_LIMITS;
    if (!Number.isInteger(days) || days < 1 || days > DAYS) {
      throw refused('days', `phải là số từ 1 đến ${DAYS}`, DATA_INVALID);
    }
    const ids = await this.staff.activeUserIds('DELIVERY_STAFF');
    const [shippers, schedules] = await Promise.all([
      this.schedules.shippers(ids),
      this.schedules.schedules(ids, start),
    ]);
    return {
      items: shippers.map((shipper) =>
        toShipperSchedule(shipper, schedules, start, days),
      ),
    };
  }

  setWeekly(
    request: WeeklyScheduleSetRequest,
    now = new Date(),
  ): Promise<ShipperSchedule> {
    return this.change(request, (shipperUserId) => ({
      kind: 'WEEKLY',
      shipperUserId,
      effectiveFrom: requireFrom(
        'effectiveFrom',
        request.effectiveFrom,
        (today) => request.effectiveFrom > today,
        'phải từ ngày mai trở đi',
        now,
      ),
      shifts: requireWeek(request.days),
    }));
  }

  setSpecialDay(
    request: SpecialDaySetRequest,
    now = new Date(),
  ): Promise<ShipperSchedule> {
    return this.change(request, (shipperUserId) => ({
      kind: 'SPECIAL_DAY',
      shipperUserId,
      date: requireSpecialDate(request.date, now),
      shift: requireShift('shift', request.shift),
      reason: requireReason(request.reason),
    }));
  }

  /** Again, or without a special day: the same answer. */
  removeSpecialDay(
    request: SpecialDayRemoveRequest,
    now = new Date(),
  ): Promise<ShipperSchedule> {
    return this.change(request, (shipperUserId) => ({
      kind: 'NO_SPECIAL_DAY',
      shipperUserId,
      date: requireSpecialDate(request.date, now),
    }));
  }

  /** Everything outside the database is asked before the lock, so nobody waits for OSRM or IAM. */
  private async change(
    {
      actor,
      shipperUserId,
    }: SpecialDayRemoveRequest | WeeklyScheduleSetRequest,
    read: (shipperUserId: string) => ScheduleChange,
  ): Promise<ShipperSchedule> {
    const { userId: actorUserId } = requireUserActor(parseVerifiedActor(actor));
    return answerSchedule(async () => {
      const { SHIPPER_NOT_FOUND, TRY_AGAIN } = SCHEDULE_REASONS;
      const change = read(requireId(shipperUserId, SHIPPER_NOT_FOUND));
      const [shipperUserIds, stopMinutes] = await Promise.all([
        this.staff.activeUserIds('DELIVERY_STAFF'),
        this.settings.get('delivery_stop_minutes'),
      ]);
      if (!shipperUserIds.includes(change.shipperUserId)) {
        throw new Refusal(SHIPPER_NOT_FOUND);
      }
      for (let tries = 0; tries < TRIES; tries += 1) {
        const roads = await this.drivingTimes.within(
          await this.schedules.pointsAtRisk(change),
        );
        const isSaved = await this.schedules.save({
          change,
          shipperUserIds,
          stopMinutes,
          roads,
          actorUserId,
        });
        if (isSaved) return this.show(change);
      }
      throw new Refusal(TRY_AGAIN);
    });
  }

  private async show(change: ScheduleChange): Promise<ShipperSchedule> {
    const from = change.kind === 'WEEKLY' ? change.effectiveFrom : change.date;
    const ids = [change.shipperUserId];
    const [[shipper], schedules] = await Promise.all([
      this.schedules.shippers(ids),
      this.schedules.schedules(ids, from),
    ]);
    return toShipperSchedule(shipper, schedules, from, WEEK);
  }
}

function requireSpecialDate(date: string, now: Date): string {
  return requireFrom(
    'date',
    date,
    (today) => date >= today,
    'không được ở quá khứ',
    now,
  );
}

function requireFrom(
  field: string,
  value: string,
  isAllowed: (today: string) => boolean,
  otherwise: string,
  now: Date,
): string {
  const day = requireDay(field, value, DATA_INVALID);
  if (!isAllowed(vietnamDate(now))) {
    throw refused(field, otherwise, DATA_INVALID);
  }
  return day;
}

/** Monday first. */
function requireWeek(days: readonly WeekdayShift[] = []): WorkShift[] {
  const week = Array.from({ length: WEEK }, (_, index) =>
    days.filter(({ weekday }) => weekday === index + 1),
  );
  if (days.length !== WEEK || week.some((found) => found.length !== 1)) {
    throw refused(
      'days',
      'cần đủ 7 ngày, mỗi ngày từ 1 đến 7 một lần',
      DATA_INVALID,
    );
  }
  return week.map(([{ shift }]) => requireShift('days', shift));
}

function requireShift(field: string, shift: WorkShift): WorkShift {
  if (!WORK_SHIFTS.includes(shift)) {
    throw refused(field, `phải là ${WORK_SHIFTS.join(', ')}`, DATA_INVALID);
  }
  return shift;
}

function requireReason(value: string | undefined): string {
  const reason = value?.trim();
  const { REASON_LENGTH } = SHIPPER_SCHEDULE_LIMITS;
  if (!reason || reason.length > REASON_LENGTH) {
    throw refused(
      'reason',
      `cần được ghi rõ, tối đa ${REASON_LENGTH} ký tự`,
      DATA_INVALID,
    );
  }
  return reason;
}
