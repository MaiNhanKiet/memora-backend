import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { isUUID } from 'class-validator';
import { parseVerifiedActor, requireUserActor } from '@app/common';
import {
  DELIVERY_FAILURE_ACTIONS,
  FAULT_PARTIES,
  ORDER_LIMITS,
  type DeliveryFailureResolveRequest,
  type OrderDetail,
} from '@app/contracts';
import { rebookNotice } from '../../../shared/deliveries/rebook-notice';
import { Notices } from '../../../shared/experience-grpc/notices';
import { PlatformSettings } from '../../../shared/experience-grpc/platform-settings';
import { refusal } from '../../shared/application/order-errors';
import { OrderViews } from '../../shared/application/order-views';
import {
  DELIVERY_FAILURE_REPOSITORY,
  type DeliveryFailureRepository,
} from './delivery-failure.repository';

/** The rings are back and were refused or damaged (FUL-10). The Gateway has checked `order.manage`. */
@Injectable()
export class ResolveDeliveryFailureUseCase {
  constructor(
    private readonly orders: OrderViews,
    private readonly settings: PlatformSettings,
    private readonly notices: Notices,
    @Inject(DELIVERY_FAILURE_REPOSITORY)
    private readonly failures: DeliveryFailureRepository,
  ) {}

  async run(
    request: DeliveryFailureResolveRequest,
    now = new Date(),
  ): Promise<OrderDetail> {
    const { userId } = requireUserActor(parseVerifiedActor(request.actor));
    const decision = readDecision(request);
    const { id: orderId } = await this.orders.require(request.orderId);
    const { refused, ringsBack } = await this.failures.resolve({
      ...decision,
      orderId,
      maxFailures: await this.settings.get('delivery_max_customer_failures'),
      actorUserId: userId,
      now,
    });
    if (refused) throw refusal(refused);
    if (ringsBack) void this.notices.send(rebookNotice(ringsBack));
    return this.orders.detail(await this.orders.require(orderId), true);
  }
}

/** The Gateway has already told the Manager which field is wrong. */
function readDecision(request: DeliveryFailureResolveRequest) {
  const { action, faultParty } = request;
  const note = request.note?.trim() ?? '';
  const ringItemIds = [
    ...new Set((request.ringItemIds ?? []).map((id) => id.toLowerCase())),
  ];
  if (
    !DELIVERY_FAILURE_ACTIONS.includes(action) ||
    !FAULT_PARTIES.includes(faultParty)
  ) {
    throw new BadRequestException('The action or the fault is not known');
  }
  if (note === '' || note.length > ORDER_LIMITS.REASON_LENGTH) {
    throw new BadRequestException('The note is empty or too long');
  }
  if (
    ringItemIds.length > ORDER_LIMITS.RINGS ||
    !ringItemIds.every((id) => isUUID(id)) ||
    (action === 'REDELIVER' && ringItemIds.length > 0)
  ) {
    throw new BadRequestException('The rings are not valid');
  }
  return { action, faultParty, note, ringItemIds };
}
