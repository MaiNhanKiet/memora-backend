import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { isISO8601, isUUID } from 'class-validator';
import {
  DELIVERY_DECLINE_LIMIT_REACHED,
  DELIVERY_FOLLOW_UP_OUTCOMES,
  DELIVERY_WINDOW_RESPONSES,
  type GetPickupOrderContextResponse,
  type ListDeliveryFollowUpsRequest,
  type RecordDeliveryFollowUpRequest,
  type RespondDeliveryWindowRequest,
  type SetDeliveryAppointmentRequest,
} from '@app/contracts';
import {
  ORDER_MILESTONES,
  type OrderMilestones,
} from '../../../shared/order-milestones/order-milestones.port';
import { PickupCalendar } from './pickup-calendar';
import {
  DELIVERY_CHANGES,
  type DeliveryChangeRepository,
} from './delivery-change.use-cases';
import {
  DELIVERY_APPOINTMENTS,
  type DeliveryAppointmentRepository,
} from './delivery-appointment.repository';
import { assertDeliveryWardServed } from '../../delivery-areas/application/delivery-ward-catalog';
import {
  DELIVERY_FEASIBILITY,
  type DeliveryFeasibility,
} from './delivery-feasibility.port';
import { assertDeliveryServiceArea } from './delivery-service-area';
import {
  BUSINESS_HOLIDAYS,
  type BusinessHolidays,
} from '../../../after-sales/claim-sla/application/business-holidays.port';
import {
  DELIVERY_DATE_NOT_AVAILABLE,
  isDeliveryDateOpen,
  lastBookableDeliveryDate,
} from '../domain/delivery-date-policy';
import { deliveryBookingCutoff } from '../domain/delivery-hold-policy';
import { reachesDeclineLimit } from '../../shared/delivery-attempts/delivery-attempts';
import { SystemConfigurationReader } from '../../../shared/system-configurations/system-configuration.reader';

const DAY_MS = 86_400_000;

function addDays(date: string, days: number) {
  return new Date(Date.parse(date) + days * DAY_MS).toISOString().slice(0, 10);
}

@Injectable()
export class DeliveryAppointmentUseCases {
  constructor(
    @Inject(DELIVERY_APPOINTMENTS)
    private readonly appointments: DeliveryAppointmentRepository,
    @Inject(ORDER_MILESTONES) private readonly orders: OrderMilestones,
    private readonly calendar: PickupCalendar,
    private readonly settings: SystemConfigurationReader,
    @Inject(DELIVERY_CHANGES)
    private readonly changes: DeliveryChangeRepository,
    @Inject(DELIVERY_FEASIBILITY) private readonly routes: DeliveryFeasibility,
    @Inject(BUSINESS_HOLIDAYS) private readonly holidays: BusinessHolidays,
  ) {}

  async listFollowUps({
    orderIds = [],
    allPending,
  }: ListDeliveryFollowUpsRequest) {
    if (
      allPending
        ? orderIds.length > 0
        : orderIds.length < 1 ||
          orderIds.length > 100 ||
          !orderIds.every((id) => isUUID(id))
    ) {
      throw new BadRequestException('Invalid delivery follow-up filters');
    }
    return {
      items: await this.appointments.listFollowUps(
        new Date(),
        allPending ? undefined : orderIds.map((id) => id.toLowerCase()),
      ),
    };
  }

  async recordFollowUp(
    request: RecordDeliveryFollowUpRequest,
    staffUserId: string,
  ) {
    const note = request.note?.trim();
    if (
      !isUUID(request.orderId) ||
      !isUUID(request.requestId) ||
      !DELIVERY_FOLLOW_UP_OUTCOMES.includes(request.outcome) ||
      (note?.length ?? 0) > 1000
    )
      throw new BadRequestException('Invalid delivery follow-up result');
    const order = await this.orders.getContext(request.orderId.toLowerCase());
    if (
      order.fulfillmentMode !== 'DELIVERY' ||
      order.status !== 'READY_FOR_HANDOVER' ||
      order.pickupBlocked
    )
      throw new ConflictException(
        'The order is no longer awaiting a delivery date',
      );
    return this.appointments.recordFollowUp({
      orderId: order.orderId,
      requestId: request.requestId.toLowerCase(),
      staffUserId,
      now: new Date(),
      outcome: request.outcome,
      note,
    });
  }

  /**
   * Customer answer to the D-1 delivery window. Silence counts as agreement, so only an explicit
   * answer is stored. 04: the answer names the notice it is for (expectedNoticeId, required).
   */
  async respondToWindow(
    request: RespondDeliveryWindowRequest,
    ownerIdentityId: string,
  ) {
    const note = request.note?.trim();
    if (
      !isUUID(request.orderId) ||
      !isUUID(request.requestId) ||
      (request.expectedAppointmentId !== undefined &&
        !isUUID(request.expectedAppointmentId)) ||
      !request.expectedNoticeId ||
      !isUUID(request.expectedNoticeId) ||
      !DELIVERY_WINDOW_RESPONSES.includes(request.response) ||
      (note?.length ?? 0) > 500
    )
      throw new BadRequestException('Invalid delivery window response');
    const order = await this.orders.getContext(request.orderId.toLowerCase());
    if (order.ownerIdentityId !== ownerIdentityId.toLowerCase())
      throw new NotFoundException('Delivery order not found');
    if (
      order.fulfillmentMode !== 'DELIVERY' ||
      order.status !== 'READY_FOR_HANDOVER' ||
      order.pickupBlocked
    )
      throw new ConflictException(
        'The order is not awaiting a delivery window response',
      );
    return this.appointments.recordWindowResponse({
      orderId: order.orderId,
      requestId: request.requestId.toLowerCase(),
      customerIdentityId: order.ownerIdentityId,
      expectedAppointmentId: request.expectedAppointmentId?.toLowerCase(),
      expectedNoticeId: request.expectedNoticeId.toLowerCase(),
      response: request.response,
      note: note || undefined,
      now: new Date(),
    });
  }

  async status(order: GetPickupOrderContextResponse, now = new Date()) {
    const [{ appointment, readyEmailSentAt, redelivery }, change, settings] =
      await Promise.all([
        this.appointments.orderSchedule(order.orderId),
        this.changes.findForOrder(order.orderId),
        this.settings.get(),
      ]);
    const availableDeliveryDates: string[] = [];
    if (
      order.status === 'READY_FOR_HANDOVER' &&
      !order.pickupBlocked &&
      readyEmailSentAt
    ) {
      const firstAfterEmail = addDays(
        this.calendar.localDay(readyEmailSentAt),
        2,
      );
      const tomorrow = addDays(this.calendar.localDay(now), 1);
      const firstByCutoff =
        deliveryBookingCutoff(tomorrow, settings.DELIVERY_BOOKING_CUTOFF_TIME) >
        now
          ? tomorrow
          : addDays(tomorrow, 1);
      const first =
        firstAfterEmail > firstByCutoff ? firstAfterEmail : firstByCutoff;
      // B4, B11: no Sunday or business holiday, at most DELIVERY_BOOKING_WINDOW_DAYS after today.
      const last = lastBookableDeliveryDate(
        this.calendar.localDay(now),
        settings.DELIVERY_BOOKING_WINDOW_DAYS,
      );
      if (first <= last) {
        const holidays = await this.holidays.listBetween(first, last);
        availableDeliveryDates.push(
          ...(await this.appointments.candidateDays(
            first,
            last,
            holidays,
            settings.DELIVERY_BOOKABLE_CAPACITY_RATIO,
          )),
        );
      }
    }
    return {
      deliveryAppointment: appointment,
      availableDeliveryDates,
      redeliveryId: redelivery?.id,
      redeliveryAmountDue: redelivery?.amountDue,
      rebookReason: redelivery?.rebookReason,
      // An open redelivery carries its own address and pin; otherwise the approved change.
      deliveryAddress: redelivery?.address ?? change.approved?.address,
      deliveryRecipient: change.approved?.recipient,
      deliveryChange: change.latest,
    };
  }

  async set(
    request: SetDeliveryAppointmentRequest,
    customerIdentityId: string,
    now = new Date(),
  ) {
    if (
      !isUUID(request.orderId) ||
      !isUUID(request.requestId) ||
      (request.expectedAppointmentId !== undefined &&
        !isUUID(request.expectedAppointmentId)) ||
      (request.expectedRedeliveryId !== undefined &&
        request.expectedRedeliveryId.toLowerCase() !== 'none' &&
        !isUUID(request.expectedRedeliveryId)) ||
      !/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(request.date) ||
      !isISO8601(request.date, { strict: true }) ||
      !Number.isFinite(request.latitude) ||
      request.latitude < -90 ||
      request.latitude > 90 ||
      !Number.isFinite(request.longitude) ||
      request.longitude < -180 ||
      request.longitude > 180 ||
      (request.latitude === 0 && request.longitude === 0)
    ) {
      throw new BadRequestException(
        'Invalid delivery appointment or pinned coordinates',
      );
    }
    const order = await this.orders.getContext(request.orderId.toLowerCase());
    if (order.ownerIdentityId !== customerIdentityId.toLowerCase())
      throw new NotFoundException('Delivery order not found');
    // 04b: after the last allowed decline the order goes to Store pickup; say so even once
    // Commerce has switched the mode (the repository checks again under the order lock).
    if (
      reachesDeclineLimit(await this.appointments.countDeclines(order.orderId))
    )
      throw new ConflictException(DELIVERY_DECLINE_LIMIT_REACHED);
    if (
      order.fulfillmentMode !== 'DELIVERY' ||
      order.status !== 'READY_FOR_HANDOVER' ||
      order.pickupBlocked ||
      !order.finalConfirmationId ||
      !order.deliveryAddress?.street ||
      !order.recipientName ||
      !order.recipientPhone
    ) {
      throw new ConflictException(
        'The order is not ready to schedule delivery',
      );
    }
    const [{ readyEmailSentAt, redelivery }, { approved }] = await Promise.all([
      this.appointments.orderSchedule(order.orderId),
      this.changes.findForOrder(order.orderId),
    ]);
    if (
      approved?.address &&
      (approved.address.latitude !== request.latitude ||
        approved.address.longitude !== request.longitude)
    )
      throw new ConflictException(
        'Use the pinned location approved by the Store',
      );
    // Plan A4: the central configuration is read once, before the booking transaction.
    const settings = await this.settings.get();
    await this.assertDeliveryDateOpen(
      request.date,
      now,
      settings.DELIVERY_BOOKING_WINDOW_DAYS,
    );
    const bookingCutoff = deliveryBookingCutoff(
      request.date,
      settings.DELIVERY_BOOKING_CUTOFF_TIME,
    );
    const earliest =
      readyEmailSentAt && addDays(this.calendar.localDay(readyEmailSentAt), 2);
    if (!earliest || request.date < earliest || bookingCutoff <= now) {
      throw new ConflictException(
        'The requested delivery date is outside the booking window',
      );
    }
    const address = approved?.address ?? order.deliveryAddress;
    assertDeliveryWardServed(address.wardCode);
    const point = { latitude: request.latitude, longitude: request.longitude };
    // Outside the DB transaction: the OSRM call must not hold the date locks.
    await assertDeliveryServiceArea(this.routes, point);
    return this.appointments.schedule({
      orderId: order.orderId,
      customerIdentityId,
      date: request.date,
      // B2: the repository holds the booking until min(cycle start + hold hours, this cutoff).
      bookingCutoff,
      cutoffTime: settings.DELIVERY_BOOKING_CUTOFF_TIME,
      holdHours: settings.DELIVERY_HOLD_HOURS,
      holdReminderHours: settings.DELIVERY_HOLD_REMINDER_HOURS,
      capacityRatio: settings.DELIVERY_BOOKABLE_CAPACITY_RATIO,
      expectedAppointmentId: request.expectedAppointmentId?.toLowerCase(),
      expectedRedeliveryId: request.expectedRedeliveryId?.toLowerCase(),
      requestId: request.requestId.toLowerCase(),
      address,
      recipientName: approved?.recipient?.name ?? order.recipientName,
      recipientPhone: approved?.recipient?.phone ?? order.recipientPhone,
      point,
      redeliveryId: redelivery?.id,
      deliveryApprovalId: approved?.approvalId,
    });
  }

  /** B4, B11: a Sunday, a business holiday or a date after today + window days is a 400. */
  private async assertDeliveryDateOpen(
    date: string,
    now: Date,
    windowDays: number,
  ) {
    const holidays = await this.holidays.listBetween(date, date);
    if (
      !isDeliveryDateOpen(
        date,
        this.calendar.localDay(now),
        new Set(holidays),
        windowDays,
      )
    )
      throw new BadRequestException(DELIVERY_DATE_NOT_AVAILABLE);
  }
}
