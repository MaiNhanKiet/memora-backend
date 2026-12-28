import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import {
  PICKUP_DAY_MAX_LIMIT,
  type ListPickupAppointmentsOnDateRequest,
  type ListPickupAppointmentsOnDateResponse,
  type PickupDayItem,
  type SetPickupAppointmentRequest,
} from '@app/contracts';
import {
  ORDER_MILESTONES,
  type OrderMilestones,
} from '../../../shared/order-milestones/order-milestones.port';
import { FinalQcUseCases } from '../../../production/final-qc/application/final-qc.use-cases';
import {
  PICKUP_APPOINTMENTS,
  type PickupAppointmentRepository,
} from './pickup-appointment.repository';
import { PICKUP_DATE_NOT_AVAILABLE, PickupCalendar } from './pickup-calendar';

@Injectable()
export class PickupAppointmentUseCases {
  constructor(
    @Inject(PICKUP_APPOINTMENTS)
    private readonly repository: PickupAppointmentRepository,
    @Inject(ORDER_MILESTONES) private readonly orders: OrderMilestones,
    private readonly finalQc: FinalQcUseCases,
    private readonly calendar: PickupCalendar,
  ) {}

  /**
   * Day view (2026-12-11, Kiệt): Store pickups booked on one date with the order state staff need
   * at the counter. One order context read per row; an order Commerce cannot answer for stays in
   * the list with orderKnown = false.
   */
  async listOnDate({
    date,
    page = 1,
    limit = 20,
  }: ListPickupAppointmentsOnDateRequest): Promise<ListPickupAppointmentsOnDateResponse> {
    const pageNo = page || 1;
    const size = limit || 20;
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(date ?? '') ||
      Number.isNaN(new Date(`${date}T00:00:00.000Z`).getTime()) ||
      !Number.isInteger(pageNo) ||
      pageNo < 1 ||
      !Number.isInteger(size) ||
      size < 1 ||
      size > PICKUP_DAY_MAX_LIMIT
    )
      throw new BadRequestException('Invalid pickup day query');
    const { rows, total } = await this.repository.listOnDate(
      date,
      (pageNo - 1) * size,
      size,
    );
    const items = await Promise.all(
      rows.map(async (row): Promise<PickupDayItem> => {
        const base = {
          appointmentId: row.appointmentId,
          orderId: row.orderId,
          date: row.date,
          appointmentStatus: row.status,
          handoverStatus: row.handoverStatus,
        };
        try {
          const order = await this.orders.getContext(row.orderId);
          return {
            ...base,
            orderNo: order.orderNumber,
            ringCount: order.items?.length ?? 0,
            readyForPickup: order.status === 'READY_FOR_HANDOVER',
            fullyPaid: order.finalPaymentSatisfied,
            invoiceIssued: order.invoiceIssued,
            pickupBlocked: order.pickupBlocked === true,
            orderStatus: order.status,
            orderKnown: true,
          };
        } catch {
          return {
            ...base,
            orderNo: '',
            ringCount: 0,
            readyForPickup: false,
            fullyPaid: false,
            invoiceIssued: false,
            pickupBlocked: false,
            orderStatus: '',
            orderKnown: false,
          };
        }
      }),
    );
    return { items, page: pageNo, limit: size, total };
  }

  async listFollowUps(orderIds: string[]) {
    if (
      !orderIds?.length ||
      orderIds.length > 100 ||
      !orderIds.every((id) => isUUID(id))
    )
      throw new BadRequestException('Invalid order IDs for pickup follow-up');
    const now = new Date();
    const today = this.calendar.localDay(now);
    const rows = await this.repository.getFollowUps(
      orderIds.map((id) => id.toLowerCase()),
    );
    return {
      items: rows.map(
        ({
          orderId,
          appointment,
          readyEmailSentAt,
          managerReviewAt,
          extendedUntil,
        }) => {
          let status = appointment ? 'SCHEDULED' : 'AWAITING_DATE';
          if (appointment && now >= this.calendar.closeOf(appointment.date))
            status = 'MISSED_APPOINTMENT';
          if (
            !appointment &&
            readyEmailSentAt &&
            now >=
              this.calendar.closeOf(
                this.calendar.localDay(new Date(readyEmailSentAt)),
              )
          )
            status = 'NEEDS_DATE_CONTACT';
          if (
            managerReviewAt &&
            !(extendedUntil && extendedUntil > now) &&
            (!appointment ||
              managerReviewAt > appointment.createdAt ||
              appointment.date < today)
          )
            status = 'MANAGER_REVIEW';
          return {
            orderId,
            status,
            readyEmailSentAt,
            appointment: appointment && {
              appointmentId: appointment.appointmentId,
              date: appointment.date,
              status: appointment.status,
            },
          };
        },
      ),
    };
  }

  async set(
    request: SetPickupAppointmentRequest,
    actor: { customerIdentityId: string } | { staffUserId: string },
  ) {
    if (
      !isUUID(request.orderId) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(request.date) ||
      (request.expectUnscheduled === true
        ? request.expectedAppointmentId !== undefined
        : !isUUID(request.expectedAppointmentId))
    )
      throw new BadRequestException('Invalid pickup appointment');
    const reason = request.reason?.trim();
    if ((reason?.length ?? 0) > 1000 || ('staffUserId' in actor && !reason))
      throw new BadRequestException(
        'A reason is required to reschedule on behalf of the customer',
      );
    const orderId = request.orderId.toLowerCase();
    const order = await this.orders.getContext(orderId);
    if (
      'customerIdentityId' in actor &&
      order.ownerIdentityId !== actor.customerIdentityId
    )
      throw new NotFoundException('Pickup order not found');
    if (
      order.fulfillmentMode !== 'PICKUP' ||
      order.status !== 'READY_FOR_HANDOVER' ||
      order.pickupBlocked ||
      !order.finalConfirmationId ||
      !order.items?.length
    )
      throw new ConflictException('Order is not ready to schedule pickup');
    const proof = await this.finalQc.getProof({
      orderId,
      finalConfirmationId: order.finalConfirmationId,
    });
    const ready = new Map(
      proof.items?.map((item) => [item.ringItemId, item.ringItemVersionId]),
    );
    if (
      !proof.ready ||
      ready.size !== order.items.length ||
      order.items.some(
        (item) => ready.get(item.ringItemId) !== item.ringItemVersionId,
      )
    )
      throw new ConflictException('All confirmed rings must pass Final QC');
    const now = new Date();
    // B7: a business holiday is a 400 for a customer and for staff booking on behalf of one.
    if (await this.calendar.isHoliday(request.date))
      throw new BadRequestException(PICKUP_DATE_NOT_AVAILABLE);
    if (!(await this.calendar.pickupDates(now)).includes(request.date))
      throw new ConflictException('Pickup date is not available');
    return this.repository.schedule({
      orderId,
      date: request.date,
      expectedId: request.expectedAppointmentId?.toLowerCase() ?? null,
      ...actor,
      reason,
      today: this.calendar.localDay(now),
    });
  }
}
