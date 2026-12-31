import {
  BadRequestException,
  HttpStatus,
  Inject,
  Injectable,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import {
  parseVerifiedActor,
  ReasonedException,
  requireUserActor,
} from '@app/common';
import {
  ISSUED_PART_ACTIONS,
  ORDER_LIMITS,
  ORDER_REASONS,
  type OrderDetail,
  type OrderStaffCancelRequest,
} from '@app/contracts';
import { DeliveryNotices } from '../../../shared/deliveries/delivery-notices';
import { vnd } from '../../../shared/experience-grpc/notice-text';
import { Notices } from '../../../shared/experience-grpc/notices';
import { RingMemories } from '../../../shared/experience-grpc/ring-memories';
import { WithdrawnWorkNotices } from '../../../shared/ring-production/withdrawn-work-notices';
import { ShortageNotices } from '../../../shared/stock-levels/shortage-notices';
import { BalanceSettlement } from '../../balances/application/balance-settlement';
import { DepositSettlement } from '../../deposits/application/deposit-settlement';
import { ATTEMPTS } from '../../shared/application/attempts';
import { refusal } from '../../shared/application/order-errors';
import { OrderViews } from '../../shared/application/order-views';
import {
  depositOfOrder,
  openBalanceOf,
  type StoredOrder,
} from '../../shared/domain/stored-order';
import {
  PAID_ORDERS,
  type PaidOrders,
  type StaffCancel,
} from './paid-orders.port';

/** The shop cancels an order. The Gateway has checked `order.manage`. */
@Injectable()
export class CancelOrderUseCase {
  constructor(
    private readonly orders: OrderViews,
    private readonly settlement: DepositSettlement,
    private readonly balances: BalanceSettlement,
    @Inject(PAID_ORDERS) private readonly paidOrders: PaidOrders,
    private readonly notices: Notices,
    private readonly shortageNotices: ShortageNotices,
    private readonly workNotices: WithdrawnWorkNotices,
    private readonly deliveryNotices: DeliveryNotices,
    private readonly memories: RingMemories,
  ) {}

  async run(request: OrderStaffCancelRequest): Promise<OrderDetail> {
    const { userId } = requireUserActor(parseVerifiedActor(request.actor));
    const { reason, refundVnd, issuedParts } = readCancel(request);
    const order = await this.orders.require(request.orderId);
    const cancel: StaffCancel = {
      orderId: order.id,
      reason,
      refundVnd,
      customerAgreed: request.customerAgreed ?? false,
      issuedParts,
      actorUserId: userId,
      now: new Date(),
    };
    if (order.status === 'PENDING_DEPOSIT') {
      await this.cancelUnpaid(order, cancel);
    } else {
      await this.cancelPaid(order, cancel);
    }
    return this.orders.detail(await this.orders.require(order.id), true);
  }

  /** As the customer does it: first the link of PayOS, so nobody pays an order that is over. */
  private async cancelUnpaid(
    order: StoredOrder,
    { reason, refundVnd, actorUserId, now }: StaffCancel,
  ): Promise<void> {
    if (refundVnd > 0n) throw refusal(ORDER_REASONS.REFUND_TOO_MUCH);
    const requestCode = depositOfOrder(order)?.requestCode;
    if (!requestCode) throw refusal(ORDER_REASONS.CANCEL_NOT_POSSIBLE);
    await this.settlement.close(
      { orderId: order.id, requestCode, reason, actorUserId },
      now,
    );
    const { status } = await this.orders.require(order.id);
    // It was paid this very moment: the Manager decides again, now with a refund.
    if (status !== 'CANCELLED') throw refusal(ORDER_REASONS.ALREADY_PAID);
    if (order.customer.accountType === 'REGISTERED') this.tell(order);
  }

  private async cancelPaid(
    order: StoredOrder,
    cancel: StaffCancel,
  ): Promise<void> {
    const cancelled = await this.cancelWithoutQr(cancel);
    if ('refused' in cancelled) {
      if (!cancelled.details) throw refusal(cancelled.refused);
      throw new ReasonedException(
        HttpStatus.PRECONDITION_FAILED,
        cancelled.refused,
        cancelled.details,
      );
    }
    this.tell(order, cancelled.paidVnd, cancelled.keptDepositVnd);
    this.shortageNotices.opened(cancelled.shortOrders);
    this.workNotices.orderCancelled(cancelled.endedWork);
    this.deliveryNotices.tripShortened(cancelled.shortenedTrip);
    void this.memories.follow(order.id);
  }

  /** A QR of the balance is closed first, so nobody pays an order that is over. */
  private async cancelWithoutQr(cancel: StaffCancel) {
    let result = await this.paidOrders.cancel(cancel);
    for (let attempt = 1; attempt < ATTEMPTS; attempt += 1) {
      const isAskedFor =
        'refused' in result && result.refused === ORDER_REASONS.BALANCE_CHANGED;
      if (!isAskedFor) break;
      const balance = openBalanceOf(await this.orders.require(cancel.orderId));
      // Paid or over since then: the refund the Manager chose may not fit any more.
      if (!balance) break;
      const end = await this.balances.close(balance, cancel.reason, cancel.now);
      if (end === 'PAID') throw refusal(ORDER_REASONS.ALREADY_PAID);
      result = await this.paidOrders.cancel(cancel);
    }
    return result;
  }

  /** With an email when the customer had paid. */
  private tell(
    { id, orderCode, customer }: StoredOrder,
    paidVnd?: bigint,
    keptDepositVnd?: bigint,
  ) {
    void this.notices.send({
      eventKey: `order:${id}:cancelled`,
      notificationType: 'ORDER_CANCELLED',
      userId: customer.userId,
      variables: {
        orderCode,
        actionPath: `/orders/${id}`,
        ...(paidVnd !== undefined && { paidAmount: vnd(paidVnd) }),
        ...(keptDepositVnd !== undefined && {
          keptAmount: vnd(keptDepositVnd),
        }),
      },
    });
  }
}

/** The Gateway has already told the Manager which field is wrong. */
function readCancel(request: OrderStaffCancelRequest) {
  const reason = request.reason?.trim() ?? '';
  // 0 is not on the wire.
  const { refundAmountVnd = '0' } = request;
  if (reason === '' || reason.length > ORDER_LIMITS.REASON_LENGTH) {
    throw new BadRequestException('The reason is empty or too long');
  }
  if (!/^\d{1,15}$/.test(refundAmountVnd)) {
    throw new BadRequestException('The refund is not an amount');
  }
  const issuedParts = (request.issuedParts ?? []).map((part) => ({
    ...part,
    allocationId: part.allocationId.toLowerCase(),
  }));
  const isValid = issuedParts.every(
    ({ allocationId, action }) =>
      isUUID(allocationId) && ISSUED_PART_ACTIONS.includes(action),
  );
  const ids = new Set(issuedParts.map(({ allocationId }) => allocationId));
  if (!isValid || ids.size !== issuedParts.length) {
    throw new BadRequestException('A part is not valid or decided twice');
  }
  return { reason, refundVnd: BigInt(refundAmountVnd), issuedParts };
}
