import { Inject, Injectable } from '@nestjs/common';
import {
  computeTotalPages,
  getPaginationOffset,
  parseVerifiedActor,
  requireUserActor,
} from '@app/common';
import {
  DELIVERY_STATES,
  FAULT_PARTIES,
  PARCEL_CONDITIONS,
  STAFF_DELIVERY_LIMITS,
  STAFF_DELIVERY_REASONS,
  type PaginatedGrpcResult,
  type StaffDelivery,
  type StaffDeliveryCancelRequest,
  type StaffDeliveryListRequest,
  type StaffDeliveryRequest,
  type StaffDeliveryReturnRequest,
} from '@app/contracts';
import { arrivalWindow } from '../../../shared/deliveries/arrival-window';
import { DeliveryNotices } from '../../../shared/deliveries/delivery-notices';
import { settledTimes } from '../../../shared/deliveries/lost-parcels';
import { rebookNotice } from '../../../shared/deliveries/rebook-notice';
import { EvidenceFiles } from '../../../shared/experience-grpc/evidence-files';
import { dayMonthYear } from '../../../shared/experience-grpc/notice-text';
import { Notices } from '../../../shared/experience-grpc/notices';
import { PlatformSettings } from '../../../shared/experience-grpc/platform-settings';
import { Refusal } from '../../../shared/refusal';
import {
  DELIVERY_CODES,
  type DeliveryCodes,
} from '../../handover-codes/application/delivery-codes.port';
import {
  readNote,
  refused,
  requireDay,
  requireId,
  requireReason,
} from '../../shared/application/fulfillment-input';
import { isLost } from '../../shared/domain/delivery-record';
import { answerStaffDelivery } from './staff-delivery-refusals';
import {
  STAFF_DELIVERY_REPOSITORY,
  type ListedDelivery,
  type StaffDeliveryRepository,
} from './staff-delivery.repository';

const { DATA_INVALID, NEEDS_MANAGER, NOT_FOUND } = STAFF_DELIVERY_REASONS;
const { NOTE_LENGTH, REASON_LENGTH, SEARCH_LENGTH } = STAFF_DELIVERY_LIMITS;

/** The Gateway has checked `delivery.manage`; for an INTACT return also `store.handover`. */
@Injectable()
export class StaffDeliveriesUseCases {
  constructor(
    @Inject(STAFF_DELIVERY_REPOSITORY)
    private readonly deliveries: StaffDeliveryRepository,
    private readonly notices: Notices,
    private readonly deliveryNotices: DeliveryNotices,
    @Inject(DELIVERY_CODES) private readonly codes: DeliveryCodes,
    private readonly evidence: EvidenceFiles,
    private readonly settings: PlatformSettings,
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
      data: await Promise.all(items.map((item) => this.show(item))),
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
      return this.show(delivery);
    });
  }

  /** After too many wrong tries. The customer sees it on the page of the order; nobody else does. */
  async renewCode(
    { actor, deliveryId }: StaffDeliveryRequest,
    now = new Date(),
  ): Promise<StaffDelivery> {
    const { userId: actorUserId } = requireUserActor(parseVerifiedActor(actor));
    return answerStaffDelivery(async () => {
      const id = requireId(deliveryId, NOT_FOUND);
      const delivery = await this.deliveries.noteNewCode({
        deliveryId: id,
        actorUserId,
      });
      await this.codes.renew(id, now);
      return this.show(delivery);
    });
  }

  /** The rings are in the store again, or lost (FUL-10). The same words again: the same answer. */
  async takeBack(
    request: StaffDeliveryReturnRequest,
    now = new Date(),
  ): Promise<StaffDelivery> {
    const { userId: actorUserId } = requireUserActor(
      parseVerifiedActor(request.actor),
    );
    const { condition } = request;
    let { faultParty } = request;
    if (!PARCEL_CONDITIONS.includes(condition)) {
      const conditions = PARCEL_CONDITIONS.join(', ');
      throw refused('condition', `phải là ${conditions}`, DATA_INVALID);
    }
    if (faultParty && !FAULT_PARTIES.includes(faultParty)) {
      const parties = FAULT_PARTIES.join(', ');
      throw refused('faultParty', `phải là ${parties}`, DATA_INVALID);
    }
    const note = readNote(request.note, NOTE_LENGTH, DATA_INVALID);
    if (condition === 'LOST') {
      if (!note) {
        throw refused(
          'note',
          'cần ghi rõ kiện bị thất lạc thế nào',
          DATA_INVALID,
        );
      }
      if (faultParty === 'CUSTOMER') {
        const text = 'kiện thất lạc luôn là lỗi của MEMORA';
        throw refused('faultParty', text, DATA_INVALID);
      }
      faultParty = 'MEMORA';
    }
    const byStoreStaff = request.byStoreStaff === true;
    return answerStaffDelivery(async () => {
      if (byStoreStaff && (condition !== 'INTACT' || faultParty)) {
        throw new Refusal(NEEDS_MANAGER);
      }
      const { delivery, ringsBack } = await this.deliveries.takeBack({
        deliveryId: requireId(request.deliveryId, NOT_FOUND),
        condition,
        faultParty: faultParty || undefined,
        note,
        byStoreStaff,
        maxFailures: await this.settings.get('delivery_max_customer_failures'),
        actorUserId,
        now,
      });
      if (ringsBack) void this.notices.send(rebookNotice(ringsBack));
      return this.show(delivery);
    });
  }

  private async show(delivery: ListedDelivery): Promise<StaffDelivery> {
    const evidence = delivery.record?.failure?.evidence;
    return {
      ...toStaffDelivery(delivery),
      evidenceUrl: evidence && (await this.evidence.link(evidence)),
    };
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
  const { trip, arrivesAt, record } = delivery;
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
    ...settledTimes(delivery.returnedAt, isLost(record)),
    createdAt: delivery.createdAt.toISOString(),
    failureNote: record?.failure?.note,
    returnCondition: record?.back?.condition,
    returnNote: record?.back?.note,
  };
}
