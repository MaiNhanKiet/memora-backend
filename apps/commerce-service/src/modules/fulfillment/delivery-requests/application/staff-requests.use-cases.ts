import { Inject, Injectable } from '@nestjs/common';
import {
  computeTotalPages,
  getPaginationOffset,
  parseVerifiedActor,
  requireUserActor,
} from '@app/common';
import {
  DELIVERY_REASONS,
  DELIVERY_REQUEST_REASONS,
  DELIVERY_REQUEST_STATES,
  DELIVERY_REQUEST_TYPES,
  DELIVERY_SHIFTS,
  type DeliveryProposeRequest,
  type DeliveryRequestListRequest,
  type DeliveryRequestRejectRequest,
  type ListedDeliveryRequest,
  type PaginatedGrpcResult,
} from '@app/contracts';
import { PlatformSettings } from '../../../shared/experience-grpc/platform-settings';
import { StaffDirectory } from '../../../shared/iam-grpc/staff-directory';
import { Refusal } from '../../../shared/refusal';
import { DrivingTimes } from '../../../shared/roads/driving-times';
import { readDeliveryRules } from '../../delivery-booking/application/delivery-rules';
import {
  refused,
  requireDay,
  requireId,
} from '../../shared/application/fulfillment-input';
import { readFee, readText, requireText } from './request-input';
import { RequestNotices } from './request-notices';
import { answerRequest } from './request-refusals';
import { RequestViews } from './request-views';
import {
  STAFF_REQUEST_REPOSITORY,
  type StaffRequestRepository,
} from './staff-request.repository';

/** The day can change while OSRM is asked: then everything is looked at again. */
const TRIES = 3;

const { DATA_INVALID, NOT_FOUND } = DELIVERY_REQUEST_REASONS;

/** The Gateway has checked `delivery.manage`. */
@Injectable()
export class StaffRequestsUseCases {
  constructor(
    @Inject(STAFF_REQUEST_REPOSITORY)
    private readonly requests: StaffRequestRepository,
    private readonly settings: PlatformSettings,
    private readonly staff: StaffDirectory,
    private readonly drivingTimes: DrivingTimes,
    private readonly views: RequestViews,
    private readonly notices: RequestNotices,
  ) {}

  async list({
    actor,
    pagination: { page, limit },
    requestType,
    status,
  }: DeliveryRequestListRequest): Promise<
    PaginatedGrpcResult<ListedDeliveryRequest>
  > {
    requireUserActor(parseVerifiedActor(actor));
    if (requestType) {
      requireOneOf('requestType', requestType, DELIVERY_REQUEST_TYPES);
    }
    if (status) requireOneOf('status', status, DELIVERY_REQUEST_STATES);
    const { items, total } = await this.requests.list(
      { requestType: requestType || undefined, status: status || undefined },
      getPaginationOffset(page, limit),
    );
    return {
      data: await this.views.show(items),
      pagination: {
        page,
        limit,
        total,
        totalPages: computeTotalPages(total, limit),
      },
    };
  }

  /** A day, a shift and a fee for the customer to agree to. It takes no place yet. */
  async propose(
    { actor, requestId, deliveryDate, shift, ...offer }: DeliveryProposeRequest,
    clock = () => new Date(),
  ): Promise<ListedDeliveryRequest> {
    const { userId: actorUserId } = requireUserActor(parseVerifiedActor(actor));
    requireOneOf('shift', shift, DELIVERY_SHIFTS);
    const choice = {
      date: requireDay('deliveryDate', deliveryDate, DATA_INVALID),
      shift,
    };
    const feeVnd = readFee(offer.feeVnd);
    const note = readText('note', offer.note);
    return answerRequest(async () => {
      const id = requireId(requestId, NOT_FOUND);
      const [rules, shipperUserIds] = await Promise.all([
        readDeliveryRules(this.settings),
        this.staff.activeUserIds('DELIVERY_STAFF'),
      ]);
      for (let tries = 0; tries < TRIES; tries += 1) {
        const roads = await this.drivingTimes.within([
          await this.requests.points(id, choice.date),
        ]);
        const saved = await this.requests.propose({
          requestId: id,
          choice,
          feeVnd,
          note,
          rules,
          shipperUserIds,
          roads,
          actorUserId,
          clock,
        });
        if (saved) {
          const { item, isNew } = saved;
          if (isNew) this.notices.proposed(item.order, item.view.request);
          const [shown] = await this.views.show([item]);
          return shown;
        }
      }
      throw new Refusal(DELIVERY_REASONS.TRY_AGAIN);
    });
  }

  async reject(
    { actor, requestId, replyNote }: DeliveryRequestRejectRequest,
    clock = () => new Date(),
  ): Promise<ListedDeliveryRequest> {
    const { userId: actorUserId } = requireUserActor(parseVerifiedActor(actor));
    const said = requireText('replyNote', replyNote);
    return answerRequest(async () => {
      const { item, isNew } = await this.requests.reject({
        requestId: requireId(requestId, NOT_FOUND),
        replyNote: said,
        actorUserId,
        clock,
      });
      if (isNew) this.notices.declined(item.order, item.view.request);
      const [shown] = await this.views.show([item]);
      return shown;
    });
  }
}

function requireOneOf<T extends string>(
  field: string,
  value: T,
  values: readonly T[],
): void {
  if (values.includes(value)) return;
  throw refused(field, `phải là ${values.join(', ')}`, DATA_INVALID);
}
