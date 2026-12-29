import { Inject, Injectable } from '@nestjs/common';
import {
  computeTotalPages,
  getPaginationOffset,
  parseVerifiedActor,
  requireUserActor,
} from '@app/common';
import {
  DELIVERY_STATES,
  STAFF_DELIVERY_LIMITS,
  STAFF_DELIVERY_REASONS,
  type PaginatedGrpcResult,
  type StaffDelivery,
  type StaffDeliveryCancelRequest,
  type StaffDeliveryListRequest,
} from '@app/contracts';
import { arrivalWindow } from '../../../shared/deliveries/arrival-window';
import { DeliveryNotices } from '../../../shared/deliveries/delivery-notices';
import { dayMonthYear } from '../../../shared/experience-grpc/notice-text';
import { Notices } from '../../../shared/experience-grpc/notices';
import {
  refused,
  requireDay,
  requireId,
  requireReason,
} from '../../shared/application/fulfillment-input';
import { answerStaffDelivery } from './staff-delivery-refusals';
import {
  STAFF_DELIVERY_REPOSITORY,
  type ListedDelivery,
  type StaffDeliveryRepository,
} from './staff-delivery.repository';

const { DATA_INVALID, NOT_FOUND } = STAFF_DELIVERY_REASONS;
const { REASON_LENGTH, SEARCH_LENGTH } = STAFF_DELIVERY_LIMITS;

/** The Gateway has checked `delivery.manage`. */
@Injectable()
export class StaffDeliveriesUseCases {
  constructor(
    @Inject(STAFF_DELIVERY_REPOSITORY)
    private readonly deliveries: StaffDeliveryRepository,
    private readonly notices: Notices,
    private readonly deliveryNotices: DeliveryNotices,
  ) {}

  async list({
    actor,
    pagination: { page, limit },
    status,
    from,
    to,
    search,
  }: StaffDeliveryListRequest): Promise<PaginatedGrpcResult<StaffDelivery>> {
    requireUserActor(parseVerifiedActor(actor));
    if (status && !DELIVERY_STATES.includes(status)) {
      const states = DELIVERY_STATES.join(', ');
      throw refused('status', `phải là ${states}`, DATA_INVALID);
    }
    if (from) requireDay('from', from, DATA_INVALID);
    if (to) requireDay('to', to, DATA_INVALID);
    const text = search?.trim();
    if (text && text.length > SEARCH_LENGTH) {
      throw refused('search', `tối đa ${SEARCH_LENGTH} ký tự`, DATA_INVALID);
    }
    const { items, total } = await this.deliveries.list(
      {
        status: status || undefined,
        from: from || undefined,
        to: to || undefined,
        search: text || undefined,
      },
      getPaginationOffset(page, limit),
    );
    return {
      data: items.map(toStaffDelivery),
      pagination: {
        page,
        limit,
        total,
        totalPages: computeTotalPages(total, limit),
      },
    };
  }

  /** The store cannot keep the day (FUL-04). Again: the same answer, and nobody is told twice. */
  async cancel(
    { actor, deliveryId, reason }: StaffDeliveryCancelRequest,
    now = new Date(),
  ): Promise<StaffDelivery> {
    const { userId: actorUserId } = requireUserActor(parseVerifiedActor(actor));
    const why = requireReason(reason, REASON_LENGTH, DATA_INVALID);
    return answerStaffDelivery(async () => {
      const { delivery, isNew, shortenedTrip } = await this.deliveries.cancel({
        deliveryId: requireId(deliveryId, NOT_FOUND),
        reason: why,
        actorUserId,
        now,
      });
      if (isNew) this.askForAnotherDay(delivery);
      this.deliveryNotices.tripShortened(shortenedTrip);
      return toStaffDelivery(delivery);
    });
  }

  private askForAnotherDay(delivery: ListedDelivery): void {
    void this.notices.send({
      eventKey: `delivery:${delivery.id}:rebook`,
      notificationType: 'DELIVERY_REBOOK',
      userId: delivery.customerId,
      variables: {
        orderCode: delivery.orderCode,
        cancelledDate: dayMonthYear(delivery.date),
        actionPath: `/orders/${delivery.orderId}`,
      },
    });
  }
}

function toStaffDelivery(delivery: ListedDelivery): StaffDelivery {
  const { trip, arrivesAt } = delivery;
  const arrival = arrivesAt && arrivalWindow(arrivesAt);
  return {
    deliveryId: delivery.id,
    orderId: delivery.orderId,
    orderCode: delivery.orderCode,
    recipientName: delivery.recipientName,
    recipientPhone: delivery.recipientPhone,
    address: delivery.address,
    deliveryDate: delivery.date,
    shift: delivery.shift,
    status: delivery.status,
    tripId: trip?.id,
    tripCode: trip?.code,
    stopNo: delivery.stopNo,
    estimatedFrom: arrival?.from.toISOString(),
    estimatedTo: arrival?.to.toISOString(),
    deliveredAt: delivery.deliveredAt?.toISOString(),
    failureReason: delivery.failureReason,
    faultParty: delivery.faultParty,
    returnedAt: delivery.returnedAt?.toISOString(),
    createdAt: delivery.createdAt.toISOString(),
  };
}
