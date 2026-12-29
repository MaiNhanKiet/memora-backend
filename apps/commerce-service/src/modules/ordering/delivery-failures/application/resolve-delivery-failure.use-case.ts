import {
  BadRequestException,
  Inject,
  Injectable,
  type HttpException,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import {
  parseVerifiedActor,
  ReasonedException,
  requireUserActor,
} from '@app/common';
import {
  DELIVERY_FAILURE_ACTIONS,
  FAULT_PARTIES,
  ORDER_LIMITS,
  ORDER_REASONS,
  type DeliveryFailureResolveRequest,
  type OrderDetail,
} from '@app/contracts';
import { rebookNotice } from '../../../shared/deliveries/rebook-notice';
import { Notices } from '../../../shared/experience-grpc/notices';
import { PlatformSettings } from '../../../shared/experience-grpc/platform-settings';
import { ShortageNotices } from '../../../shared/stock-levels/shortage-notices';
import { refusal } from '../../shared/application/order-errors';
import { OrderViews } from '../../shared/application/order-views';
import {
  DELIVERY_FAILURE_REPOSITORY,
  type DeliveryFailureRepository,
  type Resolved,
} from './delivery-failure.repository';

/** The Manager reads these. */
const MESSAGES: Readonly<Record<string, string>> = {
  [ORDER_REASONS.PARCEL_NOT_BACK]:
    'Chưa nhận lại kiện hàng của đơn này. Hãy nhận lại kiện ở danh sách giao hàng trước; nếu không tìm thấy thì ghi thất lạc.',
  [ORDER_REASONS.PARCEL_LOST]:
    'Kiện hàng đã thất lạc nên không giao lại được, và lỗi thuộc về MEMORA. Hãy cho làm lại nhẫn, hoặc hủy đơn để hoàn tiền cho khách.',
};

/**
 * The rings are back and were refused or damaged, or they are lost (FUL-10). The Gateway has checked
 * `order.manage`.
 */
@Injectable()
export class ResolveDeliveryFailureUseCase {
  constructor(
    private readonly orders: OrderViews,
    private readonly settings: PlatformSettings,
    private readonly notices: Notices,
    private readonly shortageNotices: ShortageNotices,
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
    const { refused, ringsBack, remade } = await this.failures.resolve({
      ...decision,
      orderId,
      maxFailures: await this.settings.get('delivery_max_customer_failures'),
      actorUserId: userId,
      now,
    });
    if (refused) throw toException(refused);
    if (ringsBack) void this.notices.send(rebookNotice(ringsBack));
    if (remade) this.tellRemade(orderId, remade);
    return this.orders.detail(await this.orders.require(orderId), true);
  }

  private tellRemade(
    orderId: string,
    remade: NonNullable<Resolved['remade']>,
  ): void {
    void this.notices.send({
      eventKey: `delivery:${remade.deliveryId}:remade`,
      notificationType: 'ORDER_IN_PRODUCTION',
      userId: remade.customerId,
      variables: {
        orderCode: remade.orderCode,
        cause: 'PARCEL_LOST',
        actionPath: `/orders/${orderId}`,
      },
    });
    this.shortageNotices.opened(remade.shortOrders);
  }
}

function toException(code: string): HttpException {
  const plain = refusal(code);
  const message = MESSAGES[code];
  return message
    ? new ReasonedException(plain.getStatus(), code, [{ code, message }])
    : plain;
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
