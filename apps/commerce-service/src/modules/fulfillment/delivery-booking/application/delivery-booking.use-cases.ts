import { setImmediate as nextTurn } from 'node:timers/promises';
import { Inject, Injectable } from '@nestjs/common';
import {
  DELIVERY_REASONS,
  DELIVERY_SHIFTS,
  ORDER_REASONS,
  type DeliveryDayChooseRequest,
  type DeliverySlotDay,
  type DeliverySlotListRequest,
  type DeliverySlotListResponse,
  type DeliverySlotShift,
  type OrderDelivery,
} from '@app/contracts';
import { requireBuyer } from '../../../shared/buyer';
import { weekdayOf } from '../../../shared/deliveries/delivery-days';
import { DeliveryNotices } from '../../../shared/deliveries/delivery-notices';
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
import type { DayStop } from '../../shared/domain/plan-day';
import { planStops, type PlanBasis } from '../../shared/domain/plan-stops';
import { shippersOn } from '../../shared/domain/work-schedule';
import {
  chosenBefore,
  currentDelivery,
  openDays,
  pickingRefusal,
  type DeliveryChoice,
  type DeliveryRules,
  type OrderToDeliver,
  type StoredDelivery,
} from '../domain/delivery-choice';
import { answerBooking } from './booking-refusals';
import {
  DELIVERY_BOOKING_REPOSITORY,
  type DayStops,
  type DeliveryBookingRepository,
} from './delivery-booking.repository';

/** The day can change while OSRM is asked: then everything is looked at again. */
const TRIES = 3;

@Injectable()
export class DeliveryBookingUseCases {
  constructor(
    @Inject(DELIVERY_BOOKING_REPOSITORY)
    private readonly bookings: DeliveryBookingRepository,
    private readonly settings: PlatformSettings,
    private readonly staff: StaffDirectory,
    private readonly drivingTimes: DrivingTimes,
    private readonly notices: DeliveryNotices,
  ) {}

  async slots(
    { actor, orderId }: DeliverySlotListRequest,
    now = new Date(),
  ): Promise<DeliverySlotListResponse> {
    const { customerId } = requireBuyer(actor);
    return answerBooking(async () => {
      const order = await this.require(orderId, customerId);
      const rules = await this.rules();
      const point = requirePicking(order, rules, now);
      const dates = openDays(now, rules);
      const [shipperUserIds, days] = await Promise.all([
        this.staff.activeUserIds('DELIVERY_STAFF'),
        this.bookings.stopsOn(dates, order.id),
      ]);
      const [schedules, roads] = await Promise.all([
        this.bookings.schedules(shipperUserIds, vietnamDate(now)),
        this.drivingTimes.within(
          days.map(({ stops }) => [point, ...stops.map((stop) => stop.point)]),
        ),
      ]);
      const basis = {
        schedules,
        shipperUserIds,
        stopMinutes: rules.stopMinutes,
        roads,
      };
      const current = currentDelivery(order);
      return {
        days: await daysFor({ orderId: order.id, point }, days, basis),
        current: current && toOrderDelivery(current),
      };
    });
  }

  async choose(
    { actor, orderId, deliveryDate, shift }: DeliveryDayChooseRequest,
    clock = () => new Date(),
  ): Promise<OrderDelivery> {
    const { customerId } = requireBuyer(actor);
    const { DATA_INVALID } = DELIVERY_REASONS;
    const choice = {
      date: requireDay('deliveryDate', deliveryDate, DATA_INVALID),
      shift,
    };
    if (!DELIVERY_SHIFTS.includes(shift)) {
      const shifts = DELIVERY_SHIFTS.join(', ');
      throw refused('shift', `phải là ${shifts}`, DATA_INVALID);
    }
    return answerBooking(async () => {
      const order = await this.require(orderId, customerId);
      const known = chosenBefore(order, choice, clock());
      if (known) return toOrderDelivery(known);
      const { delivery, isNew } = await this.save(order, choice, clock);
      if (isNew && delivery.status === 'BOOKED') {
        this.notices.booked(
          { orderId: order.id, orderCode: order.code, customerId },
          {
            deliveryId: delivery.id,
            deliveryDate: delivery.date,
            shift: delivery.shift,
          },
        );
      }
      return toOrderDelivery(delivery);
    });
  }

  /** Everything outside the database is asked before the locks, so nobody waits for OSRM or IAM. */
  private async save(
    order: OrderToDeliver,
    choice: DeliveryChoice,
    clock: () => Date,
  ): Promise<{ delivery: StoredDelivery; isNew: boolean }> {
    const { id: orderId, customerId } = order;
    const rules = await this.rules();
    requirePicking(order, rules, clock());
    if (!openDays(clock(), rules).includes(choice.date)) {
      throw new Refusal(DELIVERY_REASONS.DAY_NOT_BOOKABLE);
    }
    const shipperUserIds = await this.staff.activeUserIds('DELIVERY_STAFF');
    for (let tries = 0; tries < TRIES; tries += 1) {
      const { point } = tries ? await this.require(orderId, customerId) : order;
      const [day] = await this.bookings.stopsOn([choice.date], orderId);
      const roads = await this.drivingTimes.within([
        [...(point ? [point] : []), ...day.stops.map((stop) => stop.point)],
      ]);
      const saved = await this.bookings.choose({
        orderId,
        customerId,
        choice,
        rules,
        shipperUserIds,
        roads,
        clock,
      });
      if (saved) return saved;
    }
    throw new Refusal(DELIVERY_REASONS.TRY_AGAIN);
  }

  /** 404 for an order of somebody else. */
  private async require(
    orderId: string,
    customerId: string,
  ): Promise<OrderToDeliver> {
    const { NOT_FOUND } = ORDER_REASONS;
    const order = await this.bookings.find(
      requireId(orderId, NOT_FOUND),
      customerId,
    );
    if (!order) throw new Refusal(NOT_FOUND);
    return order;
  }

  private async rules(): Promise<DeliveryRules> {
    const [
      cutoffTime,
      bookingDays,
      holidays,
      holdMinutes,
      stopMinutes,
      maxCustomerFailures,
    ] = await Promise.all([
      this.settings.get('delivery_cutoff_time'),
      this.settings.get('delivery_booking_days'),
      this.settings.get('store_holidays'),
      this.settings.get('delivery_hold_minutes'),
      this.settings.get('delivery_stop_minutes'),
      this.settings.get('delivery_max_customer_failures'),
    ]);
    return {
      cutoffTime,
      bookingDays,
      holidays,
      holdMinutes,
      stopMinutes,
      maxCustomerFailures,
    };
  }
}

/** Where to deliver, when a day can be chosen at all. */
function requirePicking(
  order: OrderToDeliver,
  rules: DeliveryRules,
  now: Date,
): NonNullable<OrderToDeliver['point']> {
  const refusal = pickingRefusal(order, rules, now);
  if (refusal || !order.point) {
    throw new Refusal(refusal ?? DELIVERY_REASONS.NOT_OPEN);
  }
  return order.point;
}

/** Each day is planned with the order in each shift, the same way as when it is chosen. */
async function daysFor(
  stop: Omit<DayStop, 'shift'>,
  days: readonly DayStops[],
  basis: PlanBasis,
): Promise<DeliverySlotDay[]> {
  const result: DeliverySlotDay[] = [];
  for (const { date, stops } of days) {
    result.push({
      date,
      weekday: weekdayOf(date),
      shifts: shiftsOf(date, stops, stop, basis),
    });
    // Full days take a while to plan; other requests go in between.
    await nextTurn();
  }
  return result;
}

function shiftsOf(
  date: string,
  stops: readonly DayStop[],
  stop: Omit<DayStop, 'shift'>,
  basis: PlanBasis,
): DeliverySlotShift[] {
  const shippers = shippersOn(basis.schedules, basis.shipperUserIds, date);
  const isFree = (shift: DayStop['shift']) =>
    planStops(date, [...stops, { ...stop, shift }], basis).unplaced.length ===
    0;
  const half = (shift: 'MORNING' | 'AFTERNOON'): DeliverySlotShift => {
    if (!shippers[shift]) {
      return { shift, isFree: false, blockedBy: 'NO_SHIPPER' };
    }
    return isFree(shift)
      ? { shift, isFree: true }
      : { shift, isFree: false, blockedBy: 'FULL' };
  };
  const halves = [half('MORNING'), half('AFTERNOON')];
  // The whole day has room only where one of its halves has.
  const hasRoom = halves.some((item) => item.isFree) && isFree('ALL_DAY');
  const hasShipper = halves.some(({ blockedBy }) => blockedBy !== 'NO_SHIPPER');
  return [
    ...halves,
    hasRoom
      ? { shift: 'ALL_DAY', isFree: true }
      : {
          shift: 'ALL_DAY',
          isFree: false,
          blockedBy: hasShipper ? 'FULL' : 'NO_SHIPPER',
        },
  ];
}

function toOrderDelivery({
  id,
  date,
  shift,
  status,
  holdExpiresAt,
}: StoredDelivery): OrderDelivery {
  return {
    deliveryId: id,
    deliveryDate: date,
    shift,
    status,
    holdExpiresAt: status === 'HOLD' ? holdExpiresAt?.toISOString() : undefined,
  };
}
