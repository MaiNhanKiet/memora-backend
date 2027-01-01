import { Injectable } from '@nestjs/common';
import { vnd } from '../../../shared/experience-grpc/notice-text';
import { Notices } from '../../../shared/experience-grpc/notices';
import type { ReceivedMoney } from '../../shared/application/received-money';
import type { FeeReceipt } from './claim-fee.repository';

/** Sent after the commit. */
@Injectable()
export class ClaimFeeNotices {
  constructor(private readonly notices: Notices) {}

  received(receipt: FeeReceipt, { amountVnd }: ReceivedMoney): void {
    // Not the code of the order: the ring can be a present.
    if (receipt.kind === 'APPLIED') {
      const { claim, paymentId } = receipt;
      void this.notices.send({
        eventKey: `claim:${claim.id}:fee-paid:${paymentId}`,
        notificationType: 'PAYMENT_SUCCEEDED',
        userId: claim.requesterId,
        variables: {
          claimNo: claim.code,
          paymentLabel: 'phí dịch vụ',
          amount: vnd(amountVnd),
          actionPath: `/claims/${claim.id}`,
        },
      });
    }
    if (receipt.kind !== 'APPLIED' && receipt.kind !== 'EXTRA') return;
    const { order, paymentId, extra } = receipt;
    if (!extra) return;
    void this.notices.send({
      eventKey: `order:${order.orderId}:unexpected-money:${paymentId}`,
      notificationType: 'REFUND_NEEDS_REVIEW',
      roleCode: 'MANAGER',
      variables: {
        orderCode: order.orderCode,
        amount: vnd(extra.amountVnd),
        cause: extra.cause,
        actionPath: `/admin/orders/${order.orderId}`,
      },
    });
  }
}
