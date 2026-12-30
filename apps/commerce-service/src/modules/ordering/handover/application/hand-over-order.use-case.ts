import {
  BadRequestException,
  HttpStatus,
  Inject,
  Injectable,
} from '@nestjs/common';
import {
  parseVerifiedActor,
  ReasonedException,
  requireUserActor,
} from '@app/common';
import {
  ORDER_LIMITS,
  ORDER_REMAINING,
  type OrderDetail,
  type OrderHandoverRequest,
} from '@app/contracts';
import { PlatformSettings } from '../../../shared/experience-grpc/platform-settings';
import { RingMemories } from '../../../shared/experience-grpc/ring-memories';
import { refusal } from '../../shared/application/order-errors';
import { OrderViews } from '../../shared/application/order-views';
import { HandoverNotices } from './handover-notices';
import {
  HANDOVER_REPOSITORY,
  type HandoverRepository,
} from './handover.repository';
import { OrderPickupCodeUseCases } from './order-pickup-code.use-cases';

/** The customer gets the rings in the store. The Gateway has checked `store.handover`. */
@Injectable()
export class HandOverOrderUseCase {
  constructor(
    private readonly orders: OrderViews,
    private readonly settings: PlatformSettings,
    private readonly notices: HandoverNotices,
    @Inject(HANDOVER_REPOSITORY) private readonly handovers: HandoverRepository,
    private readonly memories: RingMemories,
    private readonly codes: OrderPickupCodeUseCases,
  ) {}

  async run(
    request: OrderHandoverRequest,
    now = new Date(),
  ): Promise<OrderDetail> {
    const { userId } = requireUserActor(parseVerifiedActor(request.actor));
    const { recipientName, note, pickupCode } = readHandover(request);
    const order = await this.orders.require(request.orderId);
    const orderId = order.id;
    const warrantyMonths = await this.settings.get('warranty_months');
    const isCodeTaken =
      pickupCode !== undefined &&
      (await this.codes.take(order, pickupCode, userId, now));
    const handed = await this.handovers.handOver({
      orderId,
      recipientName,
      isCodeTaken,
      note,
      warrantyMonths,
      actorUserId: userId,
      now,
    });
    if (handed && 'refused' in handed) {
      const { refused, remainingVnd } = handed;
      if (remainingVnd === undefined) throw refusal(refused);
      throw new ReasonedException(HttpStatus.PRECONDITION_FAILED, refused, [
        {
          field: 'payment',
          code: ORDER_REMAINING,
          message: String(remainingVnd),
        },
      ]);
    }
    if (handed) {
      this.notices.completed(handed.order, handed.warrantyUntil);
      if (handed.feeBackVnd !== undefined) {
        this.notices.feeToSendBack(handed.order, handed.feeBackVnd);
      }
      void this.memories.follow(orderId);
    }
    return this.orders.detail(await this.orders.require(orderId), true);
  }
}

/** The Gateway has already told the staff which field is wrong. */
function readHandover(request: OrderHandoverRequest) {
  // false is not on the wire.
  if (!request.recipientChecked || !request.ringsChecked) {
    throw new BadRequestException('The person and the rings are not checked');
  }
  const recipientName = request.recipientName.trim();
  const note = request.note?.trim() || undefined;
  if (
    recipientName === '' ||
    recipientName.length > ORDER_LIMITS.NAME_LENGTH ||
    (note && note.length > ORDER_LIMITS.NOTE_LENGTH)
  ) {
    throw new BadRequestException('A text is empty or too long');
  }
  return { recipientName, note, pickupCode: request.pickupCode || undefined };
}
