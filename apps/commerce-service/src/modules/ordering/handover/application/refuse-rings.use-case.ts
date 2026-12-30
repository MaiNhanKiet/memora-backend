import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import {
  parseVerifiedActor,
  ReasonedException,
  requireUserActor,
} from '@app/common';
import {
  ORDER_LIMITS,
  ORDER_REASONS,
  type OrderDetail,
  type OrderRingsRefuseRequest,
} from '@app/contracts';
import { BalanceSettlement } from '../../balances/application/balance-settlement';
import { ATTEMPTS } from '../../shared/application/attempts';
import { refusal } from '../../shared/application/order-errors';
import { OrderViews } from '../../shared/application/order-views';
import { readRingItemIds } from '../../shared/application/ring-item-ids';
import { openBalanceOf } from '../../shared/domain/stored-order';
import {
  HANDOVER_REPOSITORY,
  type HandoverRepository,
} from './handover.repository';

/** PayOS shows it to whoever opens the old QR, so not what the staff wrote. */
const REFUSED = 'Nhẫn được làm lại';

/** The Manager reads these. */
const MESSAGES: Readonly<Record<string, string>> = {
  [ORDER_REASONS.HANDOVER_IS_DELIVERY]:
    'Đơn đang có lịch giao. Hãy hủy lịch giao trước, rồi cho làm lại nhẫn.',
  [ORDER_REASONS.PARCEL_NOT_BACK]:
    'Chưa nhận lại kiện hàng của đơn này. Hãy nhận lại kiện ở danh sách giao hàng trước.',
};

/**
 * The customer looks at the rings in the store and does not take them (MF03): a Jeweler works on them
 * again, and it costs nothing. The Gateway has checked `order.manage`. To end the order it is cancelled.
 */
@Injectable()
export class RefuseRingsUseCase {
  constructor(
    private readonly orders: OrderViews,
    private readonly balances: BalanceSettlement,
    @Inject(HANDOVER_REPOSITORY) private readonly handovers: HandoverRepository,
  ) {}

  async run(
    request: OrderRingsRefuseRequest,
    now = new Date(),
  ): Promise<OrderDetail> {
    const { userId } = requireUserActor(parseVerifiedActor(request.actor));
    const reason = request.reason?.trim() ?? '';
    if (reason === '' || reason.length > ORDER_LIMITS.REASON_LENGTH) {
      throw new BadRequestException('The reason is empty or too long');
    }
    const ringItemIds = readRingItemIds(request.ringItemIds);
    const { id: orderId } = await this.orders.require(request.orderId);
    const refused = await this.refuseWithoutQr({
      orderId,
      reason,
      ringItemIds,
      actorUserId: userId,
      now,
    });
    if (refused) throw toException(refused);
    return this.orders.detail(await this.orders.require(orderId), true);
  }

  /** A QR of the balance is closed first: what is left is paid when the rings are ready again. */
  private async refuseWithoutQr(
    input: Parameters<HandoverRepository['refuse']>[0],
  ): Promise<string | undefined> {
    let result = await this.handovers.refuse(input);
    for (let attempt = 1; attempt < ATTEMPTS; attempt += 1) {
      if (result?.refused !== ORDER_REASONS.BALANCE_CHANGED) break;
      const balance = openBalanceOf(await this.orders.require(input.orderId));
      // Paid this very moment is fine too: the money stays with the order.
      if (balance) await this.balances.close(balance, REFUSED, input.now);
      result = await this.handovers.refuse(input);
    }
    return result?.refused;
  }
}

function toException(code: string) {
  const plain = refusal(code);
  const message = MESSAGES[code];
  return message
    ? new ReasonedException(plain.getStatus(), code, [{ code, message }])
    : plain;
}
